-- One App SSC · Website builder, round 1A (owner's request 2026-12-02).
-- New tables only: nothing existing is changed or removed.
--   site_pages            pages built in the new editor; holds the DRAFT content (JSON tree)
--   site_published_pages  the PUBLISHED copy of each page; the only thing the public site reads
--   site_page_versions    saved versions of a page that can be restored
-- New permissions (group "web"): web.edit, web.pages, web.publish. Staff who already have
-- site_content get all three, so nobody loses access.

insert into public.permission_keys (key, label, description, sort, grp) values
  ('web.edit',    'เว็บไซต์: แก้หน้าเว็บใน Editor', 'เปิด Editor ลากวาง แก้เนื้อหาและดีไซน์ บันทึกฉบับร่าง', 51, 'web'),
  ('web.pages',   'เว็บไซต์: สร้าง ลบ เปลี่ยนชื่อและลิงก์หน้าเว็บ', 'จัดการรายการหน้าเว็บ', 52, 'web'),
  ('web.publish', 'เว็บไซต์: เผยแพร่หน้าเว็บขึ้นเว็บจริง', 'กด Publish / Unpublish', 53, 'web')
on conflict (key) do nothing;

insert into public.staff_permissions (user_id, perm)
select sp.user_id, k.key
  from public.staff_permissions sp
 cross join (values ('web.edit'), ('web.pages'), ('web.publish')) k(key)
 where sp.perm = 'site_content'
on conflict do nothing;

-- ---------------------------------------------------------------------------
create table public.site_pages (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(btrim(title)) between 1 and 200),
  slug         text not null unique
               check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$' and length(slug) <= 120),
  parent_id    uuid references public.site_pages (id) on delete set null,
  sort         int not null default 0,
  is_home      boolean not null default false,
  hide_in_nav  boolean not null default false,
  seo          jsonb not null default '{}',
  draft        jsonb not null default '{}',
  draft_rev    int not null default 0,
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references auth.users (id) on delete set null default auth.uid(),
  -- paths the app already uses can't be taken by a builder page
  constraint site_pages_reserved_slug check (split_part(slug, '/', 1) not in (
    'app', 'login', 'register', 'forgot-password', 'reset-password', 'about', 'portfolio', 'team', 'contact',
    'privacy', 'products', 'promotions', 'packages', 'training', 'verify', 'claims', 'assets', 'api', 'p')),
  constraint site_pages_not_own_parent check (parent_id is distinct from id)
);
create unique index site_pages_one_home on public.site_pages (is_home) where is_home;

create table public.site_published_pages (
  page_id       uuid primary key references public.site_pages (id) on delete cascade,
  slug          text not null unique,
  title         text not null,
  seo           jsonb not null default '{}',
  content       jsonb not null,
  published_at  timestamptz not null default now(),
  published_by  uuid references auth.users (id) on delete set null default auth.uid()
);

create table public.site_page_versions (
  id          uuid primary key default gen_random_uuid(),
  page_id     uuid not null references public.site_pages (id) on delete cascade,
  kind        text not null default 'manual' check (kind in ('manual', 'publish', 'restore')),
  note        text,
  content     jsonb not null,
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null default auth.uid()
);
create index site_page_versions_page on public.site_page_versions (page_id, created_at desc);

-- keep updated_* current; only web.pages may change title/slug/parent/home/nav (web.edit only edits content)
create or replace function public.site_pages_touch()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and not public.has_perm('web.pages') and (
       new.title is distinct from old.title or new.slug is distinct from old.slug
    or new.parent_id is distinct from old.parent_id or new.is_home is distinct from old.is_home
    or new.hide_in_nav is distinct from old.hide_in_nav or new.sort is distinct from old.sort) then
    raise exception 'ต้องมีสิทธิ์จัดการหน้าเว็บ (web.pages) จึงจะเปลี่ยนชื่อ ลิงก์ หรือลำดับหน้าได้';
  end if;
  -- a page can't sit under its own child
  if new.parent_id is not null and exists (
      with recursive up(id, parent_id) as (
        select p.id, p.parent_id from public.site_pages p where p.id = new.parent_id
        union all
        select p.id, p.parent_id from public.site_pages p join up on p.id = up.parent_id)
      select 1 from up where up.id = new.id) then
    raise exception 'ย้ายหน้าไปอยู่ใต้หน้าลูกของตัวเองไม่ได้';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger site_pages_touch before insert or update on public.site_pages
  for each row execute function public.site_pages_touch();

-- published copy follows a slug/title change
create or replace function public.site_pages_sync_published()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.site_published_pages set slug = new.slug, title = new.title
   where page_id = new.id and (slug is distinct from new.slug or title is distinct from new.title);
  return new;
end $$;
create trigger site_pages_sync_published after update of slug, title on public.site_pages
  for each row execute function public.site_pages_sync_published();

-- publish / unpublish (used from round 1C); permission checked here, not in the browser
create or replace function public.publish_site_page(p_page uuid)
returns public.site_published_pages
language plpgsql security definer set search_path = ''
as $$
declare pg public.site_pages; r public.site_published_pages;
begin
  if not public.has_perm('web.publish') then raise exception 'ต้องมีสิทธิ์เผยแพร่หน้าเว็บ (web.publish)'; end if;
  select * into pg from public.site_pages where id = p_page;
  if not found then raise exception 'ไม่พบหน้าเว็บ'; end if;
  insert into public.site_published_pages (page_id, slug, title, seo, content, published_at, published_by)
  values (pg.id, pg.slug, pg.title, pg.seo, pg.draft, now(), auth.uid())
  on conflict (page_id) do update set slug = excluded.slug, title = excluded.title, seo = excluded.seo,
    content = excluded.content, published_at = excluded.published_at, published_by = excluded.published_by
  returning * into r;
  insert into public.site_page_versions (page_id, kind, content) values (pg.id, 'publish', pg.draft);
  return r;
end $$;

create or replace function public.unpublish_site_page(p_page uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_perm('web.publish') then raise exception 'ต้องมีสิทธิ์เผยแพร่หน้าเว็บ (web.publish)'; end if;
  delete from public.site_published_pages where page_id = p_page;
end $$;

revoke execute on function public.publish_site_page(uuid) from anon;
revoke execute on function public.unpublish_site_page(uuid) from anon;

-- ---------------------------------------------------------------------------
alter table public.site_pages enable row level security;
alter table public.site_published_pages enable row level security;
alter table public.site_page_versions enable row level security;

create policy site_pages_select on public.site_pages for select to authenticated
  using ((select public.has_perm('web.edit')) or (select public.has_perm('web.pages')));
create policy site_pages_insert on public.site_pages for insert to authenticated
  with check ((select public.has_perm('web.pages')));
create policy site_pages_update on public.site_pages for update to authenticated
  using ((select public.has_perm('web.edit')) or (select public.has_perm('web.pages')))
  with check ((select public.has_perm('web.edit')) or (select public.has_perm('web.pages')));
create policy site_pages_delete on public.site_pages for delete to authenticated
  using ((select public.has_perm('web.pages')));

-- the public site reads published pages only; writes go through publish_site_page()
create policy site_published_select on public.site_published_pages for select to anon, authenticated using (true);

create policy site_versions_select on public.site_page_versions for select to authenticated
  using ((select public.has_perm('web.edit')));
create policy site_versions_insert on public.site_page_versions for insert to authenticated
  with check ((select public.has_perm('web.edit')));
create policy site_versions_delete on public.site_page_versions for delete to authenticated
  using ((select public.is_admin()));

-- images in the editor upload to the existing public site-media bucket
create policy site_media_web_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and (select public.has_perm('web.edit')));
create policy site_media_web_update on storage.objects for update to authenticated
  using (bucket_id = 'site-media' and (select public.has_perm('web.edit')));

-- audit: page create/delete and every publish (draft autosaves are not logged to keep the log small)
create trigger audit_site_pages after insert or delete on public.site_pages
  for each row execute function public.audit_row();
create trigger audit_site_published after insert or update or delete on public.site_published_pages
  for each row execute function public.audit_row();
