-- TOR document library (owner, 24 Dec): staff upload Datasheets, certificates … ONCE, linked to a brand or a
-- product. Customers pick documents from this list on the request form (typing is kept for anything not in it);
-- staff then only check the request and press "issue": the library file is attached without uploading again.
-- The customer's download gets the project name stamped on it in the browser (src/lib/torStamp.ts).
-- Safe to run more than once.

create table if not exists public.tor_library (
  id           uuid primary key default gen_random_uuid(),
  doc_type_id  uuid not null references public.tor_doc_types (id),
  title        text not null check (length(trim(title)) > 0 and length(title) <= 300),
  brand_id     uuid references public.brands (id) on delete set null,      -- empty = any brand
  product_id   uuid references public.products (id) on delete set null,    -- empty = whole brand / general
  path         text not null unique check (path like 'library/%'),         -- tor-files/library/…
  file_name    text not null,
  size         bigint,
  mime         text,
  is_active    boolean not null default true,
  sort         int not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists tor_library_type_title_idx on public.tor_library (doc_type_id, lower(title));
create index if not exists tor_library_brand_idx on public.tor_library (brand_id);
create index if not exists tor_library_product_idx on public.tor_library (product_id);
drop trigger if exists tor_library_touch on public.tor_library;
create trigger tor_library_touch before update on public.tor_library for each row execute function public.touch_updated_at();

alter table public.tor_library enable row level security;
-- signed-in users see the active list (titles only: the files themselves stay private, see tor_file_readable)
drop policy if exists tor_library_select on public.tor_library;
create policy tor_library_select on public.tor_library for select to authenticated
  using (is_active or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')));
drop policy if exists tor_library_write on public.tor_library;
create policy tor_library_write on public.tor_library for all to authenticated
  using ((select public.has_perm('tor.admin'))) with check ((select public.has_perm('tor.admin')));
grant select, insert, update, delete on public.tor_library to authenticated;

-- which library document the customer picked (the row keeps doc type + title as before)
alter table public.tor_doc_requests add column if not exists library_id uuid references public.tor_library (id) on delete set null;
create index if not exists tor_docreq_library_idx on public.tor_doc_requests (library_id);

-- storage: Admin uploads / deletes library/… files; staff can open them. A customer reads a library file only
-- when it is the issued file of one of their own requests (already covered by the d.file_path rule).
create or replace function public.tor_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (
    exists (
      select 1 from public.tor_files f
       where f.path = p_name and public.tor_can_read(f.registration_id)
         and (f.kind <> 'internal' or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))))
    or exists (
      select 1 from public.tor_doc_requests d
       where d.file_path = p_name and public.tor_can_read(d.registration_id))
    or (p_name like 'letter/%' and (
          (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve')) or (select public.has_perm('tor.settings'))
          or exists (select 1 from public.tor_registrations r where r.sppm_status = 'approved' and public.tor_can_read(r.id))))
    or (p_name like 'library/%' and ((select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))))
  ) and (
    (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
    or not exists (
      select 1 from public.tor_doc_requests d
        join public.tor_doc_types t on t.id = d.doc_type_id
        join public.tor_registrations r on r.id = d.registration_id
       where d.file_path = p_name and t.code in ('MAF', 'WARRANTY') and r.sppm_status is distinct from 'approved')
  )
$$;

-- Storage insert / delete already allow Admin anywhere in the bucket (has_perm('tor.admin')), library/ included.

notify pgrst, 'reload schema';
