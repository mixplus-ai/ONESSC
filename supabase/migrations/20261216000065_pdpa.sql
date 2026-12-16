-- One App SSC · PDPA (พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562)
--   * consent_records: append-only evidence of every consent given / withdrawn (สมัคร, คุกกี้, การตลาด)
--   * profiles: marketing consent (optional, separate from the privacy notice) + policy version accepted
--   * account_requests → all data-subject rights (ม.30–36): access, portability, rectify, delete,
--     restrict, object, withdraw consent; 30-day due date; DPO/staff with perm 'pdpa' handle them
--   * pdpa_erase_user: Admin anonymises a closed account (records needed by law stay, names go)
--   * export_my_data: one call returns everything the system holds about the caller (ม.30, 31)
--   * data_breaches: breach register with the 72-hour PDPC deadline (ม.37(4))
--   * processing_activities: record of processing activities / ROPA (ม.39), seeded per module
--   * pdpa_purge_expired: deletes old contact messages + anonymous cookie logs past the retention days
--   * log_data_access: audit trail line when someone exports personal data

-- ---------------------------------------------------------------------------
-- Permission
-- ---------------------------------------------------------------------------
insert into public.permission_keys (key, label, description, sort, grp) values
  ('pdpa', 'PDPA: คำขอใช้สิทธิ์ ความยินยอม เหตุละเมิด ROPA',
   'ผู้ดูแลข้อมูลส่วนบุคคล (DPO) เห็นและจัดการคำขอของเจ้าของข้อมูล บันทึกความยินยอม ทะเบียนเหตุละเมิด และ ROPA', 90, 'privacy')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Profiles: marketing consent + accepted policy version
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists marketing_consent_at timestamptz,
  add column if not exists privacy_version text,
  add column if not exists erased_at timestamptz;

-- ---------------------------------------------------------------------------
-- Consent records (append-only)
-- ---------------------------------------------------------------------------
create table if not exists public.consent_records (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references public.profiles (id) on delete set null,
  anon_id         text check (char_length(anon_id) <= 64),
  purpose         text not null check (purpose in (
                    'privacy_notice', 'marketing', 'cookie_functional', 'cookie_analytics', 'cookie_marketing')),
  granted         boolean not null,
  policy_version  text check (char_length(policy_version) <= 40),
  source          text not null default 'web' check (source in ('register', 'profile', 'cookie_banner', 'request', 'admin', 'web')),
  user_agent      text check (char_length(user_agent) <= 500),
  created_at      timestamptz not null default now()
);
create index if not exists consent_records_user_idx on public.consent_records (user_id, created_at desc);
create index if not exists consent_records_created_idx on public.consent_records (created_at desc);
alter table public.consent_records enable row level security;
-- anyone may log their own choice (anonymous visitors log the cookie banner with a random browser id)
create policy consent_records_insert on public.consent_records for insert to anon, authenticated
  with check (
    (user_id is null or user_id = (select auth.uid()))
    and source in ('cookie_banner', 'profile', 'web')
  );
create policy consent_records_select on public.consent_records for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_perm('pdpa')));
grant insert on public.consent_records to anon, authenticated;
grant select on public.consent_records to authenticated;

-- New auth user → profile row + consent evidence from the sign-up form
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_notice boolean := coalesce((v_meta ->> 'pdpa_consent') = 'true', false);
  v_mkt boolean := coalesce((v_meta ->> 'marketing_consent') = 'true', false);
  v_ver text := left(nullif(v_meta ->> 'privacy_version', ''), 40);
begin
  insert into public.profiles (id, email, full_name, phone, pdpa_consent_at, privacy_version, marketing_consent, marketing_consent_at)
  values (
    new.id,
    lower(new.email),
    nullif(v_meta ->> 'full_name', ''),
    nullif(v_meta ->> 'phone', ''),
    case when v_notice then now() end,
    case when v_notice then v_ver end,
    v_mkt,
    case when v_mkt then now() end
  );
  if v_notice then
    insert into public.consent_records (user_id, purpose, granted, policy_version, source)
    values (new.id, 'privacy_notice', true, v_ver, 'register');
  end if;
  if v_meta ? 'marketing_consent' then
    insert into public.consent_records (user_id, purpose, granted, policy_version, source)
    values (new.id, 'marketing', v_mkt, v_ver, 'register');
  end if;
  return new;
end $$;

-- Column guard (phase 1) + PDPA: only the owner changes their marketing consent; the erase RPC may rewrite everything
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
  v_staff boolean := public.is_staff_or_admin();
begin
  -- service role / SQL editor (no auth.uid()) or the PDPA erase RPC may change anything
  if auth.uid() is null or current_setting('app.pdpa_erase', true) = 'on' then
    return new;
  end if;

  new.id := old.id;
  new.email := old.email;
  new.created_at := old.created_at;
  new.erased_at := old.erased_at;

  if not v_admin then
    new.role := old.role;
    new.is_active := old.is_active;
    new.department := old.department;
    new.legacy_cerssc_id := old.legacy_cerssc_id;
  end if;

  -- consent belongs to the person: nobody else switches it on or off
  if auth.uid() is distinct from old.id then
    new.marketing_consent := old.marketing_consent;
    new.marketing_consent_at := old.marketing_consent_at;
    new.privacy_version := old.privacy_version;
  elsif new.marketing_consent is distinct from old.marketing_consent then
    new.marketing_consent_at := now();
  end if;

  if not v_staff then
    new.company_id := old.company_id;
    new.company_reviewed_by := old.company_reviewed_by;
    new.company_reviewed_at := old.company_reviewed_at;
    if new.tax_id is distinct from old.tax_id
       or new.company_name is distinct from old.company_name then
      -- changed company details → back to review
      new.company_id := null;
      new.company_status := case when new.tax_id is null then 'none' else 'pending' end;
      new.company_reviewed_by := null;
      new.company_reviewed_at := null;
    else
      new.company_status := old.company_status;
    end if;
    -- consent can be given but not withdrawn silently
    if old.pdpa_consent_at is not null then
      new.pdpa_consent_at := old.pdpa_consent_at;
    end if;
  end if;

  return new;
end $$;

-- Every marketing-consent change on a profile leaves a consent record
create or replace function public.profiles_log_consent()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.marketing_consent is distinct from old.marketing_consent and new.erased_at is null then
    insert into public.consent_records (user_id, purpose, granted, policy_version, source)
    values (new.id, 'marketing', new.marketing_consent, new.privacy_version,
            case when auth.uid() = new.id then 'profile' else 'admin' end);
  end if;
  if new.pdpa_consent_at is not null and old.pdpa_consent_at is null then
    insert into public.consent_records (user_id, purpose, granted, policy_version, source)
    values (new.id, 'privacy_notice', true, new.privacy_version, case when auth.uid() = new.id then 'profile' else 'admin' end);
  end if;
  return new;
end $$;
drop trigger if exists profiles_log_consent on public.profiles;
create trigger profiles_log_consent after update on public.profiles
  for each row execute function public.profiles_log_consent();
revoke execute on function public.profiles_log_consent() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Data-subject requests (ม.30–36) on the existing account_requests table
-- ---------------------------------------------------------------------------
alter table public.account_requests drop constraint if exists account_requests_kind_check;
alter table public.account_requests add constraint account_requests_kind_check
  check (kind in ('delete', 'access', 'portability', 'rectify', 'restrict', 'object', 'withdraw'));
alter table public.account_requests drop constraint if exists account_requests_status_check;
alter table public.account_requests add constraint account_requests_status_check
  check (status in ('pending', 'in_progress', 'done', 'rejected'));
alter table public.account_requests
  add column if not exists details text check (char_length(details) <= 2000),
  add column if not exists due_at timestamptz;
update public.account_requests set due_at = created_at + interval '30 days' where due_at is null;
alter table public.account_requests alter column due_at set default now() + interval '30 days';
-- one open request per kind (pending or in progress)
drop index if exists public.account_requests_one_pending;
create unique index if not exists account_requests_one_open on public.account_requests (user_id, kind) where status in ('pending', 'in_progress');
create index if not exists account_requests_status_idx on public.account_requests (status, due_at);

drop policy if exists account_requests_select on public.account_requests;
create policy account_requests_select on public.account_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_perm('pdpa')));
drop policy if exists account_requests_insert on public.account_requests;
create policy account_requests_insert on public.account_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and handled_by is null and handled_at is null and admin_note is null);
drop policy if exists account_requests_update on public.account_requests;
create policy account_requests_update on public.account_requests for update to authenticated
  using ((select public.has_perm('pdpa'))) with check ((select public.has_perm('pdpa')));

-- the old Admin "close account" button keeps working for delete requests
create or replace function public.close_account_request(p_request uuid, p_done boolean, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.pdpa_resolve_request(p_request, case when p_done then 'done' else 'rejected' end, p_note, false);
end $$;

-- ---------------------------------------------------------------------------
-- Erase (anonymise) a person. Records that the law makes us keep (tax documents, warranty and
-- claim history, training certificates) stay, but the person's name and contact details are removed.
-- ---------------------------------------------------------------------------
create or replace function public.pdpa_erase_user(p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_email text;
  v_tag text := 'erased-' || left(replace(p_user::text, '-', ''), 12) || '@erased.invalid';
begin
  if not public.is_admin() then
    raise exception 'เฉพาะ Admin ลบข้อมูลส่วนบุคคลได้' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'ลบข้อมูลบัญชีของตัวเองไม่ได้';
  end if;
  select email into v_email from public.profiles where id = p_user;
  if not found then
    raise exception 'ไม่พบผู้ใช้';
  end if;

  perform set_config('app.pdpa_erase', 'on', true);
  update public.profiles set
    email = v_tag, full_name = 'ผู้ใช้ที่ลบข้อมูลแล้ว', phone = null, line_id = null, position = null,
    name_en = null, avatar_url = null, billing = null, tax_id = null, company_name = null,
    marketing_consent = false, is_active = false, erased_at = now()
  where id = p_user;
  perform set_config('app.pdpa_erase', 'off', true);

  update public.contact_messages set name = 'ลบตามคำขอ', company = null, phone = null, email = null,
         message = '[ลบข้อมูลตามคำขอของเจ้าของข้อมูล]'
   where user_id = p_user or (v_email is not null and lower(email) = lower(v_email));
  update public.consent_records set user_agent = null where user_id = p_user;
  delete from public.staff_permissions where user_id = p_user;

  -- turn the login off for good (Supabase may block auth-schema writes; the profile is already closed)
  begin
    update auth.users set email = v_tag, raw_user_meta_data = '{}'::jsonb, banned_until = 'infinity' where id = p_user;
  exception when others then
    null;
  end;

  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, new_data)
  values (auth.uid(), (select u.email from auth.users u where u.id = auth.uid()), 'pdpa_erase', 'profiles', p_user::text,
          jsonb_build_object('erased_at', now()));
end $$;
revoke execute on function public.pdpa_erase_user(uuid) from public, anon;
grant execute on function public.pdpa_erase_user(uuid) to authenticated;

-- Handle a request: status + note; a finished delete request closes the login (and erases when asked);
-- a finished withdraw request switches marketing consent off.
create or replace function public.pdpa_resolve_request(p_request uuid, p_status text, p_note text default null, p_erase boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
declare v record;
begin
  if not public.has_perm('pdpa') then
    raise exception 'ไม่มีสิทธิ์จัดการคำขอ PDPA' using errcode = '42501';
  end if;
  if p_status not in ('in_progress', 'done', 'rejected') then
    raise exception 'สถานะไม่ถูกต้อง';
  end if;
  select * into v from public.account_requests where id = p_request and status in ('pending', 'in_progress') for update;
  if not found then
    raise exception 'ไม่พบคำขอที่รอดำเนินการ';
  end if;
  if p_status = 'rejected' and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'กรุณาระบุเหตุผลที่ปฏิเสธ (แจ้งเจ้าของข้อมูลตามกฎหมาย)';
  end if;
  if p_status = 'done' and v.kind = 'delete' then
    perform set_config('app.pdpa_erase', 'on', true);
    update public.profiles set is_active = false where id = v.user_id;
    perform set_config('app.pdpa_erase', 'off', true);
    if p_erase then
      perform public.pdpa_erase_user(v.user_id);
    end if;
  elsif p_status = 'done' and v.kind = 'withdraw' then
    perform set_config('app.pdpa_erase', 'on', true);
    update public.profiles set marketing_consent = false, marketing_consent_at = now() where id = v.user_id and marketing_consent;
    perform set_config('app.pdpa_erase', 'off', true);
  end if;
  update public.account_requests
     set status = p_status,
         admin_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), admin_note),
         handled_by = auth.uid(),
         handled_at = case when p_status in ('done', 'rejected') then now() else handled_at end
   where id = p_request;
end $$;
revoke execute on function public.pdpa_resolve_request(uuid, text, text, boolean) from public, anon;
grant execute on function public.pdpa_resolve_request(uuid, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Right of access / portability: everything about the caller in one JSON
-- ---------------------------------------------------------------------------
create or replace function public.pdpa_user_data(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_email text;
begin
  select email into v_email from public.profiles where id = p_uid;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_uid),
    'company', (select to_jsonb(c) from public.companies c join public.profiles p on p.company_id = c.id where p.id = p_uid),
    'consents', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.consent_records r where r.user_id = p_uid), '[]'),
    'privacy_requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.account_requests r where r.user_id = p_uid), '[]'),
    'contact_messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.contact_messages m
                                   where m.user_id = p_uid or lower(m.email) = lower(v_email)), '[]'),
    'quote_requests', coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('items',
                                   (select coalesce(jsonb_agg(to_jsonb(i)), '[]') from public.quote_request_items i where i.quote_id = q.id)) order by q.created_at)
                                 from public.quote_requests q where q.user_id = p_uid), '[]'),
    'reservations', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.reservations r where r.user_id = p_uid), '[]'),
    'training_registrations', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.training_registrations t where t.user_id = p_uid), '[]'),
    'training_strikes', coalesce((select jsonb_agg(to_jsonb(t)) from public.training_strikes t where t.user_id = p_uid), '[]'),
    'points', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at) from public.point_ledger l where l.user_id = p_uid), '[]'),
    'redemptions', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from public.redemptions r where r.user_id = p_uid), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.claims c where c.user_id = p_uid), '[]'),
    'claim_sn_changes', coalesce((select jsonb_agg(to_jsonb(s)) from public.claim_sn_changes s where s.user_id = p_uid), '[]')
  );
end $$;
revoke execute on function public.pdpa_user_data(uuid) from public, anon, authenticated;

-- the signed-in person downloads their own data
create or replace function public.export_my_data()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id)
  values (v_uid, (select email from public.profiles where id = v_uid), 'pdpa_export_self', 'profiles', v_uid::text);
  return public.pdpa_user_data(v_uid);
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- the DPO exports one person's data to answer an access / portability request
create or replace function public.pdpa_export_user(p_user uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_perm('pdpa') then
    raise exception 'ไม่มีสิทธิ์' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id)
  values (auth.uid(), (select u.email from auth.users u where u.id = auth.uid()), 'pdpa_export_user', 'profiles', p_user::text);
  return public.pdpa_user_data(p_user);
end $$;
revoke execute on function public.pdpa_export_user(uuid) from public, anon;
grant execute on function public.pdpa_export_user(uuid) to authenticated;

-- the DPO needs to see who sent a request / consent (extra permissive policy, ORed with the existing ones)
drop policy if exists profiles_select_pdpa on public.profiles;
create policy profiles_select_pdpa on public.profiles for select to authenticated
  using ((select public.has_perm('pdpa')));

-- Audit line when staff export / download personal data (reports, customer lists)
create or replace function public.log_data_access(p_action text, p_target text, p_detail jsonb default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, new_data)
  values (auth.uid(), (select u.email from auth.users u where u.id = auth.uid()),
          left(coalesce(p_action, 'export'), 40), left(coalesce(p_target, '-'), 80), null, p_detail);
end $$;
revoke execute on function public.log_data_access(text, text, jsonb) from public, anon;
grant execute on function public.log_data_access(text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Breach register (ม.37(4): notify PDPC within 72 hours unless no risk; tell people when high risk)
-- ---------------------------------------------------------------------------
create table if not exists public.data_breaches (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null check (char_length(title) between 1 and 200),
  detected_at         timestamptz not null default now(),
  description         text check (char_length(description) <= 5000),
  data_types          text check (char_length(data_types) <= 1000),
  affected_count      int check (affected_count >= 0),
  risk                text not null default 'unknown' check (risk in ('unknown', 'none', 'risk', 'high')),
  actions             text check (char_length(actions) <= 5000),
  pdpc_notified_at    timestamptz,
  subjects_notified_at timestamptz,
  status              text not null default 'open' check (status in ('open', 'closed')),
  created_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger data_breaches_touch before update on public.data_breaches
  for each row execute function public.touch_updated_at();
create trigger audit_data_breaches after insert or update or delete on public.data_breaches
  for each row execute function public.audit_row();
alter table public.data_breaches enable row level security;
create policy data_breaches_all on public.data_breaches for all to authenticated
  using ((select public.has_perm('pdpa'))) with check ((select public.has_perm('pdpa')));
grant select, insert, update, delete on public.data_breaches to authenticated;

-- ---------------------------------------------------------------------------
-- ROPA — record of processing activities (ม.39)
-- ---------------------------------------------------------------------------
create table if not exists public.processing_activities (
  id               uuid primary key default gen_random_uuid(),
  activity         text not null check (char_length(activity) between 1 and 200),
  purpose          text,
  data_subjects    text,
  data_categories  text,
  sensitive_data   text,
  lawful_basis     text,
  source           text,
  recipients       text,
  cross_border     text,
  retention        text,
  security         text,
  sort             int not null default 0,
  updated_at       timestamptz not null default now()
);
create trigger processing_activities_touch before update on public.processing_activities
  for each row execute function public.touch_updated_at();
create trigger audit_processing_activities after insert or update or delete on public.processing_activities
  for each row execute function public.audit_row();
alter table public.processing_activities enable row level security;
create policy processing_activities_all on public.processing_activities for all to authenticated
  using ((select public.has_perm('pdpa'))) with check ((select public.has_perm('pdpa')));
grant select, insert, update, delete on public.processing_activities to authenticated;

insert into public.processing_activities (sort, activity, purpose, data_subjects, data_categories, sensitive_data, lawful_basis, source, recipients, cross_border, retention, security)
select * from (values
  (10, 'สมัครสมาชิกและบัญชีผู้ใช้', 'สร้างบัญชี ยืนยันตัวตน เข้าสู่ระบบ ผูกบัญชีกับบริษัท', 'ลูกค้า ช่างติดตั้ง พนักงาน',
   'ชื่อ-นามสกุล อีเมล เบอร์โทร LINE ID ตำแหน่ง รูปโปรไฟล์ เลขผู้เสียภาษีบริษัท ข้อมูลออกใบเสร็จ', 'ไม่มี',
   'สัญญา (ม.24(3))', 'เจ้าของข้อมูลกรอกเอง', 'พนักงานที่ได้รับสิทธิ์ · ผู้ให้บริการระบบ (Supabase, Netlify)', 'มี: เซิร์ฟเวอร์ผู้ให้บริการคลาวด์ต่างประเทศ (ม.28–29) ภายใต้ข้อตกลงการประมวลผลข้อมูล',
   'ตลอดอายุบัญชี + 1 ปีหลังปิดบัญชี (เว้นข้อมูลที่ต้องเก็บตามกฎหมาย)', 'RLS ทุกตาราง · รหัสผ่านเข้ารหัส · HTTPS · สิทธิ์ตามบทบาท · Log การใช้งาน'),
  (20, 'ใบเสนอราคา การจอง และเอกสารขาย', 'ออกใบเสนอราคา จองสินค้า ออกใบกำกับภาษี/ใบเสร็จ จัดส่ง', 'ลูกค้า ผู้ติดต่อของบริษัทลูกค้า',
   'ชื่อผู้ติดต่อ เบอร์โทร ที่อยู่จัดส่ง ข้อมูลออกใบกำกับภาษี', 'ไม่มี',
   'สัญญา (ม.24(3)) · หน้าที่ตามกฎหมายบัญชี/ภาษี (ม.24(6))', 'เจ้าของข้อมูล · พนักงานขาย', 'ฝ่ายขาย ฝ่ายคลัง ฝ่ายบัญชี · ผู้ขนส่ง', 'มี: ผู้ให้บริการคลาวด์',
   'อย่างน้อย 5 ปีนับจากวันสิ้นรอบบัญชี (พ.ร.บ.การบัญชี / ประมวลรัษฎากร)', 'RLS ตามบริษัท/เซลล์ผู้ดูแล · Log'),
  (30, 'งานบริการและเคลมสินค้า', 'รับแจ้งเคลม ตรวจประกัน ส่งซ่อม/เปลี่ยน ส่งคืนสินค้า', 'ลูกค้า ช่างติดตั้ง เจ้าของสถานที่ติดตั้ง',
   'ชื่อ เบอร์โทร อีเมล ที่อยู่/สถานที่ติดตั้ง Serial Number รูปถ่ายสินค้า', 'ไม่มี (ห้ามแนบรูปบัตรประชาชน)',
   'สัญญาและการรับประกัน (ม.24(3)) · ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(5))', 'เจ้าของข้อมูล · พนักงานบริการ', 'ฝ่ายบริการ · ผู้ผลิต/แบรนด์เพื่อ RMA', 'มี: แบรนด์ผู้ผลิตต่างประเทศ (เฉพาะ SN/อาการเสีย) และผู้ให้บริการคลาวด์',
   'ตลอดระยะประกันสินค้า + 1 ปี', 'RLS เห็นเฉพาะเคลมของตัวเอง/บริษัท · Log'),
  (40, 'อบรม กิจกรรม ใบประกาศ และแต้มสะสม', 'จองรอบอบรม เช็กอิน ออกใบประกาศ บริหารแต้มและของรางวัล', 'ผู้เข้าอบรม',
   'ชื่อไทย/อังกฤษ อีเมล เบอร์โทร บริษัท ประวัติการอบรม แต้ม', 'ไม่มี',
   'สัญญา (ม.24(3))', 'เจ้าของข้อมูล', 'ฝ่ายอบรม · ผู้ตรวจสอบใบประกาศ (เลขใบประกาศเท่านั้น)', 'มี: ผู้ให้บริการคลาวด์',
   'ประวัติการอบรมและใบประกาศ 5 ปี · แต้มหมดอายุ 31 ธ.ค. ของทุกปี', 'RLS · Log'),
  (50, 'แบบฟอร์มติดต่อและคำถามจากหน้าเว็บ', 'ตอบคำถาม ติดต่อกลับ', 'ผู้เยี่ยมชมเว็บไซต์',
   'ชื่อ บริษัท เบอร์โทร อีเมล ข้อความ', 'ไม่มี',
   'ประโยชน์โดยชอบด้วยกฎหมาย / ขั้นตอนก่อนทำสัญญา (ม.24(3),(5))', 'เจ้าของข้อมูล', 'พนักงานที่ได้รับสิทธิ์ข้อความติดต่อ', 'มี: ผู้ให้บริการคลาวด์',
   '2 ปีหลังปิดเรื่อง (ลบอัตโนมัติด้วยปุ่มล้างข้อมูลหมดอายุ)', 'RLS · Log'),
  (60, 'การตลาดและข่าวสาร', 'ส่งข่าวสาร โปรโมชัน กิจกรรม', 'ลูกค้าที่ให้ความยินยอม',
   'ชื่อ อีเมล เบอร์โทร LINE', 'ไม่มี',
   'ความยินยอม (ม.19) — ถอนได้ทุกเมื่อ', 'เจ้าของข้อมูล', 'ฝ่ายการตลาด', 'ไม่มี',
   'จนกว่าจะถอนความยินยอม', 'บันทึกความยินยอมทุกครั้ง (consent_records)'),
  (70, 'คุกกี้และเทคโนโลยีที่คล้ายกัน', 'ให้เว็บทำงาน จดจำการเข้าสู่ระบบ ตะกร้า และ (เมื่อยินยอม) แสดงแผนที่/วิดีโอจากผู้ให้บริการภายนอก', 'ผู้เยี่ยมชมเว็บไซต์',
   'รหัสเซสชัน ตัวระบุเบราว์เซอร์แบบสุ่ม ตัวเลือกคุกกี้', 'ไม่มี',
   'จำเป็นต่อการให้บริการ · ความยินยอมสำหรับคุกกี้ที่ไม่จำเป็น', 'อุปกรณ์ของผู้ใช้', 'Google (Maps), YouTube เมื่อผู้ใช้ยินยอม', 'มี: Google/YouTube',
   'ตัวเลือกคุกกี้ 12 เดือน · บันทึกความยินยอมแบบไม่ระบุตัวตน 3 ปี', 'ไม่มีคุกกี้โฆษณา/ติดตามข้ามเว็บ'),
  (80, 'บุคลากรและสิทธิ์ผู้ใช้ภายใน', 'กำหนดสิทธิ์พนักงาน ตรวจสอบการใช้งาน', 'พนักงาน',
   'ชื่อ อีเมล ฝ่าย สิทธิ์การใช้งาน ประวัติการใช้งาน (Log)', 'ไม่มี',
   'สัญญาจ้าง · ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(3),(5))', 'ฝ่ายบุคคล/Admin', 'Admin', 'มี: ผู้ให้บริการคลาวด์',
   'ระหว่างจ้างงาน + 2 ปี · Log การใช้งาน 2 ปี', 'Admin เท่านั้น')
) as v(sort, activity, purpose, data_subjects, data_categories, sensitive_data, lawful_basis, source, recipients, cross_border, retention, security)
where not exists (select 1 from public.processing_activities);

-- ---------------------------------------------------------------------------
-- Retention clean-up (run by the DPO from the PDPA page; days come from site_settings.privacy)
-- ---------------------------------------------------------------------------
create or replace function public.pdpa_purge_expired()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s jsonb := coalesce((select value from public.site_settings where key = 'privacy'), '{}'::jsonb);
  v_msg_days int := greatest(coalesce(nullif(s ->> 'retention_contact_days', '')::int, 730), 30);
  v_cookie_days int := greatest(coalesce(nullif(s ->> 'retention_cookie_log_days', '')::int, 1095), 30);
  n_msg int; n_cookie int;
begin
  if not public.has_perm('pdpa') then
    raise exception 'ไม่มีสิทธิ์' using errcode = '42501';
  end if;
  delete from public.contact_messages where status = 'closed' and updated_at < now() - make_interval(days => v_msg_days);
  get diagnostics n_msg = row_count;
  delete from public.consent_records where user_id is null and created_at < now() - make_interval(days => v_cookie_days);
  get diagnostics n_cookie = row_count;
  insert into public.audit_logs (actor_id, action, table_name, new_data)
  values (auth.uid(), 'pdpa_purge', 'retention', jsonb_build_object('contact_messages', n_msg, 'cookie_logs', n_cookie));
  return jsonb_build_object('contact_messages', n_msg, 'cookie_logs', n_cookie);
end $$;
revoke execute on function public.pdpa_purge_expired() from public, anon;
grant execute on function public.pdpa_purge_expired() to authenticated;

-- The DPO (perm pdpa) edits the privacy settings row (controller / DPO contact / policy version / retention)
create policy site_settings_privacy_write on public.site_settings for all to authenticated
  using (key = 'privacy' and (select public.has_perm('pdpa')))
  with check (key = 'privacy' and (select public.has_perm('pdpa')));

-- consent_records deletes are only done by the purge function (security definer); nobody deletes or edits evidence directly
revoke update, delete on public.consent_records from anon, authenticated;
