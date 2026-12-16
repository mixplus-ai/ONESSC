-- One App SSC · SEO & AI Visibility Center, round 1 (owner's request 2026-12-16).
-- New tables and settings only. Products, brands, categories, courses, promotions, packages, portfolio and
-- builder pages stay where they are (single source of truth); these tables only hold SEO extras keyed by URL.
--
--   seo_pages        per-URL SEO overrides (title, description, keywords, canonical, index, OG, hreflang,
--                    sitemap, review dates, author/reviewer). Path = the public URL, e.g. /products/se10k
--   seo_redirects    301/302/410 rules served by the Netlify edge; slug changes add a *suggested* 301 (inactive)
--   seo_experts      expert / author profiles (Person schema), optionally linked to a team member
--   seo_references   reference library (datasheets, certificates, standards, articles) with verified date
--   seo_qa           central question & answer bank (AEO) with Draft → Review → Approved → Published
--   site_settings    keys seo_config (crawler rules, robots, llms.txt, IndexNow) and seo_entity (company entity)
--
-- Everything public-facing is read with the anon key, so RLS below decides what crawlers can ever see:
-- only published rows. Nothing here references customers, members, dealer prices, claims or internal docs.

-- ---------------------------------------------------------------------------
-- Permissions (group web). Holders of site_content get 'seo' so nobody loses access.
-- ---------------------------------------------------------------------------
insert into public.permission_keys (key, label, description, sort, grp) values
  ('seo', 'SEO & AI Visibility: แก้ SEO ข้อมูลบริษัท Redirect และ Q&A',
   'แก้ SEO รายหน้า ข้อมูลบริษัท (Entity) Redirect การตั้งค่า Crawler ผู้เชี่ยวชาญ แหล่งอ้างอิง และร่าง Q&A', 54, 'web'),
  ('seo.publish', 'SEO & AI Visibility: อนุมัติและเผยแพร่ Q&A / เนื้อหาที่ AI ช่วยเขียน',
   'ตรวจทานแล้วกดอนุมัติ / เผยแพร่ ข้อมูลทางเทคนิคและการรับประกันต้องผ่านคนตรวจก่อนเสมอ', 55, 'web')
on conflict (key) do nothing;

insert into public.staff_permissions (user_id, perm)
select sp.user_id, 'seo' from public.staff_permissions sp where sp.perm = 'site_content'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Experts (authors / reviewers)
-- ---------------------------------------------------------------------------
create table if not exists public.seo_experts (
  id              uuid primary key default gen_random_uuid(),
  team_member_id  uuid references public.team_members (id) on delete set null,
  full_name       text not null check (length(btrim(full_name)) between 1 and 160),
  full_name_en    text check (char_length(full_name_en) <= 160),
  job_title       text check (char_length(job_title) <= 160),
  bio             text check (char_length(bio) <= 3000),
  expertise       text[] not null default '{}',
  credentials     text check (char_length(credentials) <= 1000),
  photo_url       text,
  same_as         text[] not null default '{}',   -- public profile links (LinkedIn etc.)
  is_published    boolean not null default false,
  sort            int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reference library
-- ---------------------------------------------------------------------------
create table if not exists public.seo_references (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(btrim(title)) between 1 and 300),
  url           text not null check (url ~ '^https?://' and char_length(url) <= 1000),
  publisher     text check (char_length(publisher) <= 200),
  kind          text not null default 'other'
                check (kind in ('datasheet', 'manual', 'certificate', 'standard', 'warranty', 'article', 'other')),
  product_id    uuid references public.products (id) on delete cascade,
  brand_id      uuid references public.brands (id) on delete cascade,
  published_on  date,
  verified_at   date,
  is_public     boolean not null default true,
  note          text check (char_length(note) <= 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists seo_references_product_idx on public.seo_references (product_id);
create index if not exists seo_references_brand_idx on public.seo_references (brand_id);

-- ---------------------------------------------------------------------------
-- Per-URL SEO
-- ---------------------------------------------------------------------------
create table if not exists public.seo_pages (
  path               text primary key check (path ~ '^/[^\s?#]*$' and char_length(path) <= 300),
  title              text check (char_length(title) <= 200),
  description        text check (char_length(description) <= 500),
  title_en           text check (char_length(title_en) <= 200),
  description_en     text check (char_length(description_en) <= 500),
  primary_keyword    text check (char_length(primary_keyword) <= 120),
  keywords           text[] not null default '{}',
  canonical_url      text check (canonical_url is null or canonical_url ~ '^(https?://|/)'),
  robots_index       boolean not null default true,
  robots_follow      boolean not null default true,
  og_title           text check (char_length(og_title) <= 200),
  og_description     text check (char_length(og_description) <= 500),
  og_image           text,
  image_alt          text check (char_length(image_alt) <= 300),
  breadcrumb_label   text check (char_length(breadcrumb_label) <= 120),
  hreflang           jsonb not null default '[]',   -- [{"lang":"en","href":"https://…"}]
  in_sitemap         boolean not null default true,
  sitemap_priority   numeric(2, 1) check (sitemap_priority between 0 and 1),
  sitemap_changefreq text check (sitemap_changefreq in ('always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never')),
  author_id          uuid references public.seo_experts (id) on delete set null,
  reviewer_id        uuid references public.seo_experts (id) on delete set null,
  reviewed_at        date,      -- "ตรวจสอบข้อมูลล่าสุด" shown on the page and used as dateModified
  review_due         date,      -- alert when passed
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references auth.users (id) on delete set null default auth.uid()
);

-- ---------------------------------------------------------------------------
-- Redirects
-- ---------------------------------------------------------------------------
create table if not exists public.seo_redirects (
  id           uuid primary key default gen_random_uuid(),
  from_path    text not null unique check (from_path ~ '^/[^\s#]*$' and char_length(from_path) <= 300),
  to_path      text check (to_path is null or to_path ~ '^(https?://|/)'),
  status_code  int not null default 301 check (status_code in (301, 302, 307, 308, 410)),
  is_active    boolean not null default true,
  source       text not null default 'manual' check (source in ('manual', 'slug_change', 'import')),
  note         text check (char_length(note) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  check (status_code = 410 or to_path is not null),
  check (to_path is distinct from from_path)
);

-- ---------------------------------------------------------------------------
-- Q&A bank (AEO)
-- ---------------------------------------------------------------------------
create table if not exists public.seo_qa (
  id               uuid primary key default gen_random_uuid(),
  question         text not null check (length(btrim(question)) between 3 and 300),
  question_en      text check (char_length(question_en) <= 300),
  short_answer     text not null check (length(btrim(short_answer)) between 1 and 600),
  detailed_answer  text check (char_length(detailed_answer) <= 8000),
  short_answer_en  text check (char_length(short_answer_en) <= 600),
  reference_ids    uuid[] not null default '{}',
  product_ids      uuid[] not null default '{}',
  brand_ids        uuid[] not null default '{}',
  page_paths       text[] not null default '{}',   -- where the Q&A is shown (e.g. /products/x, /about)
  related_paths    text[] not null default '{}',   -- related articles / pages
  topic            text check (char_length(topic) <= 80),
  status           text not null default 'draft' check (status in ('draft', 'review', 'approved', 'published', 'archived')),
  ai_generated     boolean not null default false,
  review_date      date,
  author_id        uuid references public.seo_experts (id) on delete set null,
  sort             int not null default 0,
  approved_by      uuid references auth.users (id) on delete set null,
  approved_at      timestamptz,
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at       timestamptz not null default now()
);
create index if not exists seo_qa_status_idx on public.seo_qa (status);
create index if not exists seo_qa_paths_idx on public.seo_qa using gin (page_paths);
create index if not exists seo_qa_products_idx on public.seo_qa using gin (product_ids);

-- status moves: 'seo' may draft / send to review / archive; approve + publish need 'seo.publish'.
-- AI-written answers can't jump straight to published: they must have been approved by a person first.
create or replace function public.seo_qa_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.status in ('approved', 'published') and not public.has_perm('seo.publish') then
      raise exception 'ต้องมีสิทธิ์ seo.publish จึงจะอนุมัติหรือเผยแพร่ได้';
    end if;
    if new.ai_generated and new.status = 'published' then
      raise exception 'คำตอบที่ AI ช่วยเขียนต้องผ่านการตรวจและอนุมัติก่อนเผยแพร่';
    end if;
  elsif new.status is distinct from old.status then
    if new.status in ('approved', 'published') and not public.has_perm('seo.publish') then
      raise exception 'ต้องมีสิทธิ์ seo.publish จึงจะอนุมัติหรือเผยแพร่ได้';
    end if;
    if new.status = 'published' and new.ai_generated and old.status <> 'approved' then
      raise exception 'คำตอบที่ AI ช่วยเขียนต้องผ่านขั้น Approved ก่อนเผยแพร่';
    end if;
  elsif old.status = 'published' and not public.has_perm('seo.publish') and (
        new.question is distinct from old.question or new.short_answer is distinct from old.short_answer
     or new.detailed_answer is distinct from old.detailed_answer) then
    raise exception 'คำตอบที่เผยแพร่แล้ว แก้ได้เฉพาะผู้มีสิทธิ์ seo.publish (หรือส่งกลับเป็นร่างก่อน)';
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
    if new.approved_at is null then new.approved_by := auth.uid(); new.approved_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists seo_qa_guard on public.seo_qa;
create trigger seo_qa_guard before insert or update on public.seo_qa
  for each row execute function public.seo_qa_guard();

-- touch updated_at
create or replace function public.seo_touch()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists seo_pages_touch on public.seo_pages;
create trigger seo_pages_touch before update on public.seo_pages for each row execute function public.seo_touch();
drop trigger if exists seo_experts_touch on public.seo_experts;
create trigger seo_experts_touch before update on public.seo_experts for each row execute function public.seo_touch();
drop trigger if exists seo_references_touch on public.seo_references;
create trigger seo_references_touch before update on public.seo_references for each row execute function public.seo_touch();

-- ---------------------------------------------------------------------------
-- URL change → suggested 301 (inactive until someone with 'seo' turns it on)
-- ---------------------------------------------------------------------------
create or replace function public.seo_suggest_redirect()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_from text; v_to text;
begin
  if tg_table_name = 'products' then
    v_from := '/products/' || old.slug; v_to := '/products/' || new.slug;
  elsif tg_table_name = 'packages' then
    v_from := '/packages/' || old.slug; v_to := '/packages/' || new.slug;
  elsif tg_table_name = 'site_pages' then
    v_from := '/' || old.slug; v_to := '/' || new.slug;
  else
    return new;
  end if;
  if v_from = v_to then return new; end if;
  -- an older rule that pointed at the old URL now points at the new one (no chains)
  update public.seo_redirects set to_path = v_to where to_path = v_from and from_path <> v_to;
  delete from public.seo_redirects where from_path = v_to;   -- the new URL is live again
  insert into public.seo_redirects (from_path, to_path, status_code, is_active, source, note)
  values (v_from, v_to, 301, false, 'slug_change', 'ระบบเสนอเมื่อเปลี่ยนลิงก์ ' || to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'))
  on conflict (from_path) do update set to_path = excluded.to_path, note = excluded.note;
  return new;
end $$;
drop trigger if exists seo_suggest_redirect on public.products;
create trigger seo_suggest_redirect after update of slug on public.products
  for each row when (old.slug is distinct from new.slug) execute function public.seo_suggest_redirect();
drop trigger if exists seo_suggest_redirect on public.packages;
create trigger seo_suggest_redirect after update of slug on public.packages
  for each row when (old.slug is distinct from new.slug) execute function public.seo_suggest_redirect();
drop trigger if exists seo_suggest_redirect on public.site_pages;
create trigger seo_suggest_redirect after update of slug on public.site_pages
  for each row when (old.slug is distinct from new.slug) execute function public.seo_suggest_redirect();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.seo_pages enable row level security;
alter table public.seo_redirects enable row level security;
alter table public.seo_experts enable row level security;
alter table public.seo_references enable row level security;
alter table public.seo_qa enable row level security;

-- seo_pages only holds public metadata, so everyone may read it (the edge renders it into <head>)
create policy seo_pages_select on public.seo_pages for select to anon, authenticated using (true);
create policy seo_pages_write on public.seo_pages for all to authenticated
  using ((select public.has_perm('seo'))) with check ((select public.has_perm('seo')));

create policy seo_redirects_select on public.seo_redirects for select to anon, authenticated
  using (is_active or (select public.has_perm('seo')));
create policy seo_redirects_write on public.seo_redirects for all to authenticated
  using ((select public.has_perm('seo'))) with check ((select public.has_perm('seo')));

create policy seo_experts_select on public.seo_experts for select to anon, authenticated
  using (is_published or (select public.has_perm('seo')));
create policy seo_experts_write on public.seo_experts for all to authenticated
  using ((select public.has_perm('seo'))) with check ((select public.has_perm('seo')));

create policy seo_references_select on public.seo_references for select to anon, authenticated
  using (is_public or (select public.has_perm('seo')));
create policy seo_references_write on public.seo_references for all to authenticated
  using ((select public.has_perm('seo'))) with check ((select public.has_perm('seo')));

create policy seo_qa_select on public.seo_qa for select to anon, authenticated
  using (status = 'published' or (select public.has_perm('seo')) or (select public.has_perm('seo.publish')));
create policy seo_qa_insert on public.seo_qa for insert to authenticated
  with check ((select public.has_perm('seo')) or (select public.has_perm('seo.publish')));
create policy seo_qa_update on public.seo_qa for update to authenticated
  using ((select public.has_perm('seo')) or (select public.has_perm('seo.publish')))
  with check ((select public.has_perm('seo')) or (select public.has_perm('seo.publish')));
create policy seo_qa_delete on public.seo_qa for delete to authenticated
  using ((select public.has_perm('seo.publish')) or (status in ('draft', 'archived') and (select public.has_perm('seo'))));

-- anon only ever reads, and only public columns: no staff user ids, internal notes or team links
revoke all on public.seo_pages, public.seo_redirects, public.seo_experts, public.seo_references, public.seo_qa from anon;
grant select (path, title, description, title_en, description_en, primary_keyword, keywords, canonical_url, robots_index, robots_follow,
              og_title, og_description, og_image, image_alt, breadcrumb_label, hreflang, in_sitemap, sitemap_priority, sitemap_changefreq,
              author_id, reviewer_id, reviewed_at, updated_at)
  on public.seo_pages to anon;
grant select (from_path, to_path, status_code, is_active) on public.seo_redirects to anon;
grant select (id, full_name, full_name_en, job_title, bio, expertise, credentials, photo_url, same_as, is_published, sort, updated_at)
  on public.seo_experts to anon;
grant select (id, title, url, publisher, kind, product_id, brand_id, published_on, verified_at, is_public)
  on public.seo_references to anon;
grant select (id, question, question_en, short_answer, detailed_answer, short_answer_en, reference_ids, product_ids, brand_ids,
              page_paths, related_paths, topic, status, review_date, author_id, sort, published_at, created_at, updated_at)
  on public.seo_qa to anon;
grant select, insert, update, delete on public.seo_pages, public.seo_redirects, public.seo_experts, public.seo_references, public.seo_qa to authenticated;

-- SEO settings rows in site_settings (public by design: crawler rules and company facts, no secrets)
drop policy if exists site_settings_seo_write on public.site_settings;
create policy site_settings_seo_write on public.site_settings for all to authenticated
  using (key in ('seo_config', 'seo_entity', 'company') and (select public.has_perm('seo')))
  with check (key in ('seo_config', 'seo_entity', 'company') and (select public.has_perm('seo')));

insert into public.site_settings (key, value) values
  ('seo_config', jsonb_build_object(
     'site_url', 'https://onessc.netlify.app',
     'title_template', '%s | SIAM SOLAR CELL',
     'default_description', '',
     'default_og_image', '',
     'crawlers', jsonb_build_object(
        'Googlebot', 'allow', 'Bingbot', 'allow', 'OAI-SearchBot', 'allow', 'ChatGPT-User', 'allow',
        'PerplexityBot', 'allow', 'Perplexity-User', 'allow', 'Claude-SearchBot', 'allow', 'Claude-User', 'allow',
        'GPTBot', 'allow', 'ClaudeBot', 'allow', 'Google-Extended', 'allow', 'CCBot', 'allow', 'Applebot-Extended', 'allow'),
     'robots_extra', '',
     'llms_enabled', false,
     'indexnow_enabled', false,
     'indexnow_key', replace(gen_random_uuid()::text, '-', '')
  )),
  ('seo_entity', jsonb_build_object(
     'brand_name', 'SIAM SOLAR CELL',
     'description_th', '',
     'description_en', '',
     'business_type', 'ผู้นำเข้าและตัวแทนจำหน่ายอุปกรณ์ระบบโซลาร์เซลล์',
     'founding_year', '',
     'customer_groups', jsonb_build_array('ผู้รับเหมาติดตั้งโซลาร์', 'บริษัท EPC', 'โรงงานและธุรกิจ', 'เจ้าของบ้าน'),
     'product_types', jsonb_build_array(
        jsonb_build_object('key', 'solar_panels', 'name_th', 'แผงโซลาร์เซลล์', 'name_en', 'Solar Panels', 'description', '', 'category_ids', '[]'::jsonb),
        jsonb_build_object('key', 'solar_inverters', 'name_th', 'อินเวอร์เตอร์', 'name_en', 'Solar Inverters', 'description', '', 'category_ids', '[]'::jsonb),
        jsonb_build_object('key', 'battery_storage', 'name_th', 'แบตเตอรี่และระบบกักเก็บพลังงาน', 'name_en', 'Battery & Energy Storage Systems', 'description', '', 'category_ids', '[]'::jsonb)),
     'area_served', 'TH',
     'same_as', '[]'::jsonb,
     'languages', jsonb_build_array('th', 'en')
  ))
on conflict (key) do nothing;

-- audit trail
drop trigger if exists audit_seo_pages on public.seo_pages;
create trigger audit_seo_pages after insert or update or delete on public.seo_pages for each row execute function public.audit_row();
drop trigger if exists audit_seo_redirects on public.seo_redirects;
create trigger audit_seo_redirects after insert or update or delete on public.seo_redirects for each row execute function public.audit_row();
drop trigger if exists audit_seo_qa on public.seo_qa;
create trigger audit_seo_qa after insert or update or delete on public.seo_qa for each row execute function public.audit_row();
drop trigger if exists audit_seo_experts on public.seo_experts;
create trigger audit_seo_experts after insert or update or delete on public.seo_experts for each row execute function public.audit_row();
drop trigger if exists audit_seo_references on public.seo_references;
create trigger audit_seo_references after insert or update or delete on public.seo_references for each row execute function public.audit_row();

revoke execute on function public.seo_qa_guard() from public, anon, authenticated;
revoke execute on function public.seo_suggest_redirect() from public, anon, authenticated;
