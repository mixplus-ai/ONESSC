-- Migration 92: TOR project register (staff only; creator or TOR Admin edits/deletes).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000e0b01', 'tpsales@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b02', 'tpsales2@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b03', 'tpadmin@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b04', 'tpcust@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b05', 'tpstaff@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('tpsales@ssc.test', 'tpsales2@ssc.test', 'tpadmin@ssc.test', 'tpstaff@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-0000000e0b01', 'tor.lookup'),
  ('00000000-0000-0000-0000-0000000e0b02', 'tor.lookup'),
  ('00000000-0000-0000-0000-0000000e0b03', 'tor.admin');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b01', true);
insert into public.tor_projects (id, project_name, province, other_docs, created_by)
  values ('4e900000-0000-0000-0000-000000000001', 'ติดตั้งโซลาร์ อบต.บ้านนา', 'ลำปาง', '{หนังสือแต่งตั้ง}', '00000000-0000-0000-0000-0000000e0b03');
do $$ begin
  assert (select created_by from public.tor_projects where id = '4e900000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-0000000e0b01', 'creator forced';
end $$;
update public.tor_projects set note = 'ok' where id = '4e900000-0000-0000-0000-000000000001';

-- another sales person sees it but cannot change it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b02', true);
do $$ begin
  assert (select count(*) from public.tor_projects) = 1, 'sales sees all projects';
  update public.tor_projects set note = 'x' where id = '4e900000-0000-0000-0000-000000000001';
  delete from public.tor_projects where id = '4e900000-0000-0000-0000-000000000001';
  assert (select note from public.tor_projects where id = '4e900000-0000-0000-0000-000000000001') = 'ok', 'other sales cannot edit/delete';
end $$;

-- customer and staff without TOR perms see nothing and cannot add
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b04', true);
do $$ begin
  assert (select count(*) from public.tor_projects) = 0, 'customer sees nothing';
  begin
    insert into public.tor_projects (project_name) values ('x');
    assert false, 'customer insert must fail';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b05', true);
do $$ begin assert (select count(*) from public.tor_projects) = 0, 'staff without TOR perm sees nothing'; end $$;

-- TOR Admin edits and deletes
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b03', true);
update public.tor_projects set note = 'admin' where id = '4e900000-0000-0000-0000-000000000001';
do $$ begin assert (select note from public.tor_projects where id = '4e900000-0000-0000-0000-000000000001') = 'admin', 'admin edits'; end $$;
delete from public.tor_projects where id = '4e900000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.tor_projects) = 0, 'admin deletes'; end $$;

rollback;
select 'ALL TOR PROJECT TESTS PASSED';
