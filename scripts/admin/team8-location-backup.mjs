// Team 8-only row backup. Schema definitions are shared metadata; Auth rows are never read.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../seed/package.json',import.meta.url));
const postgres=require('postgres');
const business='00000000-0000-4000-8000-000000000001';
const e=JSON.parse(fs.readFileSync('.env.shop-production/connection.private.json'));
assert(e.PGHOST.endsWith('.pooler.supabase.com')&&e.PGUSER.endsWith('.wzsbtfzettxpczgulibd'),'Wrong production connection');
const s=postgres({host:e.PGHOST,port:+e.PGPORT,username:e.PGUSER,password:e.PGPASSWORD,database:e.PGDATABASE,ssl:'require',max:1,onnotice:()=>{}});
try{
 await s`set role postgres`;
 const backup=await s.begin('isolation level repeatable read read only',async t=>{
  const [identity]=await t`select name from businesses where id=${business}`;assert.equal(identity?.name,'Glazed Team 8');
  const enums=await t`select typname name,array_agg(enumlabel order by enumsortorder) labels from pg_type join pg_namespace n on n.oid=typnamespace join pg_enum e on e.enumtypid=pg_type.oid where n.nspname='public' group by 1`;
  const tables=await t`select tablename name,'public' schema from pg_tables where schemaname='public' order by 1`;
  const authUserIds=new Set();
  for(const table of tables){const full=`public.${table.name}`;
   table.columns=await t`select a.attname name,format_type(a.atttypid,a.atttypmod) type,a.attnotnull required,a.attidentity identity,a.attgenerated generated,pg_get_expr(d.adbin,d.adrelid) expr from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=${full}::regclass and a.attnum>0 and not a.attisdropped order by a.attnum`;
   table.constraints=await t`select conname name,contype type,pg_get_constraintdef(oid) def from pg_constraint where conrelid=${full}::regclass`;
   // No unscoped table reads: global configuration/reference rows are deliberately omitted.
   table.rows=table.columns.some(c=>c.name==='business_id')?await t.unsafe(`select * from ${full} where business_id=$1`,[business]):table.name==='businesses'?await t`select * from businesses where id=${business}`:[];
   for(const c of table.constraints){const m=c.def.match(/^FOREIGN KEY \((\w+)\) REFERENCES auth.users\(id\)/);if(m)for(const row of table.rows)if(row[m[1]])authUserIds.add(row[m[1]]);}
  }
  const functions=await t`select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) def,r.rolname owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='public' and p.prokind='f'`;
  const views=await t`select viewname name,definition def from pg_views where schemaname='public'`;
  const triggers=await t`select pg_get_triggerdef(t.oid) def from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal`;
  const policies=await t`select * from pg_policies where schemaname='public'`;
  const indexes=await t`select indexdef from pg_indexes where schemaname='public'`;
  return {business,authUserIds:[...authUserIds],enums,tables,functions,views,triggers,policies,indexes,at:new Date().toISOString()};
 });
 fs.writeFileSync('.env.shop-production/backup.json',JSON.stringify(backup),{mode:0o600});
 console.log('Scoped Team 8 backup:',backup.tables.length,'table definitions;',backup.tables.reduce((n,t)=>n+t.rows.length,0),'Team 8 rows; no Auth records');
}catch(e){console.error('Backup failed:',e.code||e.name);process.exitCode=1;}finally{await s.end();}
