-- Migration 64: co-sales (several sales per company) see their companies and appear in my_care_team.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000ab01', 'scsale1@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab02', 'scsale2@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab03', 'schead@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab04', 'scwh@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab05', 'sccusta@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab06', 'sccustb@ssc.test', '{}'),
  ('00000000-0000-0000-0000-00000000ab07', 'scnew@ssc.test', '{}');
update public.profiles set role = 'staff' where email in ('scsale1@ssc.test', 'scsale2@ssc.test', 'schead@ssc.test', 'scwh@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-00000000ab01', 'companies'),
  ('00000000-0000-0000-0000-00000000ab02', 'companies'),
  ('00000000-0000-0000-0000-00000000ab03', 'companies'),
  ('00000000-0000-0000-0000-00000000ab03', 'customers.all'),
  ('00000000-0000-0000-0000-00000000ab04', 'companies');
insert into public.team_members (id, full_name, department, email, user_id) values
  ('72000000-0000-0000-0000-0000000000a1', 'Scope One', 'sales', 'scsale1@ssc.test', '00000000-0000-0000-0000-00000000ab01'),
  ('72000000-0000-0000-0000-0000000000a2', 'Scope Two', 'sales', 'scsale2@ssc.test', '00000000-0000-0000-0000-00000000ab02'),
  ('72000000-0000-0000-0000-0000000000a3', 'Scope Head', 'sales', 'schead@ssc.test', '00000000-0000-0000-0000-00000000ab03');
insert into public.companies (id, tax_id, name, sales_member_id) values
  ('42000000-0000-0000-0000-0000000000a1', '6666666666660', 'Scope A Co', '72000000-0000-0000-0000-0000000000a1'),
  ('42000000-0000-0000-0000-0000000000b1', '7777777777770', 'Scope B Co', '72000000-0000-0000-0000-0000000000a2');
update public.profiles set company_id = '42000000-0000-0000-0000-0000000000a1', company_status = 'approved' where email = 'sccusta@ssc.test';
update public.profiles set company_id = '42000000-0000-0000-0000-0000000000b1', company_status = 'approved' where email = 'sccustb@ssc.test';
update public.profiles set tax_id = '7777777777770', company_status = 'pending' where email = 'scnew@ssc.test';

set local role authenticated;

-- company B gets sales one as co-sales (and the main sales twice, which the trigger drops)
reset role;
update public.companies set co_sales_member_ids = array['72000000-0000-0000-0000-0000000000a1', '72000000-0000-0000-0000-0000000000a2', '72000000-0000-0000-0000-0000000000a1']::uuid[]
 where id = '42000000-0000-0000-0000-0000000000b1';
do $$ begin
  assert (select co_sales_member_ids from public.companies where id = '42000000-0000-0000-0000-0000000000b1')
         = array['72000000-0000-0000-0000-0000000000a1']::uuid[], 'cleaned list';
end $$;
set local role authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab01', true);
do $$ begin
  assert (select count(*) from public.companies where id in ('42000000-0000-0000-0000-0000000000a1', '42000000-0000-0000-0000-0000000000b1')) = 2, 'co-sales sees B too';
  assert public.can_see_company('42000000-0000-0000-0000-0000000000b1'), 'can B as co-sales';
  assert (select count(*) from public.profiles where email in ('sccusta@ssc.test', 'sccustb@ssc.test')) = 2, 'sees B customer';
end $$;
select company_status from public.review_company_link('00000000-0000-0000-0000-00000000ab07', true);

-- customer B sees main sales first, then co-sales
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab06', true);
do $$ begin
  assert (select array_agg(full_name) from public.my_care_team()) = array['Scope Two', 'Scope One'], 'care team order';
end $$;

-- bulk edit: the head sets province + support and adds co-sales on both; scoped sales two only reaches B
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab03', true);
do $$ begin
  assert public.companies_bulk_update(array['42000000-0000-0000-0000-0000000000a1', '42000000-0000-0000-0000-0000000000b1']::uuid[],
           '{"province": "ชลบุรี", "support_member_id": "72000000-0000-0000-0000-0000000000a3", "add_co_sales": "72000000-0000-0000-0000-0000000000a3"}') = 2, 'bulk 2';
  assert (select count(*) from public.companies where province = 'ชลบุรี' and '72000000-0000-0000-0000-0000000000a3' = any(co_sales_member_ids)) = 2, 'bulk applied';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ab02', true);
do $$ begin
  assert public.companies_bulk_update(array['42000000-0000-0000-0000-0000000000a1', '42000000-0000-0000-0000-0000000000b1']::uuid[],
           '{"remove_co_sales": "72000000-0000-0000-0000-0000000000a3", "province": ""}') = 1, 'scoped bulk only own';
end $$;

-- removing the team member clears the list
reset role;
delete from public.team_members where id = '72000000-0000-0000-0000-0000000000a1';
do $$ begin
  assert (select cardinality(co_sales_member_ids) from public.companies where id = '42000000-0000-0000-0000-0000000000b1') = 0, 'removed';
end $$;

rollback;
\echo 'ALL CO-SALES TESTS PASSED'
