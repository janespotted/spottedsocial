import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
// Optional isolated runtime override; no live database credentials are used.
const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
create role anon;create role authenticated;create role service_role;
create schema auth;create schema spotted_private;
grant usage on schema auth,spotted_private,public to authenticated;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,phone text,phone_confirmed_at timestamptz);
create table spotted_private.launch_operators(user_id uuid primary key,wave_admin boolean);
create table spotted_private.launch_settings(singleton boolean primary key);insert into spotted_private.launch_settings values(true);
create table spotted_private.launch_members(user_id uuid primary key,completed_at timestamptz);
create table spotted_private.launch_waves(id uuid primary key,name text,invitation_count integer,capacity integer,status text,activated_by uuid,activated_at timestamptz default now(),created_at timestamptz default now());
create table spotted_private.launch_nominations(id uuid primary key,nominated_by uuid,phone text unique,wave_id uuid);
create table spotted_private.launch_guests(id uuid primary key default gen_random_uuid(),phone text unique,name text default '',source text,nomination_id uuid unique,nominated_by uuid,wave_id uuid,activated_at timestamptz,revoked_at timestamptz,claimed_by uuid,claimed_at timestamptz,invited_at timestamptz,consent_at timestamptz,suppressed_at timestamptz,nomination_exempt boolean default false,capture_exempt boolean default false,created_at timestamptz default now());
create table spotted_private.invite_requests(id text primary key,phone text,first_name text,last_name text,submitted_at timestamptz default now(),reviewed_at timestamptz,reviewed_by uuid,guest_id uuid);
create table spotted_private.launch_messages(id uuid primary key default gen_random_uuid());
create table spotted_private.launch_audit(id bigint generated always as identity,actor uuid,action text,target uuid,details jsonb,created_at timestamptz default now());
create function spotted_private.require_launch_admin() returns void language plpgsql security definer set search_path='' as $$begin
if auth.uid() is null or not exists(select 1 from spotted_private.launch_operators where user_id=auth.uid() and wave_admin) then raise exception 'Admin access required' using errcode='42501';end if;end$$;
create function spotted_private.launch_phone(value text) returns text language sql immutable set search_path='' as $$select case when value ~ '^\\+?[1-9][0-9]{7,14}$' then '+'||ltrim(value,'+') end$$;
create function spotted_private.request_phone(raw text) returns text language sql immutable set search_path='' as $$with cleaned as(select regexp_replace(raw,'[^0-9]','','g') d) select case when raw ~ '[^0-9[:space:]()+.\\-]' then null when btrim(raw) like '+%' then spotted_private.launch_phone('+'||d) when length(d)=10 then spotted_private.launch_phone('+1'||d) when length(d)=11 and d like '1%' then spotted_private.launch_phone('+'||d) end from cleaned$$;
`);
const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',member='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
await db.query('insert into auth.users values($1,$2,now()),($3,$4,now())',[admin,'12025550101',member,'12025550102']);
await db.query('insert into spotted_private.launch_operators values($1,true)',[admin]);
await db.exec(await readFile(new URL('../supabase/migrations/20261208023808_quick_mobile_approvals.sql',import.meta.url),'utf8'));
async function as(user,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);await db.exec('set role '+role)}
async function rpc(action,data={}){return (await db.query('select public.quick_approvals($1,$2::jsonb) as result',[action,JSON.stringify(data)])).rows[0].result}
async function owner(sql,args=[]){await db.exec('reset role');return(await db.query(sql,args)).rows}
let assertions=0;const check=(value,note)=>{assert.ok(value,note);assertions++};
async function denies(action,data){await assert.rejects(()=>rpc(action,data));assertions++}
await as(null,'anon');await denies('pending');await denies('approve',{phone:'2025550103'});
await as(member);await denies('pending');await denies('approve',{phone:'2025550103'});
await assert.rejects(()=>db.query('select * from spotted_private.launch_guests'));assertions++;
await as(admin);await denies('bad');await denies('approve',{phone:'2025550103x'});await denies('approve',{phone:'12'});await denies('approve',{phone:'2025550103',name:'x'.repeat(81)});
check((await rpc('pending')).total===0,'Initially empty');
let result=await rpc('approve',{phone:'(202) 555-0103'});check(result.status==='approved'&&result.phone==='+12025550103','US formatting normalized and approved');
check((await rpc('approve',{phone:'+1 (202) 555-0103'})).status==='already_approved','Retry deduplicated');
const rows=await owner('select * from spotted_private.launch_guests');check(rows.length===1,'One guest only');check(!rows[0].nomination_exempt&&!rows[0].capture_exempt&&!rows[0].invited_at&&!rows[0].consent_at,'No unrelated exemption or messaging flags');
check((await owner('select * from spotted_private.launch_messages')).length===0,'No invitation messages');check((await owner('select * from spotted_private.launch_audit')).length===1,'One audit for repeated approval');
await owner("insert into spotted_private.invite_requests(id,phone,first_name,last_name) values('r1','2025550104','Avery','Lane'),('r2','+12025550104','Avery','Lane'),('r3','not a phone','Invalid',''),('r4','2025550103','Approved','Person')");
await owner("insert into spotted_private.launch_guests(phone,name,source) values('+12025550104','','seed'),('+12025550105','Taylor Quinn','nomination')");
await as(admin);const pending=await rpc('pending');check(pending.total===2&&pending.rows.find(p=>p.phone==='+12025550104').name==='Avery Lane','Requests deduplicated with queued invitation and invalid/approved excluded');
check((await rpc('pending',{search:'Avery'})).total===1,'Name search');check((await rpc('pending',{search:'(202) 555-0104'})).total===1,'Formatted phone search');check((await rpc('pending',{limit:1})).rows.length===1,'Page limit with total preserved');
await rpc('approve',{phone:'2025550104'});check((await rpc('pending')).total===1,'Approved row leaves queue');
check((await owner("select * from spotted_private.invite_requests where id in ('r1','r2')")).every(r=>r.guest_id&&r.reviewed_at&&r.reviewed_by===admin),'Both duplicate requests marked reviewed');
await owner("insert into spotted_private.launch_guests(phone,name,source,revoked_at) values('+12025550106','Revoked','seed',now())");
await as(admin);await denies('approve',{phone:'2025550106'});
await owner('insert into spotted_private.launch_members values($1,now())',[member]);await as(admin);check((await rpc('approve',{phone:'2025550102'})).status==='already_member','Completed member is not re-invited');
await owner("insert into spotted_private.launch_waves(id,name,status,capacity,invitation_count) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','Paused','paused',100,2)");
await owner("insert into spotted_private.launch_guests(phone,name,source,wave_id,activated_at) values('+12025550107','Paused one','seed','cccccccc-cccc-4ccc-8ccc-cccccccccccc',now()),('+12025550108','Paused two','seed','cccccccc-cccc-4ccc-8ccc-cccccccccccc',now())");
await as(admin);check((await rpc('approve',{phone:'2025550107'})).status==='approved','One paused-wave guest can be approved individually');
check((await owner("select w.status from spotted_private.launch_guests g join spotted_private.launch_waves w on w.id=g.wave_id where g.phone='+12025550108'"))[0].status==='paused','Other paused-wave guest unchanged');
await owner("insert into spotted_private.launch_nominations(id,nominated_by,phone) values('dddddddd-dddd-4ddd-8ddd-dddddddddddd',$1,'+12025550109')",[member]);
await as(admin);await rpc('approve',{phone:'2025550109'});
check((await owner("select g.nomination_id,n.wave_id=g.wave_id as same_wave from spotted_private.launch_guests g join spotted_private.launch_nominations n on n.id=g.nomination_id where g.phone='+12025550109'"))[0].same_wave,'Completed nomination attribution preserved');
await owner("update spotted_private.launch_guests set revoked_at=now() where phone='+12025550103'");await as(admin);await denies('approve',{phone:'2025550103'});
await owner('update spotted_private.launch_operators set wave_admin=false where user_id=$1',[admin]);await as(admin);await denies('pending');await denies('approve',{phone:'2025550105'});
console.log(JSON.stringify({passed:assertions,environment:'isolated PGlite Postgres',production_mutations:false}));await db.close();
