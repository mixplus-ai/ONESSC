-- Dec 23: certificate-document requests are created from the project register.
-- Staff link each registered project to the customer company (tor_projects.company_id);
-- a customer sees ONLY their own company's projects through tor_my_projects() (no notes, contacts or staff names),
-- and picks one in the request form (tor_registrations.project_id). Old requests / drafts without a project keep working.
-- Idempotent: safe to run again.

alter table public.tor_projects add column if not exists company_id uuid references public.companies(id) on delete set null;
create index if not exists tor_projects_company_idx on public.tor_projects (company_id);
alter table public.tor_registrations add column if not exists project_id uuid references public.tor_projects(id) on delete set null;
create index if not exists tor_reg_project_idx on public.tor_registrations (project_id);

-- customer view of their company's projects (safe columns only)
create or replace function public.tor_my_projects()
returns table (id uuid, project_name text, province text, district text, details text, sales_member_id uuid,
               doc_type_ids uuid[], other_docs text[], created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.project_name, p.province, p.district, p.details, p.sales_member_id, p.doc_type_ids, p.other_docs, p.created_at
    from public.tor_projects p
   where p.company_id is not null and p.company_id = public.my_company_id()
   order by p.created_at desc
$$;
revoke execute on function public.tor_my_projects() from public, anon;
grant execute on function public.tor_my_projects() to authenticated;

-- a customer may only link a project of their own company (runs after tor_reg_guard has set company_id)
create or replace function public.tor_reg_project_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.project_id is null or coalesce(current_setting('tor.rpc', true), '') = 'on' or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.project_id is not distinct from old.project_id then return new; end if;
  if public.tor_is_admin() then return new; end if;
  if not exists (select 1 from public.tor_projects p where p.id = new.project_id and p.company_id = new.company_id) then
    raise exception 'โครงการนี้ไม่ได้ลงทะเบียนไว้ให้บริษัทของคุณ' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists tor_reg_project_check on public.tor_registrations;
create trigger tor_reg_project_check before insert or update of project_id on public.tor_registrations
  for each row execute function public.tor_reg_project_check();

notify pgrst, 'reload schema';
