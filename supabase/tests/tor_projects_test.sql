-- Migrations 92–93: customers register their own projects; Sales see their customers'; TOR Admin sees all.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000e0b01', 'tpsales@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b02', 'tpsales2@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b03', 'tpadmin@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b04', 'tpcust@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b05', 'tpstaff@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0b06', 'tpcust2@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('tpsales@ssc.test', 'tpsales2@ssc.test', 'tpadmin@ssc.test', 'tpstaff@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-0000000e0b01', 'tor.lookup'),
  ('00000000-0000-0000-0000-0000000e0b02', 'tor.lookup'),
  ('00000000-0000-0000-0000-0000000e0b03', 'tor.admin');
insert into public.team_members (id, full_name, department, user_id) values
  ('4e920000-0000-0000-0000-000000000001', 'TP Sale A', 'sales', '00000000-0000-0000-0000-0000000e0b01'),
  ('4e920000-0000-0000-0000-000000000002', 'TP Sale B', 'sales', '00000000-0000-0000-0000-0000000e0b02');
insert into public.companies (id, tax_id, name, sales_member_id) values
  ('4e910000-0000-0000-0000-000000000001', '4444444444444', 'TP Cust Co', '4e920000-0000-0000-0000-000000000001'),
  ('4e910000-0000-0000-0000-000000000002', '5555555555555', 'TP Other Co', '4e920000-0000-0000-0000-000000000002');
update public.profiles set company_id = '4e910000-0000-0000-0000-000000000001', company_status = 'approved' where email = 'tpcust@ssc.test';
update public.profiles set company_id = '4e910000-0000-0000-0000-000000000002', company_status = 'approved' where email = 'tpcust2@ssc.test';

set local role authenticated;
-- customer registers: company + creator + default sales come from the account
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b04', true);
insert into public.tor_projects (id, project_name, province, company_id, created_by, note)
  values ('4e900000-0000-0000-0000-000000000011', 'โครงการของลูกค้า', 'ลำปาง', '4e910000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000e0b03', 'note');
do $$ begin
  assert (select company_id from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011') = '4e910000-0000-0000-0000-000000000001', 'company forced to own';
  assert (select created_by from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011') = '00000000-0000-0000-0000-0000000e0b04', 'creator forced';
  assert (select sales_member_id from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011') = '4e920000-0000-0000-0000-000000000001', 'default sales';
end $$;
update public.tor_projects set note = 'ok', company_id = '4e910000-0000-0000-0000-000000000002' where id = '4e900000-0000-0000-0000-000000000011';
do $$ begin
  assert (select company_id from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011') = '4e910000-0000-0000-0000-000000000001', 'cannot move company';
  assert (select count(*) from public.tor_my_projects()) = 1, 'rpc lists own projects';
end $$;

-- another customer company sees nothing of it, and cannot link it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b06', true);
insert into public.tor_projects (id, project_name, province) values ('4e900000-0000-0000-0000-000000000012', 'โครงการบริษัทอื่น', 'ลำปาง');
do $$
declare v uuid;
begin
  assert (select count(*) from public.tor_projects) = 1, 'other customer sees only own';
  insert into public.tor_registrations (project_name) values ('x') returning id into v;
  begin
    update public.tor_registrations set project_id = '4e900000-0000-0000-0000-000000000011' where id = v;
    assert false, 'other company project must fail';
  exception when insufficient_privilege then null; end;
  update public.tor_registrations set project_id = '4e900000-0000-0000-0000-000000000012' where id = v;
end $$;

-- Sales A sees only their customer's project, cannot add or change it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b01', true);
do $$ begin
  assert (select count(*) from public.tor_projects) = 1, 'sales sees own customer only';
  assert (select project_name from public.tor_projects) = 'โครงการของลูกค้า', 'right one';
  update public.tor_projects set note = 'x';
  delete from public.tor_projects where true;
  assert (select note from public.tor_projects) = 'ok', 'sales cannot edit/delete';
  begin
    insert into public.tor_projects (project_name) values ('x');
    assert false, 'staff insert must fail';
  exception when insufficient_privilege then null; end;
end $$;

-- staff without TOR perms sees nothing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b05', true);
do $$ begin assert (select count(*) from public.tor_projects) = 0, 'staff without TOR perm sees nothing'; end $$;

-- TOR Admin sees all, edits and deletes
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0b03', true);
do $$ begin assert (select count(*) from public.tor_projects) = 2, 'admin sees all'; end $$;
update public.tor_projects set note = 'admin' where id = '4e900000-0000-0000-0000-000000000011';
do $$ begin assert (select note from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011') = 'admin', 'admin edits'; end $$;
delete from public.tor_projects where id = '4e900000-0000-0000-0000-000000000011';
do $$ begin assert (select count(*) from public.tor_projects) = 1, 'admin deletes'; end $$;

rollback;
select 'ALL TOR PROJECT TESTS PASSED';
