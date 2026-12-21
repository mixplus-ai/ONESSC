-- One App SSC · TOR Project Registration (owner request 2026-12-21)
-- Customers register government TOR / e-GP projects; every submission goes to one central FIFO queue
-- (never auto-assigned to a salesperson) → Admin review (data, documents, duplicates) → Approver decides.
--
-- Reuses what already exists: auth.users + profiles (login, roles), companies (tax ID), product_variants
-- (Product Master), staff_permissions/has_perm (RBAC), doc_counters (running numbers), audit_row (audit log),
-- the mailer edge-function pattern (claim-emails) and private storage buckets.
--
-- Roles → existing accounts:
--   Customer    = profiles.role 'user' with an approved company link
--   Sales       = Staff with permission tor.lookup   (Project Lookup only, limited columns, via tor_lookup())
--   Admin       = Staff with permission tor.admin    (queue, review, duplicates, documents, reports, logs)
--   Approver    = Staff with permission tor.approve  (approve / reject with reason)
--   Super Admin = profiles.role 'admin'              (everything, incl. TOR Settings; or Staff with tor.settings)
--
-- Customer status: draft → in_progress → approved | rejected
-- Internal stage:  draft → queue → admin_review → pending_approval → approved | rejected
--
-- Additive only: new tables / functions / policies / one private bucket. Nothing existing is changed.
-- Safe to re-run? No — run once. (Uses "if not exists" where cheap.)

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.permission_keys (key, label, description, sort, grp) values
  ('tor.lookup',   'TOR: ค้นหาโครงการ (Sales)', 'ค้นว่าโครงการเคยลงทะเบียนแล้วหรือไม่ เห็นเฉพาะเลขทะเบียน ชื่อโครงการ หน่วยงาน จังหวัด สถานะ', 70, 'tor'),
  ('tor.admin',    'TOR: คิว ตรวจสอบ ความซ้ำ เอกสาร รายงาน (Admin)', 'รับงานจากคิวกลาง ตรวจข้อมูล/เอกสาร/ความซ้ำ ส่งต่อผู้อนุมัติ ออกเอกสาร', 71, 'tor'),
  ('tor.approve',  'TOR: อนุมัติ / ไม่อนุมัติ (Approver)', 'พิจารณาคำขอที่ Admin ส่งมา ต้องระบุเหตุผลเมื่อไม่อนุมัติ', 72, 'tor'),
  ('tor.settings', 'TOR: ตั้งค่าโมดูล TOR', 'ประเภทเอกสาร แม่แบบ เลขเอกสาร อีเมลแจ้งเตือน นำเข้าข้อมูลเดิม', 73, 'tor')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Settings (single row) and document types
-- ---------------------------------------------------------------------------
create table public.tor_settings (
  id               int primary key default 1 check (id = 1),
  email_enabled    boolean not null default false,
  email_from       text,
  email_from_name  text default 'SSC TOR Registration',
  admin_emails     text[] not null default '{}',     -- central Admin inbox(es) alerted on every submission
  sim_threshold    numeric(4, 3) not null default 0.900 check (sim_threshold between 0.5 and 1),
  require_files    boolean not null default false,   -- at least one attachment before submit
  form_notice      text,                              -- shown at the top of the customer form
  updated_at       timestamptz not null default now(),
  updated_by       uuid references auth.users (id) on delete set null
);
insert into public.tor_settings (id) values (1) on conflict do nothing;

create table public.tor_doc_types (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-Z0-9_]{2,20}$'),
  name_th        text not null check (length(trim(name_th)) > 0),
  name_en        text,
  is_other       boolean not null default false,     -- "Other": customer must type what they need
  number_prefix  text check (number_prefix is null or number_prefix ~ '^[A-Z0-9]{1,8}$'),  -- issued no. PREFIX-YYYY-NNNN
  template_html  text,                               -- body with {{placeholders}}, printed with the company letterhead
  is_active      boolean not null default true,
  sort           int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

insert into public.tor_doc_types (code, name_th, name_en, number_prefix, sort, is_other, template_html) values
  ('MAF', 'หนังสือแต่งตั้งตัวแทนจำหน่าย (MAF)', 'Manufacturer Authorization Letter', 'MAF', 10, false,
   '<p>เรียน {{agency}}</p><p>บริษัทฯ ขอรับรองว่า <b>{{company_name}}</b> (เลขประจำตัวผู้เสียภาษี {{tax_id}}) เป็นตัวแทนจำหน่ายสินค้าตามรายการด้านล่าง สำหรับโครงการ <b>{{project_name}}</b> เลขโครงการ {{project_no}} เลข e-GP {{egp_no}} จังหวัด{{province}} ขนาดรวม {{total_kwp}} kWp</p>{{items_table}}<p>เลขทะเบียนโครงการ {{reg_no}}</p>'),
  ('WARRANTY', 'หนังสือรับรองการรับประกันสินค้า', 'Warranty Certificate', 'WR', 20, false,
   '<p>เรียน {{agency}}</p><p>บริษัทฯ ขอรับรองการรับประกันสินค้าตามรายการด้านล่าง สำหรับโครงการ <b>{{project_name}}</b> ({{reg_no}}) ที่ <b>{{company_name}}</b> เสนอ</p>{{items_table}}'),
  ('SUPPLY', 'หนังสือยืนยันการจัดหาสินค้า', 'Supply Confirmation Letter', 'SC', 30, false,
   '<p>เรียน {{agency}}</p><p>บริษัทฯ ยืนยันการจัดหาสินค้าตามรายการด้านล่างให้แก่ <b>{{company_name}}</b> สำหรับโครงการ <b>{{project_name}}</b> เลข TOR {{tor_no}}</p>{{items_table}}'),
  ('DATASHEET', 'Datasheet / Spec Sheet', 'Datasheet', null, 40, false, null),
  ('CERT', 'ใบรับรองมาตรฐาน (IEC / มอก.)', 'Standard Certificates (IEC / TIS)', null, 50, false, null),
  ('OTHER', 'อื่น ๆ (โปรดระบุ)', 'Other (please specify)', 'DOC', 99, true, null)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Registrations
-- ---------------------------------------------------------------------------
create sequence public.tor_queue_seq;

create table public.tor_registrations (
  id                 uuid primary key default gen_random_uuid(),
  reg_no             text unique check (reg_no is null or reg_no ~ '^TOR-[0-9]{4}-[0-9]{6}$'),
  status             text not null default 'draft' check (status in ('draft', 'in_progress', 'approved', 'rejected')),
  stage              text not null default 'draft' check (stage in ('draft', 'queue', 'admin_review', 'pending_approval', 'approved', 'rejected')),
  user_id            uuid references auth.users (id) on delete set null,
  company_id         uuid references public.companies (id) on delete set null,
  client_token       uuid unique,                  -- one draft per form instance (double-click safe)
  -- 1. applicant (snapshot from profiles / companies; refreshed on submit)
  applicant_name     text,
  applicant_email    text,
  applicant_phone    text,
  applicant_position text,
  company_name       text,
  company_tax_id     text,
  -- sales in charge (team_members, default = the company's main sales; customer may pick another)
  sales_member_id    uuid references public.team_members (id) on delete set null,
  sales_name         text,
  -- 2. project
  project_name       text check (length(project_name) <= 500),
  project_no         text check (length(project_no) <= 100),
  egp_no             text check (length(egp_no) <= 100),
  tor_no             text check (length(tor_no) <= 100),
  agency             text check (length(agency) <= 300),
  province           text,
  district           text,
  subdistrict        text,
  project_size_kwp   numeric(12, 3) check (project_size_kwp is null or project_size_kwp >= 0),
  details            text check (length(details) <= 5000),
  -- 3. products (sum of items, kept by trigger)
  total_kwp          numeric(14, 3) not null default 0,
  -- 4. documents
  doc_note           text check (length(doc_note) <= 2000),
  -- workflow
  submitted_at       timestamptz,
  queue_seq          bigint,
  dup_flag           boolean not null default false,   -- open duplicate warning
  reviewer_id        uuid references auth.users (id) on delete set null,
  review_started_at  timestamptz,
  review_note        text,
  forwarded_by       uuid references auth.users (id) on delete set null,
  forwarded_at       timestamptz,
  decided_by         uuid references auth.users (id) on delete set null,
  decided_at         timestamptz,
  decision_reason    text,
  -- SOLAR PPM import
  source             text not null default 'portal' check (source in ('portal', 'solar_ppm')),
  legacy_reg_id      text unique,
  legacy_created_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index tor_reg_user_idx on public.tor_registrations (user_id);
create index tor_reg_company_idx on public.tor_registrations (company_id);
create index tor_reg_sales_idx on public.tor_registrations (sales_member_id);
create index tor_reg_queue_idx on public.tor_registrations (stage, submitted_at, queue_seq);
create index tor_reg_project_no_idx on public.tor_registrations (upper(regexp_replace(project_no, '[^A-Za-z0-9]', '', 'g')));
create index tor_reg_status_idx on public.tor_registrations (status, submitted_at desc);

create table public.tor_registration_items (
  id               uuid primary key default gen_random_uuid(),
  registration_id  uuid not null references public.tor_registrations (id) on delete cascade,
  variant_id       uuid references public.product_variants (id) on delete set null,
  sku              text,
  product_name     text not null check (length(trim(product_name)) > 0),
  brand            text,
  category         text,
  qty              numeric(12, 2) not null check (qty > 0),
  watt_per_unit    numeric(12, 2) not null default 0 check (watt_per_unit >= 0),   -- Wp per panel; 0 = not counted
  kwp              numeric(14, 3) generated always as (round(qty * watt_per_unit / 1000, 3)) stored,
  sort             int not null default 0,
  created_at       timestamptz not null default now()
);
create index tor_items_reg_idx on public.tor_registration_items (registration_id);

create table public.tor_doc_requests (
  id               uuid primary key default gen_random_uuid(),
  registration_id  uuid not null references public.tor_registrations (id) on delete cascade,
  doc_type_id      uuid not null references public.tor_doc_types (id),
  other_text       text check (length(other_text) <= 500),
  status           text not null default 'requested' check (status in ('requested', 'issued', 'cancelled')),
  doc_no           text unique,
  issued_at        timestamptz,
  issued_by        uuid references auth.users (id) on delete set null,
  file_path        text,                            -- issued PDF in tor-files
  created_at       timestamptz not null default now(),
  unique (registration_id, doc_type_id)
);
create index tor_docreq_reg_idx on public.tor_doc_requests (registration_id);

create table public.tor_files (
  id               uuid primary key default gen_random_uuid(),
  registration_id  uuid not null references public.tor_registrations (id) on delete cascade,
  kind             text not null default 'attachment' check (kind in ('attachment', 'issued', 'internal')),
  path             text not null unique check (split_part(path, '/', 1) = registration_id::text),
  file_name        text not null,
  size             bigint,
  mime             text,
  uploaded_by      uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index tor_files_reg_idx on public.tor_files (registration_id);

create table public.tor_duplicates (
  id               uuid primary key default gen_random_uuid(),
  registration_id  uuid not null references public.tor_registrations (id) on delete cascade,
  match_id         uuid not null references public.tor_registrations (id) on delete cascade,
  kind             text not null check (kind in ('project_no', 'egp_no', 'name')),
  score            numeric(5, 4) not null,
  status           text not null default 'open' check (status in ('open', 'duplicate', 'not_duplicate')),
  note             text,
  reviewed_by      uuid references auth.users (id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (registration_id, match_id, kind),
  check (registration_id <> match_id)
);
create index tor_dup_status_idx on public.tor_duplicates (status, created_at);

-- human-readable history (customer portal timeline + Activity Logs); every row is also an e-mail trigger point
create table public.tor_events (
  id               bigint generated always as identity primary key,
  registration_id  uuid not null references public.tor_registrations (id) on delete cascade,
  action           text not null,          -- created submitted taken released forwarded sent_back approved rejected edited dup_checked dup_resolved doc_issued imported
  from_stage       text,
  to_stage         text,
  note             text,
  public_note      boolean not null default true,  -- shown to the customer
  changes          jsonb,
  actor_id         uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index tor_events_reg_idx on public.tor_events (registration_id, created_at);
create index tor_events_created_idx on public.tor_events (created_at desc);

create table public.tor_email_log (
  id          uuid primary key default gen_random_uuid(),
  event_id    bigint not null references public.tor_events (id) on delete cascade,
  to_email    text not null,
  audience    text not null check (audience in ('customer', 'admin')),
  status      text not null check (status in ('sent', 'failed')),
  attempts    int not null default 1,
  error       text,
  sent_at     timestamptz,
  updated_at  timestamptz not null default now(),
  unique (event_id, to_email)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.tor_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select public.has_perm('tor.admin') $$;
create or replace function public.tor_is_approver() returns boolean
language sql stable security definer set search_path = '' as $$ select public.has_perm('tor.approve') $$;

create or replace function public.tor_can_read(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('tor.admin') or public.has_perm('tor.approve')
      or exists (select 1 from public.tor_registrations r where r.id = p_id and r.user_id = auth.uid())
$$;

-- customer: own draft · Admin: while in queue / under review
create or replace function public.tor_can_edit(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tor_registrations r
     where r.id = p_id
       and ((r.user_id = auth.uid() and r.status = 'draft')
            or (public.has_perm('tor.admin') and r.stage in ('queue', 'admin_review'))))
$$;

-- normalised text for matching: lower case, letters/digits/Thai only
create or replace function public.tor_norm(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(p, '')), '[^a-z0-9ก-๙]', '', 'g')
$$;
create or replace function public.tor_norm_no(p text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')), '')
$$;

-- Dice similarity of character bigrams (works for Thai, unlike pg_trgm word trigrams); 0..1
create or replace function public.tor_similarity(a text, b text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  x text := public.tor_norm(a);
  y text := public.tor_norm(b);
  nx int; ny int; common int;
begin
  if x = '' or y = '' then return 0; end if;
  if x = y then return 1; end if;
  if length(x) < 2 or length(y) < 2 then return 0; end if;
  with bx as (select distinct substr(x, i, 2) g from generate_series(1, length(x) - 1) i),
       by_ as (select distinct substr(y, i, 2) g from generate_series(1, length(y) - 1) i)
  select (select count(*) from bx), (select count(*) from by_), (select count(*) from bx join by_ using (g))
    into nx, ny, common;
  return round(2.0 * common / (nx + ny), 4);
end $$;

create or replace function public.tor_next_reg_no(p_at timestamptz default now()) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_y int := extract(year from (p_at at time zone 'Asia/Bangkok'))::int;
  v_no int;
  v_code text;
begin
  loop
    insert into public.doc_counters (prefix, yy, last_no) values ('TOR', v_y, 1)
    on conflict (prefix, yy) do update set last_no = public.doc_counters.last_no + 1
    returning last_no into v_no;
    v_code := format('TOR-%s-%s', v_y, lpad(v_no::text, 6, '0'));
    exit when not exists (select 1 from public.tor_registrations r where r.reg_no = v_code);
  end loop;
  return v_code;
end $$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
-- workflow columns change only inside the tor_* functions below (they set tor.rpc = on)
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
create trigger tor_reg_guard before insert or update on public.tor_registrations
  for each row execute function public.tor_reg_guard();

-- Admin edits after submission are written to the history with the changed fields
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

-- items: fill product snapshot from Product Master and keep the total kWp
create or replace function public.tor_item_fill() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pv record;
begin
  if new.variant_id is not null then
    select v.sku, coalesce(p.name || ' · ' || v.name, v.name) as nm, b.name as brand, c.name as cat
      into pv
      from public.product_variants v join public.products p on p.id = v.product_id
      left join public.brands b on b.id = p.brand_id left join public.product_categories c on c.id = p.category_id
     where v.id = new.variant_id;
    if found then
      new.sku := pv.sku; new.product_name := pv.nm; new.brand := pv.brand; new.category := pv.cat;
    end if;
  end if;
  return new;
end $$;
create trigger tor_item_fill before insert or update of variant_id on public.tor_registration_items
  for each row execute function public.tor_item_fill();

create or replace function public.tor_item_total() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := coalesce(new.registration_id, old.registration_id);
begin
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations r
     set total_kwp = coalesce((select sum(i.kwp) from public.tor_registration_items i where i.registration_id = v_id), 0)
   where r.id = v_id;
  perform set_config('tor.rpc', '', true);
  return null;
end $$;
create trigger tor_item_total after insert or update or delete on public.tor_registration_items
  for each row execute function public.tor_item_total();

-- only Admin issues documents (number, status, file)
create or replace function public.tor_docreq_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_perm('tor.admin') then
    if tg_op = 'INSERT' then
      new.status := 'requested'; new.doc_no := null; new.issued_at := null; new.issued_by := null; new.file_path := null;
    elsif new.status is distinct from old.status or new.doc_no is distinct from old.doc_no or new.issued_at is distinct from old.issued_at
          or new.issued_by is distinct from old.issued_by or new.file_path is distinct from old.file_path then
      raise exception 'เฉพาะ Admin ออกเอกสารได้' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger tor_docreq_guard before insert or update on public.tor_doc_requests
  for each row execute function public.tor_docreq_guard();

create trigger tor_settings_touch before update on public.tor_settings for each row execute function public.touch_updated_at();
create trigger tor_doc_types_touch before update on public.tor_doc_types for each row execute function public.touch_updated_at();

-- audit log (Log การใช้งาน) for every TOR table that people change
create trigger audit_tor_registrations after insert or update or delete on public.tor_registrations for each row execute function public.audit_row();
create trigger audit_tor_items after insert or update or delete on public.tor_registration_items for each row execute function public.audit_row();
create trigger audit_tor_doc_requests after insert or update or delete on public.tor_doc_requests for each row execute function public.audit_row();
create trigger audit_tor_files after insert or delete on public.tor_files for each row execute function public.audit_row();
create trigger audit_tor_duplicates after update on public.tor_duplicates for each row execute function public.audit_row();
create trigger audit_tor_doc_types after insert or update or delete on public.tor_doc_types for each row execute function public.audit_row();
create trigger audit_tor_settings after update on public.tor_settings for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Duplicate check: exact project no. / e-GP no. + project-name similarity ≥ threshold.
-- Only raises warnings for Admin; never rejects anything by itself.
-- ---------------------------------------------------------------------------
create or replace function public.tor_check_duplicates(p_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_th numeric;
  v_n int;
begin
  select * into r from public.tor_registrations where id = p_id;
  if not found or r.stage = 'draft' then return 0; end if;
  if auth.uid() is not null and not public.tor_can_read(p_id) then return 0; end if;
  select sim_threshold into v_th from public.tor_settings where id = 1;
  v_th := coalesce(v_th, 0.9);

  -- keep reviewed results; refresh the open ones
  delete from public.tor_duplicates d where d.registration_id = p_id and d.status = 'open';

  insert into public.tor_duplicates (registration_id, match_id, kind, score)
  select p_id, o.id, 'project_no', 1
    from public.tor_registrations o
   where o.id <> p_id and o.stage <> 'draft' and public.tor_norm_no(r.project_no) is not null
     and upper(regexp_replace(o.project_no, '[^A-Za-z0-9]', '', 'g')) = public.tor_norm_no(r.project_no)
  on conflict (registration_id, match_id, kind) do nothing;

  insert into public.tor_duplicates (registration_id, match_id, kind, score)
  select p_id, o.id, 'egp_no', 1
    from public.tor_registrations o
   where o.id <> p_id and o.stage <> 'draft' and public.tor_norm_no(r.egp_no) is not null
     and public.tor_norm_no(o.egp_no) = public.tor_norm_no(r.egp_no)
  on conflict (registration_id, match_id, kind) do nothing;

  if length(public.tor_norm(r.project_name)) >= 4 then
    insert into public.tor_duplicates (registration_id, match_id, kind, score)
    select p_id, s.id, 'name', s.sc
      from (select o.id, public.tor_similarity(r.project_name, o.project_name) sc
              from public.tor_registrations o
             where o.id <> p_id and o.stage <> 'draft' and o.project_name is not null
               and length(public.tor_norm(o.project_name)) between length(public.tor_norm(r.project_name)) / 2
                                                            and length(public.tor_norm(r.project_name)) * 2) s
     where s.sc >= v_th
    on conflict (registration_id, match_id, kind) do nothing;
  end if;

  select count(*) into v_n from public.tor_duplicates d where d.registration_id = p_id and d.status = 'open';
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set dup_flag = v_n > 0 where id = p_id;
  perform set_config('tor.rpc', '', true);
  return v_n;
end $$;

-- the after-update trigger needs tor_check_duplicates, so it is created here
create trigger tor_reg_after_update after update on public.tor_registrations
  for each row execute function public.tor_reg_after_update();

-- ---------------------------------------------------------------------------
-- Workflow functions (server-side validation, row locks, history)
-- ---------------------------------------------------------------------------
create or replace function public.tor_log(p_id uuid, p_action text, p_from text, p_to text, p_note text, p_public boolean default true)
returns bigint language sql security definer set search_path = '' as $$
  insert into public.tor_events (registration_id, action, from_stage, to_stage, note, public_note, actor_id)
  values (p_id, p_action, p_from, p_to, nullif(trim(coalesce(p_note, '')), ''), p_public, auth.uid())
  returning id
$$;

-- Customer submits a draft → TOR-YYYY-XXXXXX, In Progress, central queue (FIFO). Idempotent.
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

-- Admin takes the oldest waiting registration (FIFO). SKIP LOCKED: two Admins never get the same one.
create or replace function public.tor_take_next()
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  select id into v_id from public.tor_registrations
   where stage = 'queue' order by submitted_at, queue_seq limit 1 for update skip locked;
  if v_id is null then return null; end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set stage = 'admin_review', reviewer_id = auth.uid(), review_started_at = now() where id = v_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(v_id, 'taken', 'queue', 'admin_review', null, false);
  return v_id;
end $$;

-- Admin takes one specific registration from the queue
create or replace function public.tor_take(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or r.stage <> 'queue' then raise exception 'รายการนี้ไม่ได้อยู่ในคิวแล้ว (อาจมีคนรับไปแล้ว)' using errcode = '55000'; end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set stage = 'admin_review', reviewer_id = auth.uid(), review_started_at = now() where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'taken', 'queue', 'admin_review', null, false);
end $$;

-- put back into the queue at its original FIFO position
create or replace function public.tor_release(p_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or r.stage <> 'admin_review' or not (public.is_admin() or (public.has_perm('tor.admin') and r.reviewer_id = auth.uid())) then
    raise exception 'ทำรายการนี้ไม่ได้' using errcode = '42501';
  end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set stage = 'queue', reviewer_id = null, review_started_at = null where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'released', 'admin_review', 'queue', p_note, false);
end $$;

-- Admin marks a duplicate warning
create or replace function public.tor_resolve_duplicate(p_dup uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare d record; v_n int;
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if p_status not in ('duplicate', 'not_duplicate', 'open') then raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023'; end if;
  update public.tor_duplicates set status = p_status, note = nullif(trim(coalesce(p_note, '')), ''),
         reviewed_by = case when p_status = 'open' then null else auth.uid() end,
         reviewed_at = case when p_status = 'open' then null else now() end
   where id = p_dup returning * into d;
  if not found then raise exception 'ไม่พบรายการ' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.tor_duplicates where registration_id = d.registration_id and status = 'open';
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set dup_flag = v_n > 0 where id = d.registration_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(d.registration_id, 'dup_resolved', null, null,
    format('%s: %s%s', d.kind, case p_status when 'duplicate' then 'ซ้ำจริง' when 'not_duplicate' then 'ไม่ซ้ำ' else 'เปิดใหม่' end,
           coalesce(' · ' || nullif(trim(coalesce(p_note, '')), ''), '')), false);
end $$;

-- Admin forwards to the Approver (open duplicate warnings must be checked first)
create or replace function public.tor_forward(p_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if r.stage <> 'admin_review' then raise exception 'ต้องรับเรื่องเข้าตรวจสอบก่อนส่งต่อ' using errcode = '55000'; end if;
  if r.reviewer_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'รายการนี้มีผู้ตรวจสอบคนอื่นรับไว้' using errcode = '42501';
  end if;
  if exists (select 1 from public.tor_duplicates where registration_id = p_id and status = 'open') then
    raise exception 'ยังมีรายการที่อาจซ้ำที่ยังไม่ได้ตรวจ กรุณาตรวจในแท็บ Duplicate Check ก่อน' using errcode = '55000';
  end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set stage = 'pending_approval', forwarded_by = auth.uid(), forwarded_at = now(),
         review_note = coalesce(nullif(trim(coalesce(p_note, '')), ''), review_note) where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'forwarded', 'admin_review', 'pending_approval', p_note, false);
end $$;

-- Approver sends it back to the Admin who reviewed it
create or replace function public.tor_send_back(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or not public.has_perm('tor.approve') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if r.stage <> 'pending_approval' then raise exception 'รายการนี้ไม่ได้รออนุมัติ' using errcode = '55000'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'กรุณาระบุสิ่งที่ต้องให้ Admin ตรวจเพิ่ม' using errcode = '22023'; end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set stage = 'admin_review', reviewer_id = coalesce(r.forwarded_by, r.reviewer_id) where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, 'sent_back', 'pending_approval', 'admin_review', p_note, false);
end $$;

-- Approver decides. Rejected needs a reason (shown to the customer).
create or replace function public.tor_decide(p_id uuid, p_decision text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or not public.has_perm('tor.approve') then raise exception 'ไม่มีสิทธิ์อนุมัติ' using errcode = '42501'; end if;
  if r.stage <> 'pending_approval' then raise exception 'รายการนี้ไม่ได้รออนุมัติ' using errcode = '55000'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'ผลการพิจารณาไม่ถูกต้อง' using errcode = '22023'; end if;
  if p_decision = 'rejected' and length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'กรุณาระบุเหตุผลที่ไม่อนุมัติ' using errcode = '22023';
  end if;
  perform set_config('tor.rpc', 'on', true);
  update public.tor_registrations set status = p_decision, stage = p_decision, decided_by = auth.uid(), decided_at = now(),
         decision_reason = nullif(trim(coalesce(p_reason, '')), '') where id = p_id;
  perform set_config('tor.rpc', '', true);
  perform public.tor_log(p_id, p_decision, 'pending_approval', p_decision, p_reason, true);
end $$;

-- Admin issues a requested document: running number per type, PREFIX-YYYY-NNNN
create or replace function public.tor_issue_doc(p_req uuid, p_file_path text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare d record; t record; v_y int; v_no int; v_code text;
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  select * into d from public.tor_doc_requests where id = p_req for update;
  if not found then raise exception 'ไม่พบคำขอเอกสาร' using errcode = 'P0002'; end if;
  select * into t from public.tor_doc_types where id = d.doc_type_id;
  if d.doc_no is null and t.number_prefix is not null then
    v_y := extract(year from (now() at time zone 'Asia/Bangkok'))::int;
    loop
      insert into public.doc_counters (prefix, yy, last_no) values ('TORDOC-' || t.number_prefix, v_y, 1)
      on conflict (prefix, yy) do update set last_no = public.doc_counters.last_no + 1 returning last_no into v_no;
      v_code := format('%s-%s-%s', t.number_prefix, v_y, lpad(v_no::text, 4, '0'));
      exit when not exists (select 1 from public.tor_doc_requests x where x.doc_no = v_code);
    end loop;
  else
    v_code := d.doc_no;
  end if;
  update public.tor_doc_requests set doc_no = v_code, status = 'issued', issued_at = coalesce(issued_at, now()), issued_by = auth.uid(),
         file_path = coalesce(p_file_path, file_path) where id = p_req;
  if d.status <> 'issued' then
    perform public.tor_log(d.registration_id, 'doc_issued', null, null, format('ออกเอกสาร %s%s', t.name_th, coalesce(' เลขที่ ' || v_code, '')), true);
  end if;
  return v_code;
end $$;

-- Sales: has this project been registered? Limited columns only (no applicant, company, products or files).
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

-- SOLAR PPM import: rows = [{legacy_reg_id, created_at, project_name, project_no, egp_no, tor_no, agency, province,
--   district, subdistrict, project_size_kwp, total_kwp, company_tax_id, company_name, applicant_name, applicant_email,
--   applicant_phone, sales_name (matched to team_members.full_name), status (approved|rejected|in_progress), decision_reason, details}]. Upserts by legacy_reg_id.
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

-- ---------------------------------------------------------------------------
-- E-mail queue for the tor-emails edge function (logged, retried up to 5 times)
-- ---------------------------------------------------------------------------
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

create or replace function public.record_tor_email(p_event_id bigint, p_to text, p_audience text, p_error text)
returns void language sql security definer set search_path = '' as $$
  insert into public.tor_email_log (event_id, to_email, audience, status, error, sent_at)
  values (p_event_id, p_to, p_audience, case when p_error is null then 'sent' else 'failed' end, p_error,
          case when p_error is null then now() end)
  on conflict (event_id, to_email) do update
     set status = excluded.status, error = excluded.error, attempts = public.tor_email_log.attempts + 1,
         sent_at = coalesce(excluded.sent_at, public.tor_email_log.sent_at), updated_at = now()
$$;

-- Admin "ส่งใหม่" for a failed e-mail: the next run picks it up again
create or replace function public.tor_email_retry(p_log uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_perm('tor.admin') then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  update public.tor_email_log set attempts = 0, updated_at = now() - interval '1 day' where id = p_log and status = 'failed';
end $$;

revoke execute on function public.tor_emails_due(int) from public, anon, authenticated;
revoke execute on function public.record_tor_email(bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.tor_check_duplicates(uuid) from public, anon;
revoke execute on function public.tor_log(uuid, text, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.tor_next_reg_no(timestamptz) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.tor_emails_due(int) to service_role;
    grant execute on function public.record_tor_email(bigint, text, text, text) to service_role;
  end if;
end $$;

-- names for history / reviewer columns (Admin & Approver only; profiles may be scoped for sales staff)
create or replace function public.tor_people(p_ids uuid[])
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(trim(p.full_name), ''), p.email)
    from public.profiles p
   where p.id = any(p_ids) and (public.has_perm('tor.admin') or public.has_perm('tor.approve'))
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.tor_settings enable row level security;
alter table public.tor_doc_types enable row level security;
alter table public.tor_registrations enable row level security;
alter table public.tor_registration_items enable row level security;
alter table public.tor_doc_requests enable row level security;
alter table public.tor_files enable row level security;
alter table public.tor_duplicates enable row level security;
alter table public.tor_events enable row level security;
alter table public.tor_email_log enable row level security;

-- settings: everyone signed in reads the form notice; TOR Settings edits
create policy tor_settings_select on public.tor_settings for select to authenticated using (true);
create policy tor_settings_update on public.tor_settings for update to authenticated
  using ((select public.has_perm('tor.settings'))) with check ((select public.has_perm('tor.settings')));

create policy tor_doc_types_select on public.tor_doc_types for select to authenticated
  using (is_active or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.settings')));
create policy tor_doc_types_write on public.tor_doc_types for all to authenticated
  using ((select public.has_perm('tor.settings'))) with check ((select public.has_perm('tor.settings')));

-- registrations: customer = own rows; Admin / Approver = all. Sales has no table access (tor_lookup only).
create policy tor_reg_select on public.tor_registrations for select to authenticated
  using (user_id = (select auth.uid()) or (select public.tor_is_admin()) or (select public.tor_is_approver()));
create policy tor_reg_insert on public.tor_registrations for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'draft' and (select public.my_company_id()) is not null);
create policy tor_reg_update on public.tor_registrations for update to authenticated
  using ((user_id = (select auth.uid()) and status = 'draft') or ((select public.tor_is_admin()) and stage in ('queue', 'admin_review')))
  with check ((user_id = (select auth.uid()) and status = 'draft') or ((select public.tor_is_admin()) and stage in ('queue', 'admin_review')));
create policy tor_reg_delete on public.tor_registrations for delete to authenticated
  using ((user_id = (select auth.uid()) and status = 'draft') or ((select public.is_admin()) and stage = 'draft'));

create policy tor_items_select on public.tor_registration_items for select to authenticated using (public.tor_can_read(registration_id));
create policy tor_items_write on public.tor_registration_items for all to authenticated
  using (public.tor_can_edit(registration_id)) with check (public.tor_can_edit(registration_id));

create policy tor_docreq_select on public.tor_doc_requests for select to authenticated using (public.tor_can_read(registration_id));
create policy tor_docreq_write on public.tor_doc_requests for all to authenticated
  using (public.tor_can_edit(registration_id) or (select public.has_perm('tor.admin')))
  with check (public.tor_can_edit(registration_id) or (select public.has_perm('tor.admin')));

-- customers never see Admin's internal files
create policy tor_files_select on public.tor_files for select to authenticated
  using (public.tor_can_read(registration_id) and (kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))));
create policy tor_files_insert on public.tor_files for insert to authenticated
  with check ((public.tor_can_edit(registration_id) and kind = 'attachment') or (select public.has_perm('tor.admin')));
create policy tor_files_delete on public.tor_files for delete to authenticated
  using ((public.tor_can_edit(registration_id) and kind = 'attachment') or (select public.has_perm('tor.admin')));

create policy tor_dup_select on public.tor_duplicates for select to authenticated
  using ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')));

-- history: customer sees the public steps of their own registration
create policy tor_events_select on public.tor_events for select to authenticated
  using ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
         or (public_note and exists (select 1 from public.tor_registrations r where r.id = registration_id and r.user_id = (select auth.uid()))));

create policy tor_email_log_select on public.tor_email_log for select to authenticated using ((select public.has_perm('tor.admin')));

-- Customer deletes their own request: a draft, or a submitted one an Admin has not taken from the queue yet.
-- Files are removed by the app first (storage policy below); history goes with the row, audit_logs keeps a copy.
create or replace function public.tor_can_withdraw(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tor_registrations r
                  where r.id = p_id and r.user_id = (select auth.uid())
                    and (r.status = 'draft' or (r.status = 'in_progress' and r.stage = 'queue')))
$$;
create or replace function public.tor_withdraw(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.tor_registrations where id = p_id for update;
  if not found or r.user_id is distinct from auth.uid() then
    raise exception 'ไม่พบคำขอนี้' using errcode = '42501';
  end if;
  if not (r.status = 'draft' or (r.status = 'in_progress' and r.stage = 'queue')) then
    raise exception 'เจ้าหน้าที่รับเรื่องแล้ว ลบคำขอนี้ไม่ได้ กรุณาติดต่อเจ้าหน้าที่' using errcode = '55000';
  end if;
  delete from public.tor_registrations where id = p_id;
end $$;
revoke execute on function public.tor_withdraw(uuid) from public, anon;
grant execute on function public.tor_withdraw(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Private storage: tor-files/<registration_id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('tor-files', 'tor-files', false) on conflict (id) do nothing;

create or replace function public.tor_file_reg(p_name text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return (string_to_array(p_name, '/'))[1]::uuid;
exception when others then return null;
end $$;

-- readable only when the file is registered in tor_files and the reader may see that kind of file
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

create policy tor_files_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'tor-files' and public.tor_file_readable(name));
create policy tor_files_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or (select public.has_perm('tor.admin'))));
create policy tor_files_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tor-files' and (public.tor_can_edit(public.tor_file_reg(name)) or public.tor_can_withdraw(public.tor_file_reg(name))
         or (select public.has_perm('tor.admin'))));

grant usage on sequence public.tor_queue_seq to authenticated;
