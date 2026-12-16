-- Migration 65: PDPA — consent evidence, data-subject requests, erase, export, breach register, ROPA.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000d0a01', 'pdadmin@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000d0a02', 'pddpo@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000d0a03', 'pdstaff@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000d0a04', 'pdcust@ssc.test', '{"full_name": "Khun Test", "phone": "0812345678", "pdpa_consent": "true", "marketing_consent": "false", "privacy_version": "2026-12"}'),
  ('00000000-0000-0000-0000-0000000d0a05', 'pdmkt@ssc.test', '{"pdpa_consent": "true", "marketing_consent": "true", "privacy_version": "2026-12"}');
update public.profiles set role = 'admin' where email = 'pdadmin@ssc.test';
update public.profiles set role = 'staff' where email in ('pddpo@ssc.test', 'pdstaff@ssc.test');
insert into public.staff_permissions (user_id, perm) values ('00000000-0000-0000-0000-0000000d0a02', 'pdpa');
insert into public.contact_messages (name, phone, email, message, user_id) values
  ('Khun Test', '0812345678', 'pdcust@ssc.test', 'hello', '00000000-0000-0000-0000-0000000d0a04');

do $$ begin
  assert (select privacy_version from public.profiles where email = 'pdcust@ssc.test') = '2026-12', 'version kept';
  assert (select pdpa_consent_at is not null and not marketing_consent from public.profiles where email = 'pdcust@ssc.test'), 'notice yes, marketing no';
  assert (select marketing_consent from public.profiles where email = 'pdmkt@ssc.test'), 'marketing yes';
  assert (select count(*) from public.consent_records where user_id = '00000000-0000-0000-0000-0000000d0a04') = 2, 'two sign-up records';
  assert (select count(*) from public.processing_activities) >= 8, 'ROPA seeded';
end $$;

set local role anon;
-- anonymous cookie banner log
insert into public.consent_records (anon_id, purpose, granted, source) values ('abc', 'cookie_functional', true, 'cookie_banner');
do $$ begin
  begin
    insert into public.consent_records (user_id, purpose, granted, source) values ('00000000-0000-0000-0000-0000000d0a04', 'marketing', true, 'cookie_banner');
    raise exception 'anon forged user consent';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
-- customer: toggles marketing on (logged), staff cannot flip it for them
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d0a04', true);
update public.profiles set marketing_consent = true where id = '00000000-0000-0000-0000-0000000d0a04';
do $$ begin
  assert (select marketing_consent and marketing_consent_at is not null from public.profiles where id = '00000000-0000-0000-0000-0000000d0a04'), 'own toggle';
  assert (select count(*) from public.consent_records where user_id = '00000000-0000-0000-0000-0000000d0a04' and purpose = 'marketing') = 2, 'toggle logged';
  assert (select count(*) from public.consent_records where anon_id = 'abc') = 0, 'cannot read anon logs';
  assert (public.export_my_data() -> 'profile' ->> 'email') = 'pdcust@ssc.test', 'export profile';
  assert jsonb_array_length(public.export_my_data() -> 'contact_messages') = 1, 'export messages';
  assert jsonb_array_length(public.export_my_data() -> 'consents') = 3, 'export consents';
end $$;
insert into public.account_requests (user_id, kind, details) values ('00000000-0000-0000-0000-0000000d0a04', 'rectify', 'fix name');
insert into public.account_requests (user_id, kind) values ('00000000-0000-0000-0000-0000000d0a04', 'delete');
do $$ begin
  assert (select due_at::date from public.account_requests where kind = 'rectify' and user_id = '00000000-0000-0000-0000-0000000d0a04') = (now() + interval '30 days')::date, 'due 30 days';
  begin
    delete from public.consent_records where user_id = '00000000-0000-0000-0000-0000000d0a04';
    raise exception 'user deleted evidence';
  exception when insufficient_privilege then null;
  end;
end $$;

-- staff without pdpa: cannot see requests, cannot flip consent
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d0a03', true);
do $$ begin
  assert (select count(*) from public.account_requests) = 0, 'no pdpa → no requests';
  assert (select count(*) from public.data_breaches) = 0, 'no breaches';
  begin
    perform public.pdpa_export_user('00000000-0000-0000-0000-0000000d0a04');
    raise exception 'staff exported';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.pdpa_resolve_request((select id from public.account_requests limit 1), 'done');
    raise exception 'staff resolved';
  exception when insufficient_privilege then null;
  end;
end $$;

-- DPO: sees and handles requests, breach register, ROPA; cannot erase (admin only)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d0a02', true);
do $$ declare r uuid; begin
  assert (select count(*) from public.account_requests where user_id = '00000000-0000-0000-0000-0000000d0a04') = 2, 'dpo sees';
  update public.profiles set marketing_consent = false where id = '00000000-0000-0000-0000-0000000d0a04';
  select id into r from public.account_requests where kind = 'rectify' and user_id = '00000000-0000-0000-0000-0000000d0a04';
  begin
    perform public.pdpa_resolve_request(r, 'rejected');
    raise exception 'reject without reason';
  exception when raise_exception then
    if sqlerrm not like '%เหตุผล%' then raise; end if;
  end;
  perform public.pdpa_resolve_request(r, 'done', 'แก้ชื่อแล้ว');
  assert (select status from public.account_requests where id = r) = 'done', 'done';
  insert into public.data_breaches (title, risk) values ('lost laptop', 'high');
  assert (select count(*) from public.data_breaches) = 1, 'breach saved';
  update public.processing_activities set retention = '3 ปี' where sort = 50;
  insert into public.site_settings (key, value) values ('privacy', '{"dpo_email": "dpo@ssc.test", "retention_contact_days": 30}');
  assert (public.pdpa_export_user('00000000-0000-0000-0000-0000000d0a04') -> 'profile' ->> 'email') = 'pdcust@ssc.test', 'dpo export';
  assert (select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000d0a04') = 1, 'dpo sees profile';
end $$;
do $$ begin
  assert (select marketing_consent from public.profiles where id = '00000000-0000-0000-0000-0000000d0a04'), 'dpo cannot flip consent';
end $$;

-- Admin: finish the delete request with erase
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000d0a01', true);
select public.pdpa_resolve_request((select id from public.account_requests where kind = 'delete' and user_id = '00000000-0000-0000-0000-0000000d0a04'), 'done', null, true);
do $$ begin
  assert (select not is_active and erased_at is not null and phone is null and email like 'erased-%' and full_name = 'ผู้ใช้ที่ลบข้อมูลแล้ว'
            from public.profiles where id = '00000000-0000-0000-0000-0000000d0a04'), 'erased';
  assert (select email is null and phone is null from public.contact_messages where user_id = '00000000-0000-0000-0000-0000000d0a04'), 'messages scrubbed';
  assert (select count(*) from public.audit_logs where action = 'pdpa_erase') = 1, 'erase logged';
  assert (public.pdpa_purge_expired() ->> 'contact_messages')::int = 0, 'purge runs';
end $$;
select public.log_data_access('export', 'reports', '{"rows": 3}');

rollback;
\echo 'ALL PDPA TESTS PASSED'
