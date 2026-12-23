-- Migration 74: TOR Project Registration — draft, server-side submit + ID, FIFO queue, duplicates, review, approval, RLS.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000e0a01', 'toradmin@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a02', 'torreview@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a03', 'torapprove@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a04', 'torsales@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a05', 'torcust@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a06', 'torcust2@ssc.test', '{}'),
  ('00000000-0000-0000-0000-0000000e0a07', 'tornoco@ssc.test', '{}');
update public.profiles set role = 'admin' where email = 'toradmin@ssc.test';
update public.profiles set role = 'staff' where email in ('torreview@ssc.test', 'torapprove@ssc.test', 'torsales@ssc.test');
insert into public.staff_permissions (user_id, perm) values
  ('00000000-0000-0000-0000-0000000e0a02', 'tor.admin'),
  ('00000000-0000-0000-0000-0000000e0a03', 'tor.approve'),
  ('00000000-0000-0000-0000-0000000e0a04', 'tor.lookup');
insert into public.team_members (id, full_name, department) values
  ('4e500000-0000-0000-0000-000000000001', 'Sale Somchai', 'sales'),
  ('4e500000-0000-0000-0000-000000000002', 'Sale Suda', 'sales');
-- the Sales login (tor.lookup) is Sale Somchai, who looks after TOR Solar Co only
update public.team_members set user_id = '00000000-0000-0000-0000-0000000e0a04' where id = '4e500000-0000-0000-0000-000000000001';
insert into public.companies (id, tax_id, name, sales_member_id) values
  ('4e000000-0000-0000-0000-000000000001', '2222222222222', 'TOR Solar Co', '4e500000-0000-0000-0000-000000000001'),
  ('4e000000-0000-0000-0000-000000000002', '3333333333333', 'Other Co', null);
update public.profiles set company_id = '4e000000-0000-0000-0000-000000000001', company_status = 'approved', full_name = 'Khun Cust', phone = '0811111111'
 where email = 'torcust@ssc.test';
update public.profiles set company_id = '4e000000-0000-0000-0000-000000000002', company_status = 'approved', full_name = 'Khun Two', phone = '0822222222'
 where email = 'torcust2@ssc.test';
insert into public.products (id, name, slug, is_published) values ('4e100000-0000-0000-0000-000000000001', 'Panel X', 'tor-panel-x', true);
insert into public.product_variants (id, product_id, sku, name) values ('4e200000-0000-0000-0000-000000000001', '4e100000-0000-0000-0000-000000000001', 'TOR-PX-620', '620W');
-- registered projects (Dec 23: a request must pick one)
insert into public.tor_projects (id, project_name, province, company_id) values
  ('4e310000-0000-0000-0000-000000000001', 'โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา ปี 2569', 'ขอนแก่น', '4e000000-0000-0000-0000-000000000001'),
  ('4e310000-0000-0000-0000-000000000002', 'โครงการติดตั้งโซลาร์เซลล์ อบต. บ้านนา ปี 2570', 'ขอนแก่น', '4e000000-0000-0000-0000-000000000002'),
  ('4e310000-0000-0000-0000-000000000009', 'โครงการลบได้', 'ชลบุรี', '4e000000-0000-0000-0000-000000000001');
update public.tor_settings set admin_emails = '{central@ssc.test}', email_enabled = true;

do $$ begin
  assert public.tor_similarity('โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา', 'โครงการติดตั้งโซลาร์เซลล์ อบต. บ้านนา') = 1, 'spaces/dots ignored';
  assert public.tor_similarity('โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา ปี 2569', 'โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา ปี 2570') >= 0.9, 'near-identical ≥ 0.9';
  assert public.tor_similarity('โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา', 'ปรับปรุงถนนลาดยาง เทศบาลเมือง') < 0.5, 'different names low';
end $$;

set local role authenticated;

-- a customer without an approved company cannot start
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a07', true);
do $$ begin
  begin
    insert into public.tor_registrations (project_name) values ('x');
    raise exception 'no-company insert allowed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- customer 1: draft → items → docs → submit
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
insert into public.tor_registrations (id, project_id, client_token, project_name, project_no, egp_no, agency, province, status, reg_no, applicant_name)
values ('4e300000-0000-0000-0000-000000000001', '4e310000-0000-0000-0000-000000000001', '4e900000-0000-0000-0000-000000000001', 'โครงการติดตั้งโซลาร์เซลล์ อบต.บ้านนา ปี 2569',
        'P-69/001', '69019000001', 'อบต.บ้านนา', 'ขอนแก่น', 'approved', 'TOR-2099-000001', 'Forged');
do $$
declare r record;
begin
  select * into r from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001';
  assert r.status = 'draft' and r.reg_no is null, 'status/reg_no forced';
  assert r.applicant_name = 'Khun Cust' and r.company_name = 'TOR Solar Co' and r.company_tax_id = '2222222222222', 'snapshot from DB';
  assert r.sales_member_id = '4e500000-0000-0000-0000-000000000001' and r.sales_name = 'Sale Somchai', 'default sales = company sales';
  update public.tor_registrations set sales_name = 'Forged' where id = r.id;
  assert (select sales_name from public.tor_registrations where id = r.id) = 'Sale Somchai', 'sales name comes from team_members';
  begin
    perform public.tor_submit('4e300000-0000-0000-0000-000000000001');
    raise exception 'submitted without items';
  exception when invalid_parameter_value then null;
  end;
  begin
    update public.tor_registrations set status = 'in_progress' where id = '4e300000-0000-0000-0000-000000000001';
    raise exception 'customer changed status';
  exception when insufficient_privilege then null;
  end;
end $$;
insert into public.tor_registration_items (registration_id, variant_id, product_name, qty, watt_per_unit)
values ('4e300000-0000-0000-0000-000000000001', '4e200000-0000-0000-0000-000000000001', 'typed', 100, 620),
       ('4e300000-0000-0000-0000-000000000001', null, 'Inverter 50kW', 2, 0);
insert into public.tor_doc_requests (registration_id, doc_type_id, status, doc_no)
select '4e300000-0000-0000-0000-000000000001', id, 'issued', 'FAKE-1' from public.tor_doc_types where code = 'MAF';
insert into public.tor_doc_requests (registration_id, doc_type_id) select '4e300000-0000-0000-0000-000000000001', id from public.tor_doc_types where code = 'OTHER';
do $$
declare r record; j jsonb;
begin
  select * into r from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001';
  assert r.total_kwp = 62, 'total kWp 100 × 620 W';
  assert (select product_name from public.tor_registration_items where sku = 'TOR-PX-620') = 'Panel X · 620W', 'item from Product Master';
  assert (select status = 'requested' and doc_no is null from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id where t.code = 'MAF'), 'customer cannot issue';
  begin
    perform public.tor_submit('4e300000-0000-0000-0000-000000000001');
    raise exception 'other without text';
  exception when invalid_parameter_value then null;
  end;
  update public.tor_doc_requests set other_text = 'หนังสือรับรองผลงาน' where other_text is null;
  -- several typed documents ("+ เพิ่มรายการ") on one request; the same text twice is refused
  insert into public.tor_doc_requests (registration_id, doc_type_id, other_text)
  select '4e300000-0000-0000-0000-000000000001', id, 'หนังสือรับรองโรงงาน' from public.tor_doc_types where code = 'OTHER';
  begin
    insert into public.tor_doc_requests (registration_id, doc_type_id, other_text)
    select '4e300000-0000-0000-0000-000000000001', id, 'หนังสือรับรองโรงงาน' from public.tor_doc_types where code = 'OTHER';
    raise exception 'same typed document twice';
  exception when unique_violation then null;
  end;
  j := public.tor_submit('4e300000-0000-0000-0000-000000000001');
  assert j ->> 'reg_no' ~ ('^TOR-' || extract(year from now() at time zone 'Asia/Bangkok')::int || '-[0-9]{6}$'), 'TOR-YYYY-XXXXXX';
  assert (public.tor_submit('4e300000-0000-0000-0000-000000000001') ->> 'already')::boolean, 'second submit is a no-op';
  select * into r from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001';
  assert r.status = 'in_progress' and r.stage = 'queue' and r.submitted_at is not null, 'in progress, in queue';
  assert (select count(*) from public.tor_events where registration_id = r.id and action = 'submitted') = 1, 'one submitted event';
  begin
    update public.tor_registrations set project_name = 'changed' where id = r.id;
    if found then raise exception 'customer edited after submit'; end if;
  end;
  assert (select project_name from public.tor_registrations where id = r.id) <> 'changed', 'locked after submit';
end $$;

-- customer 2: same project no. + near-identical name → duplicate warnings, not rejected
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a06', true);
insert into public.tor_registrations (id, project_id, project_name, project_no, agency, province)
values ('4e300000-0000-0000-0000-000000000002', '4e310000-0000-0000-0000-000000000002', 'โครงการติดตั้งโซลาร์เซลล์ อบต. บ้านนา ปี 2570', 'p 69-001', 'อบต.บ้านนา', 'ขอนแก่น');
insert into public.tor_registration_items (registration_id, product_name, qty, watt_per_unit) values ('4e300000-0000-0000-0000-000000000002', 'Panel', 10, 550);
insert into public.tor_doc_requests (registration_id, doc_type_id) select '4e300000-0000-0000-0000-000000000002', id from public.tor_doc_types where code = 'MAF';
do $$
declare j jsonb;
begin
  assert (select count(*) from public.tor_registrations) = 1, 'customer 2 sees only own';
  assert (select count(*) from public.tor_registration_items) = 1, 'own items only';
  begin
    perform public.tor_submit('4e300000-0000-0000-0000-000000000002');
    raise exception 'submitted without sales';
  exception when invalid_parameter_value then null;
  end;
  update public.tor_registrations set sales_member_id = '4e500000-0000-0000-0000-000000000002' where id = '4e300000-0000-0000-0000-000000000002';
  assert (select sales_name from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000002') = 'Sale Suda', 'customer picks sales';
  j := public.tor_submit('4e300000-0000-0000-0000-000000000002');
  assert (j ->> 'duplicates')::int = 2, 'project_no + name warnings';
  assert (select status from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000002') = 'in_progress', 'not auto-rejected';
  assert (select count(*) from public.tor_duplicates) = 0, 'customer cannot read duplicate tab';
end $$;

-- Sales: lookup only, limited
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a04', true);
do $$
declare n int;
begin
  assert (select count(*) from public.tor_registrations) = 0, 'sales has no table access';
  select count(*) into n from public.tor_lookup('P-69/001');
  assert n = 1, 'sales sees only own customers (Dec 23)';
  assert (select company_name from public.tor_lookup('P-69/001') limit 1) = 'TOR Solar Co', 'own customer company shown';
  assert (select count(*) from public.tor_lookup((select reg_no from public.tor_lookup('P-69/001') limit 1))) >= 1, 'lookup by reg id';
  assert (select count(*) from public.tor_lookup('ติดตั้งโซลาร์เซลล์ อบต.บ้านนา')) = 1, 'lookup by name (own customer only)';
  assert (select count(*) from public.tor_lookup('69/0')) >= 1, 'lookup by part of a project no.';
  assert (select count(*) from public.tor_lookup('บ้านนา')) >= 1, 'lookup by part of a name';
  assert (select count(*) from public.tor_lookup((select right(reg_no, 4) from public.tor_lookup('P-69/001') limit 1))) >= 1, 'lookup by part of reg id';
  begin
    perform public.tor_take_next();
    raise exception 'sales took from queue';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Admin reviewer: FIFO, duplicates must be checked before forwarding
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$
declare v uuid; d record;
begin
  assert (select count(*) from public.tor_registrations) = 2, 'admin sees all';
  v := public.tor_take_next();
  assert v = '4e300000-0000-0000-0000-000000000001', 'oldest first';
  perform public.tor_forward(v, 'ok');
  v := public.tor_take_next();
  assert v = '4e300000-0000-0000-0000-000000000002', 'second next';
  assert public.tor_take_next() is null, 'queue empty';
  begin
    perform public.tor_forward(v, null);
    raise exception 'forwarded with open duplicates';
  exception when object_not_in_prerequisite_state then null;
  end;
  update public.tor_registrations set review_note = 'checked docs', agency = 'อบต.บ้านนา อ.เมือง' where id = v;
  assert exists (select 1 from public.tor_events where registration_id = v and action = 'edited' and changes ? 'agency'), 'admin edit logged';
  for d in select * from public.tor_duplicates where registration_id = v and status = 'open' loop
    perform public.tor_resolve_duplicate(d.id, 'not_duplicate', 'คนละระยะ');
  end loop;
  assert not (select dup_flag from public.tor_registrations where id = v), 'flag cleared';
  perform public.tor_forward(v, 'ตรวจแล้ว');
  begin
    perform public.tor_decide(v, 'approved', null);
    raise exception 'reviewer approved';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Approver
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a03', true);
do $$ begin
  begin
    perform public.tor_decide('4e300000-0000-0000-0000-000000000002', 'rejected', '');
    raise exception 'reject without reason';
  exception when invalid_parameter_value then null;
  end;
  perform public.tor_decide('4e300000-0000-0000-0000-000000000002', 'rejected', 'ซ้ำกับโครงการที่ลงทะเบียนไว้แล้ว');
  perform public.tor_decide('4e300000-0000-0000-0000-000000000001', 'approved', null);
  assert (select status from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001') = 'approved', 'approved';
  assert (select decision_reason from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000002') like 'ซ้ำ%', 'reason kept';
end $$;

-- after approval the project waits for SPPM; only the RPC changes it
do $$ begin
  assert (select sppm_status = 'pending' and sppm_sent_at is not null from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001'), 'approval sends to SPPM';
  assert (select sppm_status from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000002') is null, 'rejected not sent';
  begin
    perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'rejected', '');
    raise exception 'SPPM rejected without a reason';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000002', 'approved', null);
    raise exception 'SPPM on a rejected request';
  exception when object_not_in_prerequisite_state then null;
  end;
  perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'approved', 'ok');
  assert (select sppm_status = 'approved' and sppm_decided_at is not null from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001'), 'SPPM approved';
  perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'pending', null);
  assert (select sppm_status = 'pending' and sppm_decided_at is null from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000001'), 'back to waiting';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  begin
    update public.tor_registrations set sppm_status = 'approved' where id = '4e300000-0000-0000-0000-000000000001';
    if found then raise exception 'customer set SPPM status'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'approved', null);
    raise exception 'customer called tor_sppm_set';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Admin issues a document: running number
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$
declare v text;
begin
  v := public.tor_issue_doc((select d.id from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
                              where d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF'));
  assert v ~ '^MAF-[0-9]{4}-0001$', 'doc no ' || v;
end $$;

-- Admin adds / removes requested documents on a submitted request
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$ begin
  insert into public.tor_doc_requests (registration_id, doc_type_id)
  select '4e300000-0000-0000-0000-000000000001', id from public.tor_doc_types where code = 'DATASHEET';
  delete from public.tor_doc_requests d using public.tor_doc_types t
   where t.id = d.doc_type_id and d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'DATASHEET';
  assert not found is false, 'admin removed a requested document';
end $$;
-- Admin keeps edited MAF wording; the customer cannot change it
do $$ begin
  update public.tor_doc_requests d set content_html = '<p>แก้ไขแล้ว</p>', doc_fields = '{"no":"SPPM-CD-6508-2845","date":"2026-12-17"}' from public.tor_doc_types t
   where t.id = d.doc_type_id and d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  assert found, 'admin saved wording';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  begin
    update public.tor_doc_requests set content_html = 'x' where registration_id = '4e300000-0000-0000-0000-000000000001';
    if found then raise exception 'customer edited wording'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.tor_doc_requests set doc_fields = '{"no":"X-1"}' where registration_id = '4e300000-0000-0000-0000-000000000001';
    if found then raise exception 'customer edited the document number'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;
-- Approver fixes the letter no. + date; the customer cannot; only MAF / WARRANTY
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a03', true);
do $$ declare v uuid; begin
  select d.id into v from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
   where d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  perform public.tor_doc_set_fields(v, 'SPPM-CD-6512-0001', '2026-12-25', null);
  assert (select doc_fields->>'no' = 'SPPM-CD-6512-0001' and doc_fields->>'date' = '2026-12-25' and content_html = '<p>แก้ไขแล้ว</p>'
            from public.tor_doc_requests where id = v), 'approver set no + date, wording kept';
  begin
    perform public.tor_doc_set_fields(v, '', '2026-12-25', null);
    raise exception 'empty no accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ declare v uuid; begin
  select d.id into v from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
   where d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  begin
    perform public.tor_doc_set_fields(v, 'X-0001', '2026-12-25', null);
    raise exception 'customer set the document no.';
  exception when insufficient_privilege then null;
  end;
end $$;
-- public QR check: anyone (anon) can read the letter facts by token; random tokens find nothing
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
do $$ declare v uuid; n int; begin
  select count(*) into n from public.tor_verify_doc(gen_random_uuid());
  assert n = 0, 'unknown token finds nothing';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$ declare v uuid; x record; begin
  select d.verify_token into v from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
   where d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  assert v is not null, 'every request has a verify token';
  select * into x from public.tor_verify_doc(v);
  assert x.doc_no = 'SPPM-CD-6512-0001' and x.doc_date = '2026-12-25' and x.project_name is not null, 'verify shows letter no/date/project';
  assert x.valid is false, 'not valid until issued + SSC + SPPM approved';
end $$;
-- MAF / warranty file: customer reads it only after SPPM approved; staff always
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$ begin
  update public.tor_doc_requests d set file_path = '4e300000-0000-0000-0000-000000000001/maf.pdf' from public.tor_doc_types t
   where t.id = d.doc_type_id and d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  assert found, 'admin attached MAF file';
  assert public.tor_file_readable('4e300000-0000-0000-0000-000000000001/maf.pdf'), 'admin reads MAF before SPPM';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  assert not public.tor_file_readable('4e300000-0000-0000-0000-000000000001/maf.pdf'), 'customer cannot read MAF before SPPM approved';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$ begin perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'approved', null); end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  assert public.tor_file_readable('4e300000-0000-0000-0000-000000000001/maf.pdf'), 'customer reads MAF after SPPM approved';
end $$;
do $$ begin
  assert public.tor_file_readable('letter/sign-1.png'), 'customer with an SPPM-approved request reads letter images';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a06', true);
do $$ begin
  assert not public.tor_file_readable('letter/sign-1.png'), 'other customer cannot read letter images';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$ begin perform public.tor_sppm_set('4e300000-0000-0000-0000-000000000001', 'pending', null); end $$;
-- the customer cannot change documents after submitting
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  delete from public.tor_doc_requests where registration_id = '4e300000-0000-0000-0000-000000000001';
  assert not found, 'customer cannot remove documents after submit';
end $$;

-- customer sees public history + result, not internal steps
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  assert (select count(*) from public.tor_events where action in ('taken', 'forwarded')) = 0, 'internal steps hidden';
  assert (select count(*) from public.tor_events where action in ('submitted', 'approved', 'doc_issued')) = 3, 'public steps shown';
end $$;

reset role;
-- e-mails: customer confirmation + central admin alert on submit, result mails; retry after a failure
do $$
declare n int;
begin
  select count(*) into n from public.tor_emails_due(100);
  assert n = 6, 'two submits × (customer + admin) + two results, got ' || n;
  perform public.record_tor_email(e.event_id, e.to_email, e.audience, case when e.audience = 'admin' then 'smtp down' end)
     from public.tor_emails_due(100) e;
  assert (select count(*) from public.tor_emails_due(100)) = 0, 'failed waits for back-off';
  update public.tor_email_log set updated_at = now() - interval '1 hour' where status = 'failed';
  assert (select count(*) from public.tor_emails_due(100)) = 2, 'failed retried';
end $$;

-- SOLAR PPM import keeps legacy ID + original date
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a01', true);
do $$
declare j jsonb;
begin
  j := public.tor_import_legacy('[{"legacy_reg_id":"PPM-0001","created_at":"2025-03-01T10:00:00+07:00","project_name":"โครงการเก่า","project_no":"OLD-1","agency":"อบจ.","province":"ชลบุรี","status":"approved","company_tax_id":"2222222222222"}]'::jsonb);
  assert (j ->> 'inserted')::int = 1, 'imported';
  assert (select reg_no like 'TOR-2025-%' and legacy_created_at = '2025-03-01T10:00:00+07:00'::timestamptz and company_id = '4e000000-0000-0000-0000-000000000001'
            from public.tor_registrations where legacy_reg_id = 'PPM-0001'), 'legacy id/date/company';
  j := public.tor_import_legacy('[{"legacy_reg_id":"PPM-0001","project_name":"โครงการเก่า (แก้)"}]'::jsonb);
  assert (j ->> 'updated')::int = 1 and (select count(*) from public.tor_registrations where legacy_reg_id = 'PPM-0001') = 1, 'upsert';
end $$;


-- customer deletes own request: draft, or submitted but still in the queue; not after an Admin took it
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
insert into public.tor_registrations (id, project_name, project_no, agency, province)
values ('4e300000-0000-0000-0000-000000000009', 'โครงการลบได้', 'DEL-1', 'อบต.ทดสอบ', 'ชลบุรี');
insert into public.tor_registration_items (registration_id, product_name, qty, watt_per_unit) values ('4e300000-0000-0000-0000-000000000009', 'Panel', 1, 500);
insert into public.tor_doc_requests (registration_id, doc_type_id) select '4e300000-0000-0000-0000-000000000009', id from public.tor_doc_types where code = 'MAF';
do $$ begin
  begin
    perform public.tor_submit('4e300000-0000-0000-0000-000000000009');
    assert false, 'submit without a registered project must fail';
  exception when check_violation then null; end;
  update public.tor_registrations set project_id = '4e310000-0000-0000-0000-000000000009', project_name = 'typed' where id = '4e300000-0000-0000-0000-000000000009';
  assert (select project_name from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000009') = 'โครงการลบได้', 'name follows the project';
  perform public.tor_submit('4e300000-0000-0000-0000-000000000009');
  assert public.tor_can_withdraw('4e300000-0000-0000-0000-000000000009'), 'queued = can delete';
  begin
    perform public.tor_withdraw('4e300000-0000-0000-0000-000000000001');
    raise exception 'deleted a request already decided';
  exception when object_not_in_prerequisite_state then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a06', true);
do $$ begin
  begin
    perform public.tor_withdraw('4e300000-0000-0000-0000-000000000009');
    raise exception 'deleted someone else''s request';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a05', true);
do $$ begin
  perform public.tor_withdraw('4e300000-0000-0000-0000-000000000009');
  assert not exists (select 1 from public.tor_registrations where id = '4e300000-0000-0000-0000-000000000009'), 'deleted';
end $$;
reset role;


-- Admin takes back / cancels / reopens a document; Approver undoes a decision
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a02', true);
do $$
declare v_req uuid; v_no text;
begin
  select d.id, d.doc_no into v_req, v_no from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
   where d.registration_id = '4e300000-0000-0000-0000-000000000001' and t.code = 'MAF';
  perform public.tor_doc_set_status(v_req, 'requested', 'ผิดชื่อบริษัท');
  assert (select status = 'requested' and doc_no = v_no and file_path is null from public.tor_doc_requests where id = v_req), 'taken back, number kept';
  assert public.tor_issue_doc(v_req) = v_no, 're-issue keeps the number';
  perform public.tor_doc_set_status(v_req, 'cancelled', null);
  assert (select status from public.tor_doc_requests where id = v_req) = 'cancelled', 'cancelled';
  perform public.tor_doc_set_status(v_req, 'requested', null);
  assert exists (select 1 from public.tor_events where registration_id = '4e300000-0000-0000-0000-000000000001' and action = 'doc_reopened'), 'logged';
  begin
    perform public.tor_reopen('4e300000-0000-0000-0000-000000000001', 'ทดสอบ');
    raise exception 'admin without approve undid a decision';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000e0a03', true);
do $$ begin
  begin
    perform public.tor_reopen('4e300000-0000-0000-0000-000000000001', '');
    raise exception 'undo without a reason';
  exception when invalid_parameter_value then null;
  end;
  perform public.tor_reopen('4e300000-0000-0000-0000-000000000001', 'อนุมัติผิดรายการ');
end $$;
reset role;
do $$ begin
  assert (select status = 'in_progress' and stage = 'admin_review' and decided_at is null from public.tor_registrations
           where id = '4e300000-0000-0000-0000-000000000001'), 'back to admin review';
end $$;

rollback;
select 'ALL TOR REGISTRATION TESTS PASSED';
