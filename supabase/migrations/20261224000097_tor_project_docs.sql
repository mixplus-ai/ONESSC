-- Dec 24 (owner): general TOR documents (Datasheet, standard certificates, …) move to the project register.
-- The customer registers a project and ticks / types the documents needed; TOR Admin (the reviewer) attaches a file
-- to each item (from the TOR library or an upload); the customer's Download button appears after the item once attached
-- (project name stamped across the page in the app).
-- MAF + warranty letters stay in the certificate-request flow and download only after SPPM approval.
-- Idempotent: safe to run again.

-- who may see a project (same rule as the tor_projects select policy)
create or replace function public.tor_project_can_read(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tor_projects p
     where p.id = p_id
       and ((p.company_id is not null and p.company_id = public.my_company_id())
            or public.has_perm('tor.admin') or public.has_perm('tor.approve')
            or (public.has_perm('tor.lookup') and public.tor_my_sales_reg(p.company_id, p.sales_member_id))))
$$;
revoke execute on function public.tor_project_can_read(uuid) from public, anon;
grant execute on function public.tor_project_can_read(uuid) to authenticated;

-- files the reviewer attaches to a project's document items: a ticked doc type (doc_type_id) or a typed name (label).
-- path = a library file (library/…, shared, never deleted from here) or an upload under project/<id>/…
create table if not exists public.tor_project_files (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.tor_projects (id) on delete cascade,
  doc_type_id uuid references public.tor_doc_types (id) on delete set null,
  label       text check (label is null or length(btrim(label)) between 1 and 300),
  library_id  uuid references public.tor_library (id) on delete set null,
  path        text not null check (path like 'project/%' or path like 'library/%'),
  file_name   text not null,
  size        bigint,
  mime        text,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (doc_type_id is not null or label is not null),
  unique (project_id, path)
);
create index if not exists tor_project_files_project_idx on public.tor_project_files (project_id);
alter table public.tor_project_files enable row level security;
drop policy if exists tor_project_files_select on public.tor_project_files;
create policy tor_project_files_select on public.tor_project_files for select to authenticated
  using (public.tor_project_can_read(project_id));
drop policy if exists tor_project_files_write on public.tor_project_files;
create policy tor_project_files_write on public.tor_project_files for all to authenticated
  using ((select public.has_perm('tor.admin'))) with check ((select public.has_perm('tor.admin')));
grant select, insert, update, delete on public.tor_project_files to authenticated;

-- storage: + files attached to a project the reader can see (library/… or project/…)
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
    or exists (select 1 from public.tor_project_files f where f.path = p_name and public.tor_project_can_read(f.project_id))
  ) and (
    (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
    or not exists (
      select 1 from public.tor_doc_requests d
        join public.tor_doc_types t on t.id = d.doc_type_id
        join public.tor_registrations r on r.id = d.registration_id
       where d.file_path = p_name and t.code in ('MAF', 'WARRANTY') and r.sppm_status is distinct from 'approved')
  )
$$;

-- Storage insert / delete already allow Admin anywhere in the bucket (has_perm('tor.admin')), project/ included.

notify pgrst, 'reload schema';
