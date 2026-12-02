-- Preview and draft from the same dated local inventory projection.
create function purchasing_needs(p_location_id bigint,p_horizon_days int default 7,
 p_use_mrp boolean default true,p_use_rop boolean default true)
returns table(item_id bigint,sku text,name text,uom text,supplier_id bigint,supplier_name text,
 unit_cost numeric,firm_qty numeric,qty numeric,shortage numeric,draft_qty numeric,
 need_date date,order_by_date date,reason text,documents text,pack_size numeric, on_hand numeric, daily_usage numeric, reorder_point numeric, eoq numeric)
language sql stable security invoker set search_path=public as $$
with settings as materialized (
 select _today() today,least(28,greatest(1,p_horizon_days)) days,a.*,l.kind
 from app_settings a join locations l on l.business_id=a.business_id
 where l.id=p_location_id and l.is_active and a.business_id=_active_business_id()
 and l.kind::text=case when a.produce_at_shops then 'shop' else 'kitchen' end
), parents as (
 select m.item_id,m.due_date d,case when m.status='planned' then m.qty_planned else 0 end firm,0::numeric tentative,0::numeric sale,
 case when m.status='planned' then 0 else m.qty_started end issued,
 m.mo_number doc from production_orders m,settings s
 where m.business_id=s.business_id and m.location_id=p_location_id and m.status in ('planned','in_progress','completed')
 and m.due_date<s.today+s.days and (m.status='planned' or m.due_date>=s.today)
 union all
 select l.item_id,b.plan_date,0,l.final_qty,0,0,b.plan_no from bake_plan_lines l
 join bake_plans b on b.id=l.plan_id cross join settings s where b.business_id=s.business_id and b.status='draft'
 and b.plan_date between s.today and s.today+s.days-1 and (s.kind='kitchen' or l.location_id=p_location_id)
 union all
 select l.item_id,_bdate(o.requested_for),0,0,l.qty-l.qty_fulfilled,0,o.so_number
 from sales_orders o join so_lines l on l.so_id=o.id cross join settings s
 where o.business_id=s.business_id and o.status='placed' and l.qty>l.qty_fulfilled and _bdate(o.requested_for)<s.today+s.days
 and (s.kind='kitchen' or o.location_id=p_location_id)
), products as (
 select p.item_id,d,sum(firm) filter(where issued=0) firm,sum(tentative) tentative,
 greatest(0,sum(sale)-sum(issued)) sale,
 string_agg(doc||' · '||i.name||' ('||trim_scale(greatest(firm,tentative,sale))||')',', ' order by doc) docs
 from parents p join items i on i.id=p.item_id where p_use_mrp group by p.item_id,d
), demand as (
 select c.id, greatest(p.d,s.today) d,sum(round(coalesce(p.firm,0)*c.factor,3)) firm,
 sum(round(greatest(coalesce(p.firm,0)+tentative,case when c.stocked_kit then 0 else sale end)*c.factor,3)) total,
 string_agg(docs,', ') docs
 from products p join items i on i.id=p.item_id cross join settings s
 cross join lateral (select component_item_id id,qty_per factor,i.item_type='kit' and i.is_manufactured stocked_kit
 from bom_lines where parent_item_id=p.item_id union all select p.item_id,1,false where i.is_purchasable) c
 group by c.id,greatest(p.d,s.today)
), usage_days as (
 select t.item_id,t.business_date,-sum(t.qty_delta) used from inventory_transactions t,settings s
 where t.location_id=p_location_id and t.business_date between s.today-s.usage_window_days and s.today-1
 and t.txn_type in ('prod_issue','sale','sale_return') group by 1,2
), pipeline as (
 select l.item_id,o.status, greatest(coalesce(l.expected_on,o.expected_on),s.today) arrival,
 sum(l.qty_ordered-l.qty_received-l.qty_cancelled) amount from po_lines l join purchase_orders o on o.id=l.po_id
 cross join settings s where o.ship_to_location_id=p_location_id and o.status in ('sent','draft')
 and (o.status='draft' or coalesce(l.expected_on,o.expected_on) is not null) group by 1,2,3
), first_receipt as (
 select r.po_id,min(r.received_on) received from po_receipts r
 join purchase_orders o on o.id=r.po_id cross join settings s
 where o.ship_to_location_id=p_location_id and o.sent_on>=s.today-180 and o.status in ('closed','received')
 group by r.po_id
), leads as (
 select l.item_id,o.supplier_id,avg(f.received-o.sent_on) mean,coalesce(stddev_samp(f.received-o.sent_on),0) sd
 from first_receipt f join purchase_orders o on o.id=f.po_id join po_lines l on l.po_id=o.id group by 1,2
), base as (
 select i.id,i.name,i.sku,i.uom,q.supplier_id,q.supplier_name,q.unit_cost,coalesce(q.pack_size,i.pack_size) pack,
 coalesce(case when s.use_actual_lead_time then ld.mean end,q.quoted_lead_time_days,i.lead_time_days) lead,coalesce(ld.sd,0) lead_sd,i.reorder_point stored_rop,coalesce(v.on_hand_fresh,0) stock,
 coalesce(u.mean,0) daily,coalesce(u.sd,0) sd,i.safety_stock_override,s.today,s.days,s.service_level_z,s.ordering_cost_per_po,s.holding_cost_rate_annual,
 coalesce((select sum(amount) from pipeline where item_id=i.id and status='draft'),0) drafts
 from items i cross join settings s left join v_item_availability v on v.item_id=i.id and v.location_id=p_location_id
 left join lateral (select x.*,sp.name supplier_name from item_suppliers x join suppliers sp on sp.id=x.supplier_id
 where x.item_id=i.id and sp.is_active order by (x.supplier_id=i.preferred_supplier_id) desc nulls last,x.is_preferred desc,x.unit_cost,x.supplier_id limit 1) q on true
 left join leads ld on ld.item_id=i.id and ld.supplier_id=q.supplier_id
 left join lateral (select greatest(0,sum(used)/s.usage_window_days) mean,
 sqrt(greatest(0,(sum(used*used)-sum(used)^2/s.usage_window_days)/greatest(1,s.usage_window_days-1))) sd
 from usage_days where item_id=i.id) u on true where i.business_id=s.business_id and i.is_active and i.is_purchasable
), profile as (
 select b.id item,b.today+n d,b.stock+sum(coalesce(r.amount,0)-coalesce(m.firm,0)) over w firm_stock,
 b.stock+sum(coalesce(r.amount,0)-greatest(coalesce(m.total,0),case when p_use_rop and n>0 then b.daily else 0 end)) over w projected,
 case when b.daily=0 and b.safety_stock_override is null then b.stored_rop else b.daily*b.lead+coalesce(b.safety_stock_override,b.service_level_z*sqrt(b.sd^2*b.lead+b.daily^2*b.lead_sd^2)) end threshold,
 coalesce(sqrt(2*365*b.daily*b.ordering_cost_per_po/nullif(b.holding_cost_rate_annual*b.unit_cost,0)),0) eoq,
 m.docs from base b cross join lateral generate_series(0,b.days-1) n
 left join demand m on m.id=b.id and m.d=b.today+n
 left join pipeline r on r.item_id=b.id and r.status='sent' and r.arrival=b.today+n
 window w as (partition by b.id order by n)
), needs as (
 select b.id,max(eoq) eoq,max(threshold) threshold, greatest(0,-min(firm_stock)) shortage,
 max(case when p_use_rop and threshold>0 and b.stock<=threshold and d=b.today and firm_stock<=threshold then greatest(0,threshold+eoq-firm_stock) else 0 end) current_low,
 max(greatest(-projected,case when p_use_rop and threshold>0 and projected<=threshold then threshold+eoq-projected else 0 end)) total,
 min(d) filter(where projected<0 or (p_use_rop and threshold>0 and projected<=threshold)) needed,
 string_agg(docs,', ' order by d) docs from profile join base b on b.id=item group by b.id
)
select b.id,b.sku,b.name,b.uom,b.supplier_id,b.supplier_name,b.unit_cost,
 ceil(greatest(0,n.shortage-b.drafts,n.current_low-b.drafts)/b.pack)*b.pack,
 ceil(greatest(0,n.total-b.drafts,n.current_low-b.drafts)/b.pack)*b.pack,n.shortage,b.drafts,n.needed,n.needed-ceil(b.lead)::int,
 case when n.shortage>0 then 'Production shortage' when n.current_low>0 then 'At reorder point'
 when n.docs is not null then 'Projected need after planned demand' else 'Projected low from usual usage' end,n.docs,b.pack,b.stock,b.daily,n.threshold,n.eoq
 from needs n join base b using(id) where greatest(n.total,n.current_low)>0
$$;

create function draft_purchasing_needs(p_location_id bigint,p_horizon_days int,p_use_mrp boolean,
 p_use_rop boolean,p_lines jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare g record; po bigint; result jsonb:='[]'; matched int:=0;
begin
 perform _require_role('{}');
 perform pg_advisory_xact_lock(p_location_id);
 for g in
   select n.supplier_id,n.supplier_name,jsonb_agg(jsonb_build_object('item_id',n.item_id,'sku',n.sku,'name',n.name,
          'qty',l.qty,'unit_cost',n.unit_cost,'line_total',round(l.qty*n.unit_cost,2))) lines
   from purchasing_needs(p_location_id,p_horizon_days,p_use_mrp,p_use_rop) n
   join jsonb_to_recordset(p_lines) l(item_id bigint,qty numeric,draft_qty numeric) on l.item_id=n.item_id
   where l.draft_qty=n.draft_qty and l.qty in (n.firm_qty,n.qty) and l.qty>0 and n.supplier_id is not null
   group by n.supplier_id,n.supplier_name
 loop
   po:=_create_po(g.supplier_id,p_location_id,g.lines,'Auto-replenish','auto_replenish',null);
   matched:=matched+jsonb_array_length(g.lines);
   select result||jsonb_build_object('po_id',po,'po_number',p.po_number,'total',p.total,'supplier',g.supplier_name,
          'supplier_id',g.supplier_id,'lines',g.lines) into result from purchase_orders p where p.id=po;
 end loop;
 if matched<>jsonb_array_length(p_lines) or matched<>(select count(distinct e->>'item_id') from jsonb_array_elements(p_lines) e)
 then raise exception 'Suggestions changed. Refresh and review the quantities.'; end if;
 return result;
end $$;
do $$
declare had_create boolean := has_schema_privilege('glazed_executor','public','create');
begin
  if not had_create then grant create on schema public to glazed_executor; end if;
  alter function public.draft_purchasing_needs(bigint,int,boolean,boolean,jsonb) owner to glazed_executor;
  if not had_create then revoke create on schema public from glazed_executor; end if;
end $$;
revoke all on function purchasing_needs(bigint,int,boolean,boolean),draft_purchasing_needs(bigint,int,boolean,boolean,jsonb) from public,anon;
grant execute on function purchasing_needs(bigint,int,boolean,boolean),draft_purchasing_needs(bigint,int,boolean,boolean,jsonb) to glazed_executor,authenticated,service_role;
