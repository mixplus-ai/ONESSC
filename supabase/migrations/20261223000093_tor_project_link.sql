-- Dec 23: certificate-document requests are created from the project register.
-- Customers register their own projects (company_id = their company); Sales see their customers' projects, Admin all;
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

-- ---------------------------------------------------------------------------
-- Owner, Dec 23 13:08: customers register their projects themselves; Sales see only their own customers'
-- projects and requests; TOR Admin / Approver see everything.
-- ---------------------------------------------------------------------------

-- the signed-in staff member looks after this company (main or co-sales) — reuses is_my_customer
create or replace function public.tor_my_sales_reg(p_company_id uuid, p_sales_member_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_my_customer(p_company_id)
      or exists (select 1 from public.team_members t where t.id = p_sales_member_id and t.user_id = auth.uid())
$$;
revoke execute on function public.tor_my_sales_reg(uuid, uuid) from public, anon;
grant execute on function public.tor_my_sales_reg(uuid, uuid) to authenticated;

-- company comes from the customer's own account; staff cannot move a project to another company (Admin can)
create or replace function public.tor_projects_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_name := (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = auth.uid());
    if auth.uid() is not null and not public.has_perm('tor.admin') then new.company_id := public.my_company_id(); end if;
    if new.sales_member_id is null and new.company_id is not null then
      select c.sales_member_id into new.sales_member_id from public.companies c where c.id = new.company_id;
    end if;
  else
    new.created_by := old.created_by; new.created_name := old.created_name; new.created_at := old.created_at;
    if auth.uid() is not null and not public.has_perm('tor.admin') then new.company_id := old.company_id; end if;
  end if;
  return new;
end $$;

drop policy if exists tor_projects_select on public.tor_projects;
drop policy if exists tor_projects_insert on public.tor_projects;
drop policy if exists tor_projects_update on public.tor_projects;
drop policy if exists tor_projects_delete on public.tor_projects;
create policy tor_projects_select on public.tor_projects for select to authenticated
  using (company_id = (select public.my_company_id())
         or (select public.has_perm('tor.admin')) or (select public.has_perm('tor.approve'))
         or ((select public.has_perm('tor.lookup')) and public.tor_my_sales_reg(company_id, sales_member_id)));
-- only a customer with an approved company registers a project (for their own company)
create policy tor_projects_insert on public.tor_projects for insert to authenticated
  with check ((select public.my_company_id()) is not null and company_id = (select public.my_company_id()));
create policy tor_projects_update on public.tor_projects for update to authenticated
  using (company_id = (select public.my_company_id()) or (select public.has_perm('tor.admin')))
  with check (company_id = (select public.my_company_id()) or (select public.has_perm('tor.admin')));
create policy tor_projects_delete on public.tor_projects for delete to authenticated
  using (company_id = (select public.my_company_id()) or (select public.has_perm('tor.admin')));

-- Project lookup: Sales (tor.lookup only) see only requests of the customers they look after (company name shown);
-- TOR Admin / Approver see all.
create or replace function public.tor_lookup(p_q text)
returns table (reg_no text, legacy_reg_id text, project_name text, project_no text, egp_no text, agency text, province text,
               status text, submitted_at timestamptz, match text, score numeric, company_name text, sales_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := trim(coalesce(p_q, ''));
  v_like text;
  v_full boolean := public.has_perm('tor.admin') or public.has_perm('tor.approve');
begin
  if not (public.has_perm('tor.lookup') or v_full) then raise exception 'ไม่มีสิทธิ์ค้นหาโครงการ' using errcode = '42501'; end if;
  if length(v_q) < 2 then return; end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select x.reg_no, x.legacy_reg_id, x.project_name, x.project_no, x.egp_no, x.agency, x.province, x.status,
         coalesce(x.legacy_created_at, x.submitted_at), x.m, x.sc, x.company_name, x.sales_name
    from (
      select r.*,
             case when r.reg_no ilike v_like or r.legacy_reg_id ilike v_like then 'registration_id'
                  when r.project_no ilike v_like or (length(public.tor_norm_no(v_q)) >= 2 and public.tor_norm_no(r.project_no) like '%' || public.tor_norm_no(v_q) || '%') then 'project_no'
                  when r.egp_no ilike v_like or (length(public.tor_norm_no(v_q)) >= 2 and public.tor_norm_no(r.egp_no) like '%' || public.tor_norm_no(v_q) || '%') then 'egp_no'
                  when r.tor_no ilike v_like then 'tor_no'
                  when r.project_name ilike v_like then 'name_part'
                  when r.agency ilike v_like then 'agency'
                  when r.company_name ilike v_like then 'company'
                  else 'name' end as m,
             case when r.project_name ilike v_like then 0.95 else public.tor_similarity(v_q, r.project_name) end::numeric as sc
        from public.tor_registrations r
       where r.stage <> 'draft'
         and (v_full or public.tor_my_sales_reg(r.company_id, r.sales_member_id))
    ) x
   where x.m <> 'name' or x.sc >= 0.6
   order by (x.m in ('registration_id', 'project_no', 'egp_no', 'tor_no')) desc, x.sc desc, x.submitted_at desc
   limit 50;
end $$;
revoke execute on function public.tor_lookup(text) from public, anon;
grant execute on function public.tor_lookup(text) to authenticated;

notify pgrst, 'reload schema';
