// Additive, atomic Team 8 import. Never invokes the destructive demo runner.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../seed/package.json',import.meta.url));
const postgres=require('postgres');
export const BUSINESS='00000000-0000-4000-8000-000000000001';
export const RUN='team8-20260601-20261130-v1-simulated';
const raw=[['FLOUR','Flour','lb',.6,12],['MILK','Milk','gal',4,.6],['YEAST','Yeast','lb',5,.12],['SUGAR','Sugar','lb',.85,1.5],['EGGS','Eggs','each',.25,12],['BUTTER','Butter','lb',4,1],['SALT','Salt','lb',.4,.12],['OIL','Oil','gal',8,.5],['GLAZE','Glaze','lb',2,2.4],['BLUEBERRIES','Blueberries','lb',3,0],['FROSTING','Frosting','lb',2.5,0],['SPRINKLES','Sprinkles','lb',4,0],['OREOS','Oreos','lb',4,0],['CINNAMON','Cinnamon','lb',6,0],['APPLES','Apples','lb',1.5,0],['SPICE','Spice Mix','lb',8,0],['HONEY','Honey','lb',4,0],['HONEYCOMB','Honeycomb','lb',12,0]];
const flavors=[['GLAZED','Glazed',1.79,210,{}],['BLUEBERRY','Blueberry',2.29,105,{BLUEBERRIES:3}],['FROSTED','Frosted with Sprinkle',2.29,105,{FROSTING:2.4,SPRINKLES:.3}],['COOKIES','Cookies and Cream',2.49,84,{OREOS:2.4}],['APPLE','Apple Fritter',3.49,70,{APPLES:4.8,CINNAMON:.12}],['GINGER','Gingerbread',2.49,56,{SPICE:.24}],['HONEY','Honey Cinnamon Specialty',3.29,70,{HONEY:1.2,HONEYCOMB:.6,CINNAMON:.12}]];
const drinks=[['CHOCO','Chocolate Milk',1,2.49,'12 fl oz'],['STRAW','Strawberry Milk',1,2.49,'12 fl oz'],['PLAIN','Normal Milk',.85,2.29,'12 fl oz'],['MONSTER','White Monster',1.75,3.49,'16 fl oz']];
export const catalog=[...raw.map(([code,name,uom,cost])=>({sku:`T8-R-${code}`,name,uom,cost,item_type:'raw'})),...flavors.map(([code,name,price])=>({sku:`T8-D-${code}`,name,uom:'each',price,item_type:'finished'})),...drinks.map(([code,name,cost,price,size])=>({sku:`T8-B-${code}`,name:`${name} ${size}`,uom:'each',cost,price,item_type:'resale'}))];
export const days=[];
for(let d=new Date('2026-06-01T12:00Z');d<=new Date('2026-11-30T12:00Z');d.setUTCDate(d.getUTCDate()+1))if(d.getUTCDay())days.push(d.toISOString().slice(0,10));
export const recipe=Object.fromEntries(flavors.map(([code,,,sold,extra])=>[code,{sold,made:Math.ceil(sold*1.05),bom:Object.fromEntries(raw.filter(([r,,,,q])=>q||extra[r]).map(([r,,,,q])=>[r,+( ((q||0)+(extra[r]||0))/120).toFixed(5)]))}]));
const need=Object.fromEntries(raw.map(([code])=>[code,Object.values(recipe).reduce((sum,r)=>sum+Math.round((r.bom[code]||0)*r.made*1000)/1000,0)]));
const at=(day,time)=>`${day} ${time} America/Denver`;
const j=JSON.stringify;
export const preview={run:RUN,simulated:true,from:days[0],to:days.at(-1),openDays:days.length,shops:['Provo','Orem','Salt Lake'],catalog,recipe,dailyIngredientConsumption:need,openingPerKitchen:Object.fromEntries(raw.map(([code])=>[code,Math.ceil(need[code]*(code==='MILK'?3:7))])),openingDrinksPerShop:175,donuts:days.length*3*700,drinks:days.length*3*100};

export async function verify(s){
 const sales=await s`select location_id,business_date,sum(case when i.item_type='finished' then sl.qty else 0 end)::int donuts,sum(case when i.item_type='resale' then sl.qty else 0 end)::int drinks from sales s join sale_lines sl on sl.sale_id=s.id join items i on i.id=sl.item_id where s.business_id=${BUSINESS} and s.channel='history_batch' group by 1,2`;
 assert.equal(sales.length,days.length*3);for(const r of sales){assert.equal(r.donuts,700);assert.equal(r.drinks,100);assert(days.includes(r.business_date instanceof Date?r.business_date.toISOString().slice(0,10):String(r.business_date)));}
 const [checks]=await s`select (select count(*)::int from items where business_id=${BUSINESS}) items,(select count(*)::int from locations where business_id=${BUSINESS} and kind='shop') shops,(select count(*)::int from locations where business_id=${BUSINESS} and kind='kitchen') kitchens,(select count(*)::int from inventory_balances where business_id=${BUSINESS} and qty_on_hand<0) negative,(select count(*)::int from (select entry_id from journal_lines where business_id=${BUSINESS} group by entry_id having sum(debit)<>sum(credit))x) unbalanced,(select count(*)::int from (select t.item_id,t.location_id from inventory_transactions t join items i on i.id=t.item_id where t.business_id=${BUSINESS} and i.item_type='finished' and t.business_date<='2026-11-30' group by t.item_id,t.location_id having sum(t.qty_delta)<>0) closing_stock) leftover_donuts`;
 const [{shopMode}]=await s`select coalesce(produce_at_shops,false) as "shopMode" from app_settings where business_id=${BUSINESS} and id=1`;
 assert.deepEqual(checks,{items:29,shops:3,kitchens:shopMode?0:3,negative:0,unbalanced:0,leftover_donuts:0});
 const mismatches=await s`select b.item_id,b.location_id from inventory_balances b left join (select item_id,location_id,condition,sum(qty_delta) qty from inventory_transactions where business_id=${BUSINESS} group by 1,2,3)t using(item_id,location_id,condition) where b.business_id=${BUSINESS} and b.qty_on_hand<>coalesce(t.qty,0)`;
 assert.equal(mismatches.length,0);
 const valuation=await s`select c.item_id from item_costs c left join (select item_id,sum(value_delta) value from inventory_transactions where business_id=${BUSINESS} group by 1)t on t.item_id=c.item_id where c.business_id=${BUSINESS} and c.value_total<>coalesce(t.value,0)`;assert.equal(valuation.length,0);
 const [totals]=await s`select sum(subtotal)::text subtotal,sum(tax_total)::text tax,sum(total)::text total from sales where business_id=${BUSINESS} and channel='history_batch'`;
 const inventory=await s`select l.name location,i.name item,b.qty_on_hand::text qty,i.uom from inventory_balances b join locations l on l.id=b.location_id join items i on i.id=b.item_id where b.business_id=${BUSINESS} and b.qty_on_hand>0 order by l.name,i.name`;
 return {...checks,openShopDays:sales.length,donuts:preview.donuts,drinks:preview.drinks,totals,inventory};
}
export async function run(sql,{rollback=false}={}){
 let result;
 try{await sql.begin(async s=>{
 await s`set local role postgres`;await s`select set_config('glazed.business_id',${BUSINESS},true)`;await s`set local timezone='UTC'`;await s`set local lock_timeout='10s'`;await s`set local statement_timeout='0'`;
 await s`select pg_advisory_xact_lock(84012026)`;
 const [business]=await s`select * from businesses where id=${BUSINESS} for update`;assert.equal(business?.name,'Glazed Team 8');
 const [exists]=await s`select count(*)::int n from inventory_transactions where business_id=${BUSINESS} and note=${RUN}`;
 if(exists.n){result={alreadyImported:true,...await verify(s)};return;}
 const tables=await s`select table_name from information_schema.columns where table_schema='public' and column_name='business_id' order by table_name`;
 const fingerprints=async()=>{const out={};for(const {table_name:t} of tables){const [{hash}]=await s.unsafe(`select md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' order by md5(to_jsonb(r)::text)),'')) hash from public."${t}" r where business_id<>$1`,[BUSINESS]);out[t]=hash;}return out;};
 // Hosted auth schema is owned by supabase_admin; postgres cannot grant its USAGE.
 // Inherit its existing anon USAGE only within this admin transaction. No anon
 // policies exist on ERP tables. Restore membership before committing any data.
 const [{inherited}]=await s`select pg_has_role('glazed_executor','anon','MEMBER') inherited`;
 const [{needsAuth}]=await s`select not has_schema_privilege('glazed_executor','auth','USAGE') as "needsAuth"`;
 if(needsAuth){assert(!inherited);const [{n}]=await s`select count(*)::int n from pg_policies where schemaname='public' and 'anon'=any(roles)`;assert.equal(n,0,'Review anon policy inheritance before import');await s.unsafe('grant anon to glazed_executor');const [{ok}]=await s`select has_schema_privilege('glazed_executor','auth','USAGE') ok`;assert(ok,'Temporary auth access unavailable');}
 const before=await fingerprints();
 const primaryKeys=await s`select t.relname name,array_agg(a.attname order by u.ord) keys from pg_index i join pg_class t on t.oid=i.indrelid join pg_namespace n on n.oid=t.relnamespace cross join lateral unnest(i.indkey) with ordinality u(num,ord) join pg_attribute a on a.attrelid=t.oid and a.attnum=u.num where n.nspname='public' and i.indisprimary and exists(select 1 from pg_attribute z where z.attrelid=t.oid and z.attname='business_id') group by t.relname`;
 const keySnapshot=async()=>{const out={};for(const {name,keys} of primaryKeys){const pairs=keys.flatMap(k=>[`'${k}'`,`r."${k}"`]).join(',');const rows=await s.unsafe(`select jsonb_build_object(${pairs}) key,md5(to_jsonb(r)::text) hash from public."${name}" r where business_id=$1`,[BUSINESS]);out[name]=rows;}return out;};
 const initialKeys=await keySnapshot();
 for(const t of ['items','locations','sales','inventory_transactions','purchase_orders','production_orders']){const [{n}]=await s.unsafe(`select count(*)::int n from ${t} where business_id=$1`,[BUSINESS]);assert.equal(n,0,`Existing Team 8 ${t}: review before import`);}
 const ids={},locs=[],sups={};
 for(const [code,name] of [['ING','Simulated Ingredient Supplier'],['BEV','Simulated Beverage Supplier']]){const [r]=await s`insert into suppliers(code,name,notes,quoted_lead_time_days,terms_days) values(${`T8-${code}`},${name},${RUN},0,30) returning id`;sups[code]=r.id;}
 for(const city of ['Provo','Orem','Salt Lake']){const pair={};for(const kind of ['shop','kitchen']){const [r]=await s`insert into locations(code,name,kind,address,tax_rate,open_time,close_time,closed_weekdays) values(${`T8-${city.replaceAll(' ','').toUpperCase()}-${kind==='shop'?'S':'K'}`},${kind==='shop'?city:`${city} Kitchen`},${kind},null,${kind==='shop'?.0725:0},'06:00','14:00','{0}') returning id`;pair[kind]=r.id;}locs.push(pair);}
 for(const item of catalog){const supplier=item.item_type==='raw'?sups.ING:sups.BEV;const [r]=await s`insert into items(sku,name,category,item_type,uom,list_price,is_sellable,is_purchasable,is_manufactured,preferred_supplier_id,lead_time_days,pack_size,shelf_life_days,reorder_point) values(${item.sku},${item.name},${item.item_type==='raw'?'Ingredients':item.item_type==='finished'?'Donuts':'Drinks'},${item.item_type},${item.uom},${item.price??null},${item.item_type!=='raw'},${item.item_type!=='finished'},${item.item_type==='finished'},${item.item_type==='finished'?null:supplier},0,1,${item.item_type==='finished'?1:null},${item.item_type==='raw'?Math.ceil(need[item.sku.slice(5)]*(item.sku==='T8-R-MILK'?2:3)):item.item_type==='resale'?75:0}) returning id`;ids[item.sku]=r.id;
 if(item.item_type!=='finished')await s`insert into item_suppliers(item_id,supplier_id,unit_cost,quoted_lead_time_days,pack_size,is_preferred) values(${r.id},${supplier},${item.cost},0,1,true)`;
 }
 for(const [code,r] of Object.entries(recipe))for(const [component,qty] of Object.entries(r.bom))await s`insert into bom_lines(parent_item_id,component_item_id,qty_per) values(${ids[`T8-D-${code}`]},${ids[`T8-R-${component}`]},${qty})`;
 const opening=[];for(const loc of locs){for(const [code,,,cost] of raw)opening.push({item_id:ids[`T8-R-${code}`],location_id:loc.kitchen,qty:preview.openingPerKitchen[code],unit_cost:cost});for(const [code,,cost] of drinks)opening.push({item_id:ids[`T8-B-${code}`],location_id:loc.shop,qty:175,unit_cost:cost});}
 await s`select _post_opening(${j(opening)}::text::jsonb,0,${at(days[0],'04:00')}::text::timestamptz)`;
 await s.unsafe(fs.readFileSync(new URL('./team8-day.sql',import.meta.url),'utf8'));
 const payload={run:RUN,locations:locs,suppliers:sups,purchased:catalog.filter(i=>i.item_type!=='finished').map(i=>({id:ids[i.sku],type:i.item_type,cost:i.cost,goal:i.item_type==='raw'?preview.openingPerKitchen[i.sku.slice(5)]:175})),flavors:Object.entries(recipe).map(([code,r])=>({id:ids[`T8-D-${code}`],made:r.made,sold:r.sold}))};
 let count=0;for(const day of days){await s`select pg_temp.team8_day(${j(payload)}::text::jsonb,${day}::text::date)`;if(++count%20===0)console.log('Replayed',count,'/',days.length,'open days');}
 // End-of-history replenishment leaves usable estimated opening stock for the next day.
 for(const loc of locs)for(const type of ['raw','resale']){const target=type==='raw'?loc.kitchen:loc.shop;const lines=[];for(const item of catalog.filter(x=>x.item_type===type)){const [{q}]=await s`select coalesce(sum(qty_on_hand),0)::numeric q from inventory_balances where item_id=${ids[item.sku]} and location_id=${target}`;const goal=type==='raw'?preview.openingPerKitchen[item.sku.slice(5)]:175;const qty=Math.ceil((goal-Number(q))*1000)/1000;if(qty>0)lines.push({item_id:ids[item.sku],qty,unit_cost:item.cost});}if(lines.length){const [{id}]=await s`select create_purchase_order(${type==='raw'?sups.ING:sups.BEV},${target},${j(lines)}::text::jsonb,${RUN},'sim',${at(days.at(-1),'14:05')}::text::timestamptz) id`;await s`select send_purchase_order(${id},${at(days.at(-1),'14:06')}::text::timestamptz)`;await s`select receive_purchase_order(${id},${target},${days.at(-1)}::date,null,${at(days.at(-1),'14:10')}::text::timestamptz)`;}}
 await s`update inventory_transactions set note=${RUN} where business_id=${BUSINESS}`;
 result={run:RUN,ids,locations:locs,...await verify(s)};
 assert.deepEqual(await fingerprints(),before,'Another business changed during the import');
 result.foreignBusinessFingerprints=before;
 result.manifest={};const finalKeys=await keySnapshot();for(const name of Object.keys(finalKeys)){const old=new Set(initialKeys[name].map(r=>r.hash));result.manifest[name]=finalKeys[name].filter(r=>!old.has(r.hash));}
 if(needsAuth){await s.unsafe('revoke anon from glazed_executor');const [{member}]=await s`select pg_has_role('glazed_executor','anon','MEMBER') member`;assert.equal(member,inherited);}
 if(rollback)throw Object.assign(new Error('Rehearsal rolled back'),{rehearsal:true});
 });}catch(e){if(!e.rehearsal)throw e;}return result;
}

if(process.argv[1]===new URL(import.meta.url).pathname){
 const mode=process.argv[2]||'preview';
 const sourceHash=createHash('sha256').update(fs.readFileSync(new URL(import.meta.url))).update(fs.readFileSync(new URL('./team8-day.sql',import.meta.url))).digest('hex');
 if(mode==='preview')console.log(j(preview));else{
 assert(['rehearse','apply','verify'].includes(mode));assert(process.env.DATABASE_URL,'Set DATABASE_URL in the environment');
 const url=new URL(process.env.DATABASE_URL);if(mode==='rehearse')assert(['127.0.0.1','localhost'].includes(url.hostname),'Rehearsal requires local restored database');if(mode==='apply'){const proof=JSON.parse(fs.readFileSync('.env.team8-import/rehearse-result.json'));assert.equal(proof.sourceHash,sourceHash,'Rehearse the current source first');assert(fs.existsSync('.env.team8-import/backup.json'),'Private backup required');}if(mode==='apply')assert(url.hostname==='db.wzsbtfzettxpczgulibd.supabase.co'||url.hostname.endsWith('.pooler.supabase.com')&&url.username.endsWith('.wzsbtfzettxpczgulibd'),'Wrong production project');
 const s=postgres(process.env.DATABASE_URL,{max:1,onnotice:()=>{},prepare:false});try{await s`set role postgres`;const result=mode==='verify'?await verify(s):await run(s);result.sourceHash=sourceHash;fs.mkdirSync('.env.team8-import',{recursive:true,mode:0o700});fs.writeFileSync(`.env.team8-import/${mode}-result.json`,j(result),{mode:0o600});console.log(mode,'verified:',result.donuts,'donuts,',result.drinks,'drinks');}finally{await s.end();}
 }
}
