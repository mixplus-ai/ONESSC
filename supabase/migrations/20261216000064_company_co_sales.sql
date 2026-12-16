-- One App SSC · Migration 64: several sales people per customer company (owner, 16 Dec 2026).
--
-- companies.sales_member_id stays the main sales ("เซลล์หลัก").
-- New companies.co_sales_member_ids = extra sales who also look after the company ("เซลล์ร่วมดูแล").
-- Everything that asked "is this my customer?" now also counts co-sales:
--   sales scope (companies / profiles policies, can_see_company, review_company_link), is_my_customer (requests),
--   and my_care_team (customers see every sales person, main one first).
-- Re-runnable.

alter table public.companies
  add column if not exists co_sales_member_ids uuid[] not null default '{}';
comment on column public.companies.co_sales_member_ids is 'เซลล์ร่วมดูแล (team_members.id) นอกจากเซลล์หลัก';
create index if not exists companies_co_sales_idx on public.companies using gin (co_sales_member_ids);

-- keep the list clean: no main sales inside it, no duplicates, no nulls
create or replace function public.companies_co_sales_clean()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.co_sales_member_ids := coalesce((
    select array_agg(x order by ord) from (
      select x, min(ord) as ord
        from unnest(coalesce(new.co_sales_member_ids, '{}')) with ordinality as u(x, ord)
       where x is not null and x is distinct from new.sales_member_id
       group by x) s), '{}');
  return new;
end $$;
drop trigger if exists companies_co_sales_clean on public.companies;
create trigger companies_co_sales_clean before insert or update of co_sales_member_ids, sales_member_id on public.companies
  for each row execute function public.companies_co_sales_clean();

-- a removed team member disappears from co-sales lists too
create or replace function public.team_members_remove_co_sales()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.companies set co_sales_member_ids = array_remove(co_sales_member_ids, old.id)
   where old.id = any(co_sales_member_ids);
  return old;
end $$;
drop trigger if exists team_members_remove_co_sales on public.team_members;
create trigger team_members_remove_co_sales after delete on public.team_members
  for each row execute function public.team_members_remove_co_sales();

-- is this team member a sales (main or co) of the company
create or replace function public.company_has_sales(p_company_id uuid, p_member_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_member_id is not null and exists (
    select 1 from public.companies c
     where c.id = p_company_id and (c.sales_member_id = p_member_id or p_member_id = any(c.co_sales_member_ids)))
$$;
revoke execute on function public.company_has_sales(uuid, uuid) from public, anon;
grant execute on function public.company_has_sales(uuid, uuid) to authenticated;

create or replace function public.can_see_company(p_company_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_staff_or_admin() and (
    public.my_sales_scope() is null or public.company_has_sales(p_company_id, public.my_sales_scope()))
$$;

drop policy if exists companies_select on public.companies;
create policy companies_select on public.companies for select to authenticated
  using (id = (select public.my_company_id())
         or ((select public.is_staff_or_admin())
             and ((select public.my_sales_scope()) is null
                  or sales_member_id = (select public.my_sales_scope())
                  or (select public.my_sales_scope()) = any(co_sales_member_ids))));

drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies for update to authenticated
  using (((select public.has_perm('companies')) or (select public.has_perm('company_points')))
         and ((select public.my_sales_scope()) is null
              or sales_member_id = (select public.my_sales_scope())
              or (select public.my_sales_scope()) = any(co_sales_member_ids)))
  with check (((select public.has_perm('companies')) or (select public.has_perm('company_points')))
              and ((select public.my_sales_scope()) is null
                   or sales_member_id = (select public.my_sales_scope())
                   or (select public.my_sales_scope()) = any(co_sales_member_ids)));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or ((select public.is_staff_or_admin())
             and ((select public.my_sales_scope()) is null
                  or role <> 'user'
                  or company_id in (select c.id from public.companies c
                                     where c.sales_member_id = (select public.my_sales_scope())
                                        or (select public.my_sales_scope()) = any(c.co_sales_member_ids)))));

create or replace function public.review_company_link(p_user_id uuid, p_approve boolean, p_company_name text default null)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_company_id uuid;
begin
  if not public.is_staff_or_admin() then
    raise exception 'ไม่มีสิทธิ์อนุมัติบริษัท' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'ไม่พบผู้ใช้';
  end if;
  if v_profile.tax_id is null then
    raise exception 'ผู้ใช้ยังไม่ได้กรอกเลขผู้เสียภาษี';
  end if;

  if public.my_sales_scope() is not null and not exists (
       select 1 from public.companies c where c.tax_id = v_profile.tax_id
          and (c.sales_member_id = public.my_sales_scope() or public.my_sales_scope() = any(c.co_sales_member_ids))) then
    raise exception 'บริษัทนี้ไม่ใช่ลูกค้าที่คุณดูแล ให้หัวหน้าเซลล์หรือ Admin อนุมัติ' using errcode = '42501';
  end if;

  if p_approve then
    insert into public.companies (tax_id, name)
    values (v_profile.tax_id, coalesce(nullif(trim(p_company_name), ''), nullif(trim(v_profile.company_name), ''), v_profile.tax_id))
    on conflict (tax_id) do nothing;
    select id into v_company_id from public.companies where tax_id = v_profile.tax_id;

    update public.profiles
       set company_id = v_company_id, company_status = 'approved',
           company_reviewed_by = auth.uid(), company_reviewed_at = now()
     where id = p_user_id
    returning * into v_profile;
  else
    update public.profiles
       set company_id = null, company_status = 'rejected',
           company_reviewed_by = auth.uid(), company_reviewed_at = now()
     where id = p_user_id
    returning * into v_profile;
  end if;

  return v_profile;
end $$;

create or replace function public.is_my_customer(p_company_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_company_id is not null and exists (
    select 1 from public.companies c
      join public.team_members t on t.id = c.sales_member_id or t.id = any(c.co_sales_member_ids)
     where c.id = p_company_id and t.user_id = auth.uid())
$$;

-- customers: main sales, then co-sales in their order, then support
create or replace function public.my_care_team()
returns table (role text, full_name text, job_title text, phone text, line_id text, email text, photo_url text)
language sql stable security definer set search_path = ''
as $$
  select r.role, t.full_name, t.position, t.phone, t.line_id, t.email, t.photo_url
  from public.companies c
  cross join lateral (
    select 'sales'::text, c.sales_member_id, 0::bigint
    union all select 'sales', x, o from unnest(c.co_sales_member_ids) with ordinality as u(x, o)
    union all select 'support', c.support_member_id, 1000000
  ) as r(role, member_id, ord)
  join public.team_members t on t.id = r.member_id
  where c.id = public.my_company_id()
  order by r.ord
$$;
revoke all on function public.my_care_team() from public, anon;
grant execute on function public.my_care_team() to authenticated;

-- ---------------------------------------------------------------------------
-- Province per company (filter / bulk edit on the บริษัทลูกค้า page)
-- ---------------------------------------------------------------------------
alter table public.companies add column if not exists province text;
comment on column public.companies.province is 'จังหวัด';
create index if not exists companies_province_idx on public.companies (province);
create index if not exists companies_support_member_idx on public.companies (support_member_id);

-- bulk edit many companies at once; runs as the caller so the companies_update policy (incl. sales scope) applies.
-- p_patch keys (all optional): sales_member_id, support_member_id, province (""/null = clear),
--   add_co_sales, remove_co_sales (team member id). Returns the number of companies changed.
create or replace function public.companies_bulk_update(p_ids uuid[], p_patch jsonb)
returns integer language plpgsql security invoker set search_path = ''
as $$
declare
  n integer;
  v_add uuid := nullif(p_patch->>'add_co_sales', '')::uuid;
  v_remove uuid := nullif(p_patch->>'remove_co_sales', '')::uuid;
begin
  if not (public.has_perm('companies')) then
    raise exception 'ไม่มีสิทธิ์แก้ไขบริษัท' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 then return 0; end if;
  update public.companies c set
    sales_member_id   = case when p_patch ? 'sales_member_id'   then nullif(p_patch->>'sales_member_id', '')::uuid   else c.sales_member_id end,
    support_member_id = case when p_patch ? 'support_member_id' then nullif(p_patch->>'support_member_id', '')::uuid else c.support_member_id end,
    province          = case when p_patch ? 'province'          then nullif(trim(p_patch->>'province'), '')           else c.province end,
    co_sales_member_ids = case
      when v_add is not null and not v_add = any(c.co_sales_member_ids) then c.co_sales_member_ids || v_add
      when v_remove is not null then array_remove(c.co_sales_member_ids, v_remove)
      else c.co_sales_member_ids end
  where c.id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.companies_bulk_update(uuid[], jsonb) from public, anon;
grant execute on function public.companies_bulk_update(uuid[], jsonb) to authenticated;
