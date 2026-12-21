-- TOR add-on (Dec 21 2026): for a database that already ran the first version of 20261221000074.
-- Safe to run more than once. Adds "sales in charge" to each registration and refreshes the TOR policies
-- (row-independent helpers wrapped in (select ...)).
-- 1) sales in charge
alter table public.tor_registrations
  add column if not exists sales_member_id uuid references public.team_members (id) on delete set null,
  add column if not exists sales_name text;
create index if not exists tor_reg_sales_idx on public.tor_registrations (sales_member_id);

-- fill existing rows from the company's main sales
update public.tor_registrations r
   set sales_member_id = c.sales_member_id,
       sales_name = (select t.full_name from public.team_members t where t.id = c.sales_member_id)
  from public.companies c
 where c.id = r.company_id and r.sales_member_id is null and c.sales_member_id is not null;

-- 2) functions that know about the sales
create or replace function public.tor_reg_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rpc boolean := coalesce(current_setting('tor.rpc', true), '') = 'on';
  p record;
begin
  if tg_op = 'INSERT' then
    if not v_rpc then
      if auth.uid() is null then return new; end if;  -- service role / SQL editor
      new.user_id := auth.uid();
      new.status := 'draft'; new.stage := 'draft'; new.reg_no := null; new.submitted_at := null; new.queue_seq := null;
      new.reviewer_id := null; new.forwarded_by := null; new.decided_by := null; new.decided_at := null; new.decision_reason := null;
      new.source := 'portal'; new.legacy_reg_id := null; new.legacy_created_at := null; new.dup_flag := false;
    end if;
    -- applicant + company come from the existing account, not from what the browser sent
    if new.user_id is not null then
      select pr.full_name, pr.email, pr.phone, pr.position, pr.company_id, pr.company_status into p
        from public.profiles pr where pr.id = new.user_id;
      if found then
        new.applicant_name := coalesce(p.full_name, new.applicant_name);
        new.applicant_email := coalesce(p.email, new.applicant_email);
        new.applicant_phone := coalesce(p.phone, new.applicant_phone);
        new.applicant_position := coalesce(p.position, new.applicant_position);
        if p.company_status = 'approved' then
          new.company_id := p.company_id;
          select c.name, c.tax_id into new.company_name, new.company_tax_id from public.companies c where c.id = p.company_id;
        elsif not v_rpc then
          new.company_id := null;
        end if;
      end if;
    end if;
    if new.sales_member_id is null and new.company_id is not null then
      select c.sales_member_id into new.sales_member_id from public.companies c where c.id = new.company_id;
    end if;
    new.sales_name := (select t.full_name from public.team_members t where t.id = new.sales_member_id);
  else
    if new.sales_member_id is distinct from old.sales_member_id then
      new.sales_name := (select t.full_name from public.team_members t where t.id = new.sales_member_id);
    elsif not v_rpc and auth.uid() is not null then
      new.sales_name := old.sales_name;
    end if;
    new.updated_at := now();
    if not v_rpc and auth.uid() is not null then
      if new.reg_no is distinct from old.reg_no or new.status is distinct from old.status or new.stage is distinct from old.stage
         or new.user_id is distinct from old.user_id or new.company_id is distinct from old.company_id
         or new.submitted_at is distinct from old.submitted_at or new.queue_seq is distinct from old.queue_seq
         or new.dup_flag is distinct from old.dup_flag or new.reviewer_id is distinct from old.reviewer_id
         or new.review_started_at is distinct from old.review_started_at
         or new.forwarded_by is distinct from old.forwarded_by or new.forwarded_at is distinct from old.forwarded_at
         or new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
         or new.decision_reason is distinct from old.decision_reason or new.source is distinct from old.source
         or new.legacy_reg_id is distinct from old.legacy_reg_id or new.legacy_created_at is distinct from old.legacy_created_at
         or new.client_token is distinct from old.client_token
         or new.applicant_name is distinct from old.applicant_name or new.applicant_email is distinct from old.applicant_email
         or new.company_name is distinct from old.company_name or new.company_tax_id is distinct from old.company_tax_id then
        raise exception 'เปลี่ยนสถานะหรือข้อมูลผู้สมัครได้ผ่านขั้นตอนของระบบเท่านั้น' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.tor_reg_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_changes jsonb := '{}'::jsonb;
  k text;
begin
  if old.stage = 'draft' or coalesce(current_setting('tor.rpc', true), '') = 'on' then return new; end if;
  foreach k in array array['project_name', 'project_no', 'egp_no', 'tor_no', 'agency', 'province', 'district', 'subdistrict',
                           'project_size_kwp', 'details', 'doc_note', 'review_note', 'applicant_phone', 'applicant_position', 'sales_name'] loop
    if (to_jsonb(old) -> k) is distinct from (to_jsonb(new) -> k) then
      v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('old', to_jsonb(old) -> k, 'new', to_jsonb(new) -> k));
    end if;
  end loop;
  if v_changes <> '{}'::jsonb then
    insert into public.tor_events (registration_id, action, from_stage, to_stage, changes, public_note, actor_id)
    values (new.id, 'edited', old.stage, new.stage, v_changes, false, auth.uid());
    if v_changes ?| array['project_name', 'project_no', 'egp_no'] then
      perform public.tor_check_duplicates(new.id);
    end if;
  end if;
  return new;
end $$;

create or replace function public.tor_submit(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record;
  p record;
  v_errors text[] := '{}';
  v_no text;
  v_dups int;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or r.user_id is distinct from auth.uid() then
    raise exception 'ไม่พบคำขอนี้' using errcode = '42501';
  end if;
  if r.status <> 'draft' then
    -- second click / retry: return what the first one produced
    return jsonb_build_object('reg_no', r.reg_no, 'status', r.status, 'already', true);
  end if;

  select pr.*, c.name as co_name, c.tax_id as co_tax into p
    from public.profiles pr left join public.companies c on c.id = pr.company_id
   where pr.id = auth.uid();
  if p.company_status is distinct from 'approved' or p.company_id is null then
    v_errors := array_append(v_errors, 'บัญชียังไม่ได้ผูกกับบริษัทที่อนุมัติแล้ว');
  end if;
  if coalesce(trim(p.full_name), '') = '' then v_errors := array_append(v_errors, 'กรุณากรอกชื่อ-นามสกุลในข้อมูลส่วนตัว'); end if;
  if coalesce(trim(p.phone), '') = '' then v_errors := array_append(v_errors, 'กรุณากรอกเบอร์โทรในข้อมูลส่วนตัว'); end if;
  if r.sales_member_id is null or not exists (select 1 from public.team_members t where t.id = r.sales_member_id) then
    v_errors := array_append(v_errors, 'กรุณาเลือกเซลล์ที่ดูแล');
  end if;
  if coalesce(trim(r.project_name), '') = '' then v_errors := array_append(v_errors, 'กรุณากรอกชื่อโครงการ'); end if;
  if coalesce(trim(r.agency), '') = '' then v_errors := array_append(v_errors, 'กรุณากรอกชื่อหน่วยงาน'); end if;
  if coalesce(trim(r.province), '') = '' then v_errors := array_append(v_errors, 'กรุณาเลือกจังหวัด'); end if;
  if coalesce(trim(r.project_no), '') = '' and coalesce(trim(r.egp_no), '') = '' then
    v_errors := array_append(v_errors, 'กรุณากรอกเลขโครงการ หรือเลข e-GP อย่างน้อย 1 ช่อง');
  end if;
  if not exists (select 1 from public.tor_registration_items i where i.registration_id = p_id) then
    v_errors := array_append(v_errors, 'กรุณาเพิ่มสินค้าอย่างน้อย 1 รายการ');
  end if;
  if not exists (select 1 from public.tor_doc_requests d where d.registration_id = p_id) then
    v_errors := array_append(v_errors, 'กรุณาเลือกเอกสารที่ต้องการอย่างน้อย 1 รายการ');
  end if;
  if exists (select 1 from public.tor_doc_requests d join public.tor_doc_types t on t.id = d.doc_type_id
              where d.registration_id = p_id and t.is_other and coalesce(trim(d.other_text), '') = '') then
    v_errors := array_append(v_errors, 'กรุณาระบุรายละเอียดเอกสาร "อื่น ๆ"');
  end if;
  if (select require_files from public.tor_settings where id = 1)
     and not exists (select 1 from public.tor_files f where f.registration_id = p_id and f.kind = 'attachment') then
    v_errors := array_append(v_errors, 'กรุณาแนบเอกสารอย่างน้อย 1 ไฟล์');
  end if;
  if array_length(v_errors, 1) > 0 then
    raise exception '%', array_to_string(v_errors, ' · ') using errcode = '22023';
  end if;

  v_no := public.tor_next_reg_no();
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations
     set reg_no = v_no, status = 'in_progress', stage = 'queue',
         submitted_at = clock_timestamp(), queue_seq = nextval('public.tor_queue_seq'),
         company_id = p.company_id, company_name = p.co_name, company_tax_id = p.co_tax,
         applicant_name = p.full_name, applicant_email = p.email, applicant_phone = p.phone, applicant_position = p.position
   where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'submitted', 'draft', 'queue', null);
  v_dups := public.tor_check_duplicates(p_id);
  if v_dups > 0 then
    perform public.tor_log(p_id, 'dup_checked', 'queue', 'queue', format('พบรายการที่อาจซ้ำ %s รายการ', v_dups), false);
  end if;
  return jsonb_build_object('reg_no', v_no, 'status', 'in_progress', 'duplicates', v_dups);
end $$;

drop function if exists public.tor_lookup(text);
create or replace function public.tor_lookup(p_q text)
returns table (reg_no text, legacy_reg_id text, project_name text, project_no text, egp_no text, agency text, province text,
               status text, submitted_at timestamptz, match text, score numeric, company_name text, sales_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := trim(coalesce(p_q, ''));
  v_full boolean := public.has_perm('tor.admin') or public.has_perm('tor.approve');
begin
  if not (public.has_perm('tor.lookup') or v_full) then raise exception 'ไม่มีสิทธิ์ค้นหาโครงการ' using errcode = '42501'; end if;
  if length(v_q) < 3 then return; end if;
  return query
  select x.reg_no, x.legacy_reg_id, x.project_name, x.project_no, x.egp_no, x.agency, x.province, x.status,
         coalesce(x.legacy_created_at, x.submitted_at), x.m, x.sc, case when v_full then x.company_name end, x.sales_name
    from (
      select r.*,
             case when upper(r.reg_no) = upper(v_q) or upper(r.legacy_reg_id) = upper(v_q) then 'registration_id'
                  when public.tor_norm_no(r.project_no) = public.tor_norm_no(v_q) then 'project_no'
                  when public.tor_norm_no(r.egp_no) = public.tor_norm_no(v_q) then 'egp_no'
                  else 'name' end as m,
             greatest(case when r.project_name ilike '%' || v_q || '%' then 0.95 else 0 end, public.tor_similarity(v_q, r.project_name)) as sc
        from public.tor_registrations r
       where r.stage <> 'draft'
    ) x
   where x.m <> 'name' or x.sc >= 0.6
   order by (x.m <> 'name') desc, x.sc desc, x.submitted_at desc
   limit 50;
end $$;
revoke execute on function public.tor_lookup(text) from public, anon;
grant execute on function public.tor_lookup(text) to authenticated;

create or replace function public.tor_import_legacy(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j jsonb; v_id uuid; v_at timestamptz; v_status text; v_new int := 0; v_upd int := 0; v_co uuid; v_tax text; v_sales uuid;
begin
  if not (public.has_perm('tor.settings') or public.is_admin()) then raise exception 'ไม่มีสิทธิ์นำเข้า' using errcode = '42501'; end if;
  perform set_config('tor.rpc', 'on', true);
  for j in select * from jsonb_array_elements(p_rows) loop
    if coalesce(trim(j ->> 'legacy_reg_id'), '') = '' then continue; end if;
    -- a date-time without a zone is Bangkok time
    v_at := case when coalesce(j ->> 'created_at', '') = '' then now()
                 when (j ->> 'created_at') ~ '(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' then (j ->> 'created_at')::timestamptz
                 else ((j ->> 'created_at')::timestamp at time zone 'Asia/Bangkok') end;
    v_status := coalesce(nullif(lower(j ->> 'status'), ''), 'approved');
    if v_status not in ('approved', 'rejected', 'in_progress') then v_status := 'in_progress'; end if;
    v_tax := nullif(regexp_replace(coalesce(j ->> 'company_tax_id', ''), '[^0-9]', '', 'g'), '');
    select c.id into v_co from public.companies c where c.tax_id = v_tax;
    v_sales := null;
    if coalesce(trim(j ->> 'sales_name'), '') <> '' then
      select t.id into v_sales from public.team_members t
       where lower(regexp_replace(t.full_name, '\s+', '', 'g')) = lower(regexp_replace(j ->> 'sales_name', '\s+', '', 'g'))
       order by (t.department = 'sales') desc limit 1;
    end if;
    select id into v_id from public.tor_registrations where legacy_reg_id = trim(j ->> 'legacy_reg_id');
    if v_id is null then
      insert into public.tor_registrations (reg_no, status, stage, source, legacy_reg_id, legacy_created_at, submitted_at, queue_seq,
        company_id, company_name, company_tax_id, applicant_name, applicant_email, applicant_phone, sales_member_id,
        project_name, project_no, egp_no, tor_no, agency, province, district, subdistrict, project_size_kwp, total_kwp, details,
        decision_reason, decided_at, created_at)
      values (public.tor_next_reg_no(v_at), v_status, case v_status when 'in_progress' then 'queue' else v_status end, 'solar_ppm',
        trim(j ->> 'legacy_reg_id'), v_at, v_at, nextval('public.tor_queue_seq'),
        v_co, j ->> 'company_name', v_tax, j ->> 'applicant_name', j ->> 'applicant_email', j ->> 'applicant_phone',
        coalesce(v_sales, (select c.sales_member_id from public.companies c where c.id = v_co)),
        j ->> 'project_name', j ->> 'project_no', j ->> 'egp_no', j ->> 'tor_no', j ->> 'agency', j ->> 'province',
        j ->> 'district', j ->> 'subdistrict', nullif(j ->> 'project_size_kwp', '')::numeric, coalesce(nullif(j ->> 'total_kwp', '')::numeric, 0),
        j ->> 'details', j ->> 'decision_reason', case when v_status <> 'in_progress' then v_at end, v_at)
      returning id into v_id;
      insert into public.tor_events (registration_id, action, to_stage, note, public_note, actor_id, created_at)
      values (v_id, 'imported', case v_status when 'in_progress' then 'queue' else v_status end,
              'นำเข้าจาก SOLAR PPM เลขเดิม ' || trim(j ->> 'legacy_reg_id'), false, auth.uid(), now());
      v_new := v_new + 1;
    else
      update public.tor_registrations set
        legacy_created_at = v_at, company_id = coalesce(v_co, company_id), company_name = coalesce(j ->> 'company_name', company_name),
        company_tax_id = coalesce(v_tax, company_tax_id), sales_member_id = coalesce(v_sales, sales_member_id),
        project_name = coalesce(j ->> 'project_name', project_name), project_no = coalesce(j ->> 'project_no', project_no),
        egp_no = coalesce(j ->> 'egp_no', egp_no), tor_no = coalesce(j ->> 'tor_no', tor_no), agency = coalesce(j ->> 'agency', agency),
        province = coalesce(j ->> 'province', province), district = coalesce(j ->> 'district', district),
        subdistrict = coalesce(j ->> 'subdistrict', subdistrict)
       where id = v_id and source = 'solar_ppm';
      v_upd := v_upd + 1;
    end if;
  end loop;
  perform set_config('tor.rpc', '', true);
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

drop function if exists public.tor_emails_due(int);
create or replace function public.tor_emails_due(p_limit int default 100)
returns table (event_id bigint, audience text, to_email text, action text, reg_no text, project_name text, agency text,
               company_name text, applicant_name text, note text, registration_id uuid, created_at timestamptz, sales_name text)
language sql stable security definer set search_path = '' as $$
  with ev as (
    select e.*, r.reg_no, r.project_name, r.agency, r.company_name, r.applicant_name, r.applicant_email, r.sales_name
      from public.tor_events e join public.tor_registrations r on r.id = e.registration_id
     where e.action in ('submitted', 'approved', 'rejected') and r.source = 'portal'
       and e.created_at > now() - interval '7 days'
  ), rcpt as (
    select ev.id as event_id, 'customer'::text as audience, ev.applicant_email as to_email, ev.*
      from ev where ev.applicant_email is not null
    union all
    select ev.id, 'admin', a.addr, ev.*
      from ev cross join lateral unnest((select s.admin_emails from public.tor_settings s where s.id = 1)) a(addr)
     where ev.action = 'submitted'
  )
  select x.event_id, x.audience, x.to_email, x.action, x.reg_no, x.project_name, x.agency, x.company_name, x.applicant_name,
         x.note, x.registration_id, x.created_at, x.sales_name
    from rcpt x
    left join public.tor_email_log l on l.event_id = x.event_id and l.to_email = x.to_email
   where l.id is null or (l.status = 'failed' and l.attempts < 5 and l.updated_at < now() - (l.attempts * interval '10 minutes'))
   order by x.event_id
   limit p_limit
$$;
revoke execute on function public.tor_emails_due(int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.tor_emails_due(int) to service_role;
  end if;
end $$;

create or replace function public.tor_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tor_files f
     where f.path = p_name and public.tor_can_read(f.registration_id)
       and (f.kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))))
  or exists (
    select 1 from public.tor_doc_requests d
     where d.file_path = p_name and public.tor_can_read(d.registration_id))
$$;

-- 3) policies (same rules, faster)
drop policy if exists tor_settings_select on public.tor_settings;
create policy tor_settings_select on public.tor_settings for select to authenticated using (true);
drop policy if exists tor_settings_update on public.tor_settings;
create policy tor_settings_update on public.tor_settings for update to authenticated
  using ((select public.has_perm('tor.settings'))) with check ((select public.has_perm('tor.settings')));
drop policy if exists tor_doc_types_select on public.tor_doc_types;
create policy tor_doc_types_select on public.tor_doc_types for select to authenticated
  using (is_active or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.settings')));
drop policy if exists tor_doc_types_write on public.tor_doc_types;
create policy tor_doc_types_write on public.tor_doc_types for all to authenticated
  using ((select public.has_perm('tor.settings'))) with check ((select public.has_perm('tor.settings')));
drop policy if exists tor_reg_select on public.tor_registrations;
create policy tor_reg_select on public.tor_registrations for select to authenticated
  using (user_id = (select auth.uid()) or (select public.tor_is_admin()) or (select public.tor_is_approver()));
drop policy if exists tor_reg_insert on public.tor_registrations;
create policy tor_reg_insert on public.tor_registrations for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'draft' and (select public.my_company_id()) is not null);
drop policy if exists tor_reg_update on public.tor_registrations;
create policy tor_reg_update on public.tor_registrations for update to authenticated
  using ((user_id = (select auth.uid()) and status = 'draft') or ((select public.tor_is_admin()) and stage in ('queue', 'admin_review')))
  with check ((user_id = (select auth.uid()) and status = 'draft') or ((select public.tor_is_admin()) and stage in ('queue', 'admin_review')));
drop policy if exists tor_reg_delete on public.tor_registrations;
create policy tor_reg_delete on public.tor_registrations for delete to authenticated
  using ((user_id = (select auth.uid()) and status = 'draft') or ((select public.is_admin()) and stage = 'draft'));
drop policy if exists tor_items_select on public.tor_registration_items;
create policy tor_items_select on public.tor_registration_items for select to authenticated using (public.tor_can_read(registration_id));
drop policy if exists tor_items_write on public.tor_registration_items;
create policy tor_items_write on public.tor_registration_items for all to authenticated
  using (public.tor_can_edit(registration_id)) with check (public.tor_can_edit(registration_id));
drop policy if exists tor_docreq_select on public.tor_doc_requests;
create policy tor_docreq_select on public.tor_doc_requests for select to authenticated using (public.tor_can_read(registration_id));
drop policy if exists tor_docreq_write on public.tor_doc_requests;
create policy tor_docreq_write on public.tor_doc_requests for all to authenticated
  using (public.tor_can_edit(registration_id) or (select public.has_perm('tor.admin')))
  with check (public.tor_can_edit(registration_id) or (select public.has_perm('tor.admin')));
drop policy if exists tor_files_select on public.tor_files;
create policy tor_files_select on public.tor_files for select to authenticated
  using (public.tor_can_read(registration_id) and (kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))));
drop policy if exists tor_files_insert on public.tor_files;
create policy tor_files_insert on public.tor_files for insert to authenticated
  with check ((public.tor_can_edit(registration_id) and kind = 'attachment') or (select public.has_perm('tor.admin')));
drop policy if exists tor_files_delete on public.tor_files;
create policy tor_files_delete on public.tor_files for delete to authenticated
  using ((public.tor_can_edit(registration_id) and kind = 'attachment') or (select public.has_perm('tor.admin')));
drop policy if exists tor_dup_select on public.tor_duplicates;
create policy tor_dup_select on public.tor_duplicates for select to authenticated
  using ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')));
drop policy if exists tor_events_select on public.tor_events;
create policy tor_events_select on public.tor_events for select to authenticated
  using ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
         or (public_note and exists (select 1 from public.tor_registrations r where r.id = registration_id and r.user_id = (select auth.uid()))));
drop policy if exists tor_email_log_select on public.tor_email_log;
create policy tor_email_log_select on public.tor_email_log for select to authenticated using ((select public.has_perm('tor.admin')));
drop policy if exists tor_files_obj_select on storage.objects;
create policy tor_files_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'tor-files' and public.tor_file_readable(name));
drop policy if exists tor_files_obj_insert on storage.objects;
create policy tor_files_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or (select public.has_perm('tor.admin'))));
drop policy if exists tor_files_obj_delete on storage.objects;
create policy tor_files_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or (select public.has_perm('tor.admin'))));

-- 4) tell the API about the new columns right away
notify pgrst, 'reload schema';
