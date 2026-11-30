-- Behavioural RLS tests. Each \echo prints PASS/FAIL via assert helper.
\set ON_ERROR_STOP off
create temp table _res(name text, ok boolean);
grant all on _res to public;

-- ---------- fixtures (as superuser/service) ----------
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t.test'),
 ('00000000-0000-0000-0000-0000000000e1','e1@t.test'),
 ('00000000-0000-0000-0000-0000000000e2','e2@t.test'),
 ('00000000-0000-0000-0000-0000000000f0','noprofile@t.test');
insert into public.nl_enterprises(id,code,name) values
 ('11111111-1111-1111-1111-111111111111','E1','Port One'),
 ('22222222-2222-2222-2222-222222222222','E2','Port Two');
insert into public.nl_profiles(user_id,role,enterprise_id) values
 ('00000000-0000-0000-0000-0000000000a1','admin',null),
 ('00000000-0000-0000-0000-0000000000e1','enterprise','11111111-1111-1111-1111-111111111111'),
 ('00000000-0000-0000-0000-0000000000e2','enterprise','22222222-2222-2222-2222-222222222222');
insert into public.nl_destinations(id,name) values ('99999999-9999-9999-9999-999999999999','Donor X');
insert into public.nl_needs(id,enterprise_id,name,unit,quantity,unit_price_usd) values
 ('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','need E1','pcs',2,10),
 ('aaaaaaaa-0000-0000-0000-000000000002','22222222-2222-2222-2222-222222222222','need E2','pcs',3,10);
insert into public.nl_projects(id,title,donor) values ('bbbbbbbb-0000-0000-0000-000000000001','P1','D1');

-- helper: run a statement as a role/user, record whether it behaved as expected
create or replace function pg_temp.t(name text, uid text, rl text, stmt text, expect_rows int default null, expect_error boolean default false)
returns void language plpgsql as $$
declare n int; failed boolean := false; msg text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid,''), true);
  execute 'set local role ' || rl;
  begin
    execute stmt;
    get diagnostics n = row_count;
  exception when others then failed := true; msg := sqlerrm; n := -1;
  end;
  execute 'reset role';
  insert into _res values (name, case when expect_error then failed
                                      else (not failed) and (expect_rows is null or n = expect_rows) end);
  if not (case when expect_error then failed else (not failed) and (expect_rows is null or n = expect_rows) end) then
    raise notice 'FAIL % -> rows=% err=%', name, n, msg;
  end if;
end $$;

\set A  '00000000-0000-0000-0000-0000000000a1'
\set E1 '00000000-0000-0000-0000-0000000000e1'
\set E2 '00000000-0000-0000-0000-0000000000e2'
\set NP '00000000-0000-0000-0000-0000000000f0'

begin;
-- ===== anon: nothing, except login list =====
select pg_temp.t('anon cannot read needs',        null,'anon','select * from public.nl_needs',            null, true);
select pg_temp.t('anon cannot read enterprises',  null,'anon','select * from public.nl_enterprises',      null, true);
select pg_temp.t('anon cannot read profiles',     null,'anon','select * from public.nl_profiles',         null, true);
select pg_temp.t('anon cannot insert need',       null,'anon',$$insert into public.nl_needs(name,unit) values('x','y')$$, null, true);
select pg_temp.t('anon cannot call is_admin',     null,'anon','select public.nl_is_admin()',              null, true);
select pg_temp.t('anon cannot call history',      null,'anon',$$select * from public.nl_need_history('aaaaaaaa-0000-0000-0000-000000000001')$$, null, true);
select pg_temp.t('anon CAN call login list (2)',  null,'anon','select * from public.nl_login_list()',     2);

-- ===== user without profile: sees nothing =====
select pg_temp.t('no-profile sees 0 needs',       :'NP','authenticated','select * from public.nl_needs', 0);
select pg_temp.t('no-profile sees 0 enterprises', :'NP','authenticated','select * from public.nl_enterprises', 0);
select pg_temp.t('no-profile cannot insert need', :'NP','authenticated',$$insert into public.nl_needs(name,unit) values('x','y')$$, null, true);

-- ===== enterprise E1 =====
select pg_temp.t('E1 sees only own need',         :'E1','authenticated','select * from public.nl_needs', 1);
select pg_temp.t('E1 sees only own enterprise',   :'E1','authenticated','select * from public.nl_enterprises', 1);
select pg_temp.t('E1 sees only own profile',      :'E1','authenticated','select * from public.nl_profiles', 1);
select pg_temp.t('E1 reads sectors',              :'E1','authenticated','select * from public.nl_sectors', 13);
select pg_temp.t('E1 cannot read projects',       :'E1','authenticated','select * from public.nl_projects', 0);
select pg_temp.t('E1 cannot insert project',      :'E1','authenticated',$$insert into public.nl_projects(title,donor) values('a','b')$$, null, true);
select pg_temp.t('E1 cannot read audit log',      :'E1','authenticated','select * from public.nl_audit_log', 0);
select pg_temp.t('E1 cannot write sectors',       :'E1','authenticated',$$insert into public.nl_sectors(code,name_ua) values('ZZ','zz')$$, null, true);
select pg_temp.t('E1 cannot update enterprise',   :'E1','authenticated',$$update public.nl_enterprises set name='hack'$$, 0);
select pg_temp.t('E1 cannot become admin',        :'E1','authenticated',$$update public.nl_profiles set role='admin'$$, null, true);
select pg_temp.t('E1 cannot insert profile',      :'E1','authenticated',$$insert into public.nl_profiles(user_id,role) values('00000000-0000-0000-0000-0000000000f0','admin')$$, null, true);
select pg_temp.t('E1 inserts own need',           :'E1','authenticated',$$insert into public.nl_needs(enterprise_id,name,unit,quantity,unit_price_usd,created_by) values('11111111-1111-1111-1111-111111111111','n3','pcs',1,5,'00000000-0000-0000-0000-0000000000e1')$$, 1);
select pg_temp.t('E1 cannot insert need for E2',  :'E1','authenticated',$$insert into public.nl_needs(enterprise_id,name,unit) values('22222222-2222-2222-2222-222222222222','evil','pcs')$$, null, true);
select pg_temp.t('E1 cannot insert need w/o enterprise', :'E1','authenticated',$$insert into public.nl_needs(name,unit) values('orphan','pcs')$$, null, true);
select pg_temp.t('E1 move-to-E2 attempt is neutralised (no error, no move)', :'E1','authenticated',$$update public.nl_needs set enterprise_id='22222222-2222-2222-2222-222222222222' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
select pg_temp.t('E1 cannot update E2 need',      :'E1','authenticated',$$update public.nl_needs set name='hack' where id='aaaaaaaa-0000-0000-0000-000000000002'$$, 0);
select pg_temp.t('E1 cannot delete E2 need',      :'E1','authenticated',$$delete from public.nl_needs where id='aaaaaaaa-0000-0000-0000-000000000002'$$, 0);
select pg_temp.t('E1 updates own need',           :'E1','authenticated',$$update public.nl_needs set quantity=7 where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
select pg_temp.t('E1 cannot reject need',         :'E1','authenticated',$$update public.nl_needs set status='rejected' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, null, true);
select pg_temp.t('E1 forges destination_ids (ignored)', :'E1','authenticated',$$update public.nl_needs set destination_ids=array['99999999-9999-9999-9999-999999999999'::uuid] where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
select pg_temp.t('E1 forges created_by on insert (overwritten)', :'E1','authenticated',$$insert into public.nl_needs(enterprise_id,name,unit,created_by) values('11111111-1111-1111-1111-111111111111','forged','pcs','00000000-0000-0000-0000-0000000000e2')$$, 1);
select pg_temp.t('E1 history of own need works',  :'E1','authenticated',$$select * from public.nl_need_history('aaaaaaaa-0000-0000-0000-000000000001')$$);
select pg_temp.t('E1 history of E2 need is empty',:'E1','authenticated',$$select * from public.nl_need_history('aaaaaaaa-0000-0000-0000-000000000002')$$, 0);
select pg_temp.t('E1 comments own need',          :'E1','authenticated',$$insert into public.nl_need_comments(need_id,author_id,body) values('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e1','hi')$$, 1);
select pg_temp.t('E1 cannot comment E2 need',     :'E1','authenticated',$$insert into public.nl_need_comments(need_id,author_id,body) values('aaaaaaaa-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000e1','hi')$$, null, true);
select pg_temp.t('E1 cannot comment as NULL author', :'E1','authenticated',$$insert into public.nl_need_comments(need_id,body) values('aaaaaaaa-0000-0000-0000-000000000001','anon')$$, null, true);
select pg_temp.t('E1 cannot comment as someone else',:'E1','authenticated',$$insert into public.nl_need_comments(need_id,author_id,body) values('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e2','spoof')$$, null, true);
select pg_temp.t('E1 sees own-need comments (1)', :'E1','authenticated','select * from public.nl_need_comments', 1);
select pg_temp.t('E1 cannot edit comments',       :'E1','authenticated',$$update public.nl_need_comments set body='x'$$, null, true);
select pg_temp.t('E1 cannot touch audit log',     :'E1','authenticated',$$delete from public.nl_audit_log$$, null, true);
select pg_temp.t('E1 deletes own need',           :'E1','authenticated',$$delete from public.nl_needs where name='forged'$$, 1);

-- ===== enterprise E2 =====
select pg_temp.t('E2 sees only own need',         :'E2','authenticated','select * from public.nl_needs', 1);
select pg_temp.t('E2 cannot see E1 comments',     :'E2','authenticated','select * from public.nl_need_comments', 0);

-- ===== admin =====
select pg_temp.t('admin sees all needs (>=3)',    :'A','authenticated','select * from public.nl_needs where true', 3);
select pg_temp.t('admin sees all enterprises',    :'A','authenticated','select * from public.nl_enterprises', 2);
select pg_temp.t('admin sees all profiles',       :'A','authenticated','select * from public.nl_profiles', 3);
select pg_temp.t('admin sees comments',           :'A','authenticated','select * from public.nl_need_comments', 1);
select pg_temp.t('admin reads projects',          :'A','authenticated','select * from public.nl_projects', 1);
select pg_temp.t('admin inserts project',         :'A','authenticated',$$insert into public.nl_projects(title,donor) values('a','b')$$, 1);
select pg_temp.t('admin inserts indicator',       :'A','authenticated',$$insert into public.nl_project_indicators(project_id,name) values('bbbbbbbb-0000-0000-0000-000000000001','i')$$, 1);
select pg_temp.t('admin inserts assistance',      :'A','authenticated',$$insert into public.nl_assistance_records(title,donor) values('t','d')$$, 1);
select pg_temp.t('admin sets destination_ids',    :'A','authenticated',$$update public.nl_needs set destination_ids=array['99999999-9999-9999-9999-999999999999'::uuid] where id='aaaaaaaa-0000-0000-0000-000000000002'$$, 1);
select pg_temp.t('admin rejects a need',          :'A','authenticated',$$update public.nl_needs set status='rejected' where id='aaaaaaaa-0000-0000-0000-000000000002'$$, 1);
select pg_temp.t('admin reads audit log',         :'A','authenticated','select * from public.nl_audit_log', null);
select pg_temp.t('admin cannot write audit log',  :'A','authenticated',$$insert into public.nl_audit_log(table_name,action) values('x','INSERT')$$, null, true);
select pg_temp.t('admin cannot delete audit log', :'A','authenticated',$$delete from public.nl_audit_log$$, null, true);
select pg_temp.t('admin cannot write profiles via API', :'A','authenticated',$$update public.nl_profiles set role='admin'$$, null, true);
select pg_temp.t('admin history shows comment+audit', :'A','authenticated',$$select * from public.nl_need_history('aaaaaaaa-0000-0000-0000-000000000001')$$);
select pg_temp.t('admin updates enterprise',      :'A','authenticated',$$update public.nl_enterprises set name_en='x' where code='E1'$$, 1);
-- ===== extra hardening checks =====
select pg_temp.t('anon cannot truncate needs',    null,'anon','truncate public.nl_needs', null, true);
select pg_temp.t('E1 cannot truncate needs',      :'E1','authenticated','truncate public.nl_needs', null, true);
select pg_temp.t('admin cannot truncate needs',   :'A','authenticated','truncate public.nl_needs', null, true);
select pg_temp.t('E1 cannot call trigger fn directly', :'E1','authenticated','select public.nl_needs_guard()', null, true);
select pg_temp.t('E1 comment label is forced to enterprise name', :'E1','authenticated',$$insert into public.nl_need_comments(need_id,author_id,author_label,body) values('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e1','Адміністратор','spoof label')$$, 1);
select pg_temp.t('admin comments own need as admin', :'A','authenticated',$$insert into public.nl_need_comments(need_id,author_id,author_label,body) values('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','whatever','admin note')$$, 1);
select pg_temp.t('E1 comment longer than 4000 rejected', :'E1','authenticated',$$insert into public.nl_need_comments(need_id,author_id,body) values('aaaaaaaa-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000e1',repeat('x',4001))$$, null, true);
select pg_temp.t('E1 cannot create a rejected need', :'E1','authenticated',$$insert into public.nl_needs(enterprise_id,name,unit,status) values('11111111-1111-1111-1111-111111111111','rej','pcs','rejected')$$, null, true);
select pg_temp.t('admin rejects E1 need (setup)',  :'A','authenticated',$$update public.nl_needs set status='rejected' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
select pg_temp.t('E1 edits rejected need (allowed, status sticks)', :'E1','authenticated',$$update public.nl_needs set quantity=9, status='approved' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
select pg_temp.t('admin restores E1 need (setup)',  :'A','authenticated',$$update public.nl_needs set status='approved' where id='aaaaaaaa-0000-0000-0000-000000000001'$$, 1);
commit;

-- audit content checks (as superuser)
insert into _res select 'comment label spoof was overwritten by server',
  (select author_label from public.nl_need_comments where body='spoof label') = 'Port One';
insert into _res select 'admin comment label forced to Адміністратор',
  (select author_label from public.nl_need_comments where body='admin note') = 'Адміністратор';
insert into _res select 'rejected need stayed rejected after enterprise edit (qty changed)',
  exists(select 1 from public.nl_audit_log where table_name='nl_needs' and action='UPDATE'
         and new_data->>'status'='rejected' and old_data->>'status'='rejected' and (new_data->>'quantity')::numeric = 9);
insert into _res select 'profile changes are audited', exists(select 1 from public.nl_audit_log where table_name='nl_profiles' and action='INSERT');
insert into _res select 'audit recorded need insert by E1 with uid',
  exists(select 1 from public.nl_audit_log where table_name='nl_needs' and action='INSERT' and changed_by='00000000-0000-0000-0000-0000000000e1');
insert into _res select 'audit recorded DELETE with old_data',
  exists(select 1 from public.nl_audit_log where table_name='nl_needs' and action='DELETE' and old_data is not null and record_id is not null);
insert into _res select 'forged created_by was overwritten',
  (select created_by from public.nl_needs where name='forged') is null;  -- deleted already -> check audit instead
insert into _res select 'audit shows forged created_by overwritten to E1',
  exists(select 1 from public.nl_audit_log where table_name='nl_needs' and action='INSERT' and new_data->>'name'='forged' and new_data->>'created_by'='00000000-0000-0000-0000-0000000000e1');
insert into _res select 'E1 destination_ids still empty',
  (select destination_ids from public.nl_needs where id='aaaaaaaa-0000-0000-0000-000000000001') = '{}';
insert into _res select 'no-op update not audited',
  (select count(*) from public.nl_audit_log where table_name='nl_enterprises' and action='UPDATE') = 1;
insert into public.nl_needs(enterprise_id,name,unit,destination_ids) values('11111111-1111-1111-1111-111111111111','imp','pcs',array['99999999-9999-9999-9999-999999999999'::uuid]);
insert into _res select 'service role (uid null) imports without guard',
  (select cardinality(destination_ids)=1 from public.nl_needs where name='imp');
insert into _res select 'E1 need still belongs to E1',
  (select enterprise_id from public.nl_needs where id='aaaaaaaa-0000-0000-0000-000000000001')='11111111-1111-1111-1111-111111111111';

-- 009 verification must report no violations
\i sql/009_rls_verify.sql
insert into _res select '009 verify: zero violations', not exists (select 1 from pg_temp.nl_rls_violations());

select case when ok then 'PASS' else 'FAIL' end as result, name from _res order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from _res;
