-- Optional per-business daily finished-goods production floor. Other businesses default off.
alter table public.app_settings add column daily_donut_target integer not null default 0 check(daily_donut_target between 0 and 100000);

CREATE OR REPLACE FUNCTION public.build_bake_plan(p_plan_date date, p_buffer_pct numeric DEFAULT NULL::numeric, p_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_today  date := _bdate(_now(p_at));
  v_buffer numeric;
  v_target int;
  v_overrides jsonb:='[]';
  v_plan   bigint;
  v_run    bigint;
  pl       bake_plans%rowtype;
begin
  perform _require_role('{baker}');
  if p_plan_date is null then raise exception 'Choose a plan date.'; end if;
  if p_plan_date < v_today and not _is_system() then raise exception 'Bake plans cannot be built for past days.'; end if;
  select coalesce(p_buffer_pct, bake_buffer_pct),daily_donut_target into v_buffer,v_target from app_settings where id=1;

  select * into pl from bake_plans where plan_date = p_plan_date for update;
  if found and pl.status = 'released' then
    raise exception 'The bake plan for % is already released.', to_char(p_plan_date, 'Mon FMDD'); end if;

  -- newest forecast for that date; make a fresh one when today's run does not cover it
  select fr.id into v_run from demand_forecasts df join forecast_runs fr on fr.id = df.run_id
   where df.forecast_date = p_plan_date and fr.as_of = v_today order by fr.id desc limit 1;
  if v_run is null then
    v_run := generate_forecast(v_today, p_plan_date, 14, p_at);
  end if;

  if pl.id is null then
    insert into bake_plans (plan_no, plan_date, buffer_pct, forecast_run_id, created_at, created_by)
    values (_next_doc_no('BAKE'), p_plan_date, v_buffer, v_run, _now(p_at), auth.uid()) returning id into v_plan;
  else
    v_plan := pl.id;
    if v_target>0 then select coalesce(jsonb_agg(jsonb_build_object('item_id',item_id,'location_id',location_id,'qty',override_qty)),'[]') into v_overrides from bake_plan_lines where plan_id=v_plan and override_qty is not null;end if;
    delete from bake_plan_lines where plan_id = v_plan;
    update bake_plans set buffer_pct = v_buffer, forecast_run_id = v_run where id = v_plan;
  end if;

  insert into bake_plan_lines (plan_id, item_id, location_id, forecast_qty, so_qty, planned_qty)
  select v_plan, x.item_id, x.location_id, x.f, x.s, ceil((x.f * (1 + v_buffer) + x.s) / 12) * 12
    from (
      select coalesce(f.item_id, s.item_id) as item_id, coalesce(f.location_id, s.location_id) as location_id,
             coalesce(f.qty, 0) as f, coalesce(s.qty, 0) as s
        from (select item_id, location_id, qty from demand_forecasts where run_id = v_run and forecast_date = p_plan_date) f
        full join (select sl.item_id, so.location_id, sum(sl.qty - sl.qty_fulfilled) as qty
                     from sales_orders so join so_lines sl on sl.so_id = so.id
                     join items i on i.id = sl.item_id and i.item_type = 'finished'
                    where so.status = 'placed' and (so.requested_for at time zone 'America/Denver')::date = p_plan_date
                    group by 1, 2) s using (item_id, location_id)
    ) x
   where x.f > 0 or x.s > 0;

  -- A configured business opens each active trading shop with at least this
  -- many finished units. Round each flavor up to whole dozens; customer orders
  -- are additional. This plans production; it never invents inventory balances.
  if v_target>0 and _shop_production() then
    with mix as (
      select i.id item_id,l.id location_id,coalesce(b.forecast_qty,0) weight,coalesce(b.so_qty,0) so_qty
      from items i cross join locations l
      left join bake_plan_lines b on b.plan_id=v_plan and b.item_id=i.id and b.location_id=l.id
      where i.is_active and i.is_manufactured and i.is_sellable and i.item_type='finished'
        and l.is_active and l.kind='shop' and not (extract(dow from p_plan_date)::int=any(coalesce(l.closed_weekdays,'{}')))
    ), weights as (
      select *,sum(weight) over(partition by location_id) total_weight,count(*) over(partition by location_id) n from mix
    )
    insert into bake_plan_lines(plan_id,item_id,location_id,forecast_qty,so_qty,planned_qty)
    select v_plan,item_id,location_id,0,so_qty,ceil(ceil(case when total_weight>0 then v_target*weight/total_weight else v_target::numeric/n end+so_qty)*greatest(1+v_buffer,1.0/0.96)/12)*12 from weights
    on conflict(business_id,plan_id,item_id,location_id) do update set planned_qty=greatest(bake_plan_lines.planned_qty,excluded.planned_qty);
    update bake_plan_lines b set override_qty=(e->>'qty')::numeric from jsonb_array_elements(v_overrides)e where b.plan_id=v_plan and b.item_id=(e->>'item_id')::bigint and b.location_id=(e->>'location_id')::bigint;
  end if;

  perform _emit_event('forecast.bakeplan_built', 'bake_plan', v_plan, null, null,
    'Bake plan for ' || to_char(p_plan_date, 'Mon FMDD') || ' drafted', p_at);
  return v_plan;
end $function$;

notify pgrst,'reload schema';
