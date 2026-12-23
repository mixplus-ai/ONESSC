-- TOR menu split (Dec 23): "ลงทะเบียนโครงการ" = internal project register kept by Sales / TOR staff
-- (name, province, district, details, note, coordinating company / person, sales in charge,
-- documents needed to place the TOR). Duplicates are grouped in the app at tor_settings.sim_threshold
-- (90%) with tor_similarity; nothing is merged in the database. Customers have no access.
-- Idempotent: safe to run again.

create table if not exists public.tor_projects (
  id              uuid primary key default gen_random_uuid(),
  project_name    text not null check (length(btrim(project_name)) between 1 and 300),
  province        text,
  district        text,
  details         text check (details is null or length(details) <= 5000),
  note            text check (note is null or length(note) <= 2000),
  coord_company   text check (coord_company is null or length(coord_company) <= 300),
  contact_name    text check (contact_name is null or length(contact_name) <= 200),
  contact_phone   text check (contact_phone is null or length(contact_phone) <= 100),
  sales_member_id uuid references public.team_members(id) on delete set null,
  doc_type_ids    uuid[] not null default '{}',
  other_docs      text[] not null default '{}',
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_name    text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.tor_projects add column if not exists created_name text;
create index if not exists tor_projects_created_idx on public.tor_projects (created_at desc);
create index if not exists tor_projects_sales_idx on public.tor_projects (sales_member_id);

drop trigger if exists tor_projects_touch on public.tor_projects;
create trigger tor_projects_touch before update on public.tor_projects
  for each row execute function public.touch_updated_at();

-- creator stays the person who made it
create or replace function public.tor_projects_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_name := (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid());
  else
    new.created_by := old.created_by; new.created_name := old.created_name; new.created_at := old.created_at;
  end if;
  return new;
end $$;
drop trigger if exists tor_projects_guard on public.tor_projects;
create trigger tor_projects_guard before insert or update on public.tor_projects
  for each row execute function public.tor_projects_guard();

create or replace function public.tor_project_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('tor.lookup') or public.has_perm('tor.admin') or public.has_perm('tor.approve')
$$;
revoke execute on function public.tor_project_staff() from public, anon;
grant execute on function public.tor_project_staff() to authenticated;

alter table public.tor_projects enable row level security;
drop policy if exists tor_projects_select on public.tor_projects;
drop policy if exists tor_projects_insert on public.tor_projects;
drop policy if exists tor_projects_update on public.tor_projects;
drop policy if exists tor_projects_delete on public.tor_projects;
create policy tor_projects_select on public.tor_projects for select to authenticated
  using ((select public.tor_project_staff()));
create policy tor_projects_insert on public.tor_projects for insert to authenticated
  with check ((select public.tor_project_staff()));
-- the person who registered it, or TOR Admin, may edit / delete
create policy tor_projects_update on public.tor_projects for update to authenticated
  using ((select public.tor_project_staff()) and (created_by = (select auth.uid()) or (select public.has_perm('tor.admin'))))
  with check ((select public.tor_project_staff()));
create policy tor_projects_delete on public.tor_projects for delete to authenticated
  using (created_by = (select auth.uid()) or (select public.has_perm('tor.admin')));

grant select, insert, update, delete on public.tor_projects to authenticated;

notify pgrst, 'reload schema';
