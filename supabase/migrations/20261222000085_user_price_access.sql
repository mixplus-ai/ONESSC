-- เปิดราคา Rank ให้ลูกค้ารายคน (Dec 22 2026)
-- Before: the company's rank (companies.price_rank) and its own prices (company_prices, "Rank+") applied to every
-- user linked to the company, so someone linked to a ranked company could see its prices.
-- Now: the rank stays on the company, but each user must be opened by sales first.
--   * Not opened yet: normal / promotion price, plus "ติดต่อเซลล์เพื่อดูราคาพิเศษ" on the site.
--   * Opened: the company's rank price and its own prices (Rank+), and the rank badge.
--   * user_price_access: one row per opened user, for the company it was opened in. Moving to another company or
--     losing the company approval closes it automatically (the row no longer matches).
--   * Customers already linked to a ranked company are opened now, so nobody's price changes at go-live.

create table if not exists public.user_price_access (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  granted_by  uuid references auth.users (id) on delete set null,
  granted_at  timestamptz not null default now()
);
create index if not exists user_price_access_company_idx on public.user_price_access (company_id);
comment on table public.user_price_access is 'ผู้ใช้ที่เซลล์เปิดให้เห็นราคา Rank / ราคาเฉพาะบริษัท ของบริษัทที่ผูกอยู่';

alter table public.user_price_access enable row level security;
drop policy if exists user_price_access_select on public.user_price_access;
create policy user_price_access_select on public.user_price_access for select to authenticated
  using (user_id = (select auth.uid()) or public.can_see_company(company_id));
-- writes only through set_user_price_access()
revoke all on public.user_price_access from anon, authenticated;
grant select on public.user_price_access to authenticated;

insert into public.user_price_access (user_id, company_id)
select p.id, c.id
  from public.profiles p
  join public.companies c on c.id = p.company_id
 where p.company_status = 'approved' and p.role = 'user'
   and (c.price_rank is not null or exists (select 1 from public.company_prices cp where cp.company_id = c.id))
on conflict (user_id) do nothing;

-- the user's company, only when approved and opened by sales
create or replace function public.price_company_of(p_user_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select p.company_id from public.profiles p
    join public.user_price_access a on a.user_id = p.id and a.company_id = p.company_id
   where p.id = p_user_id and p.company_status = 'approved'
$$;
revoke execute on function public.price_company_of(uuid) from public, anon, authenticated;

create or replace function public.my_prices(p_variant_ids uuid[])
returns table (variant_id uuid, price numeric, kind text)
language sql stable security definer set search_path = ''
as $$
  select * from public.company_price_list(public.price_company_of(auth.uid()), p_variant_ids)
$$;
revoke execute on function public.my_prices(uuid[]) from public, anon;
grant execute on function public.my_prices(uuid[]) to authenticated;

-- Price snapshot for quotes / reservations (same as SQL 41, company/rank price only when opened)
create or replace function public.effective_price(p_variant_id uuid)
returns numeric language sql stable security definer set search_path = ''
as $$
  select case when coalesce((select v.show_price from public.product_variants v where v.id = p_variant_id), true) then
    coalesce(
      (select min(x) from (
         select pi.promo_price as x from public.promotion_items pi
           join public.promotions pr on pr.id = pi.promotion_id
          where pi.variant_id = p_variant_id and pr.is_published
            and (pr.starts_at is null or pr.starts_at <= now()) and (pr.ends_at is null or pr.ends_at > now())
         union all
         select v.special_price from public.product_variants v
          where v.id = p_variant_id and v.special_price is not null and (v.special_ends_at is null or v.special_ends_at > now())
       ) s),
      (select l.price from public.company_price_list(public.price_company_of(auth.uid()), array[p_variant_id]) l),
      (select v.base_price from public.product_variants v where v.id = p_variant_id)
    ) end
$$;
revoke execute on function public.effective_price(uuid) from public, anon;
grant execute on function public.effective_price(uuid) to authenticated;

-- Badge: only for an opened user
create or replace function public.my_price_rank()
returns table (code text, name text, color text, logo_url text, plus boolean)
language sql stable security definer set search_path = ''
as $$
  select * from public.company_rank_info(public.price_company_of(auth.uid()))
$$;
revoke execute on function public.my_price_rank() from public, anon;
grant execute on function public.my_price_rank() to authenticated;

-- Customer's price status: none (no approved company) | closed (not opened yet → "ติดต่อเซลล์เพื่อดูราคาพิเศษ") | open
create or replace function public.my_price_access()
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when public.my_company_id() is null then 'none'
    when public.price_company_of(auth.uid()) is not null then 'open'
    else 'closed' end
$$;
revoke execute on function public.my_price_access() from public, anon;
grant execute on function public.my_price_access() to authenticated;

-- Open / close one user (same people who may set a company's rank, own customers only)
create or replace function public.set_user_price_access(p_user_id uuid, p_open boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
  v_had boolean;
  v_email text;
begin
  select p.company_id into v_company from public.profiles p where p.id = p_user_id and p.company_status = 'approved';
  if v_company is null then
    raise exception 'ผู้ใช้นี้ยังไม่ได้ผูกบริษัท (หรือยังไม่อนุมัติ)';
  end if;
  if not (public.has_perm('pricing') or public.has_perm('companies')) or not public.can_see_company(v_company) then
    raise exception 'ไม่มีสิทธิ์เปิดราคา Rank' using errcode = '42501';
  end if;
  select exists (select 1 from public.user_price_access a where a.user_id = p_user_id and a.company_id = v_company) into v_had;
  if coalesce(p_open, false) then
    insert into public.user_price_access (user_id, company_id, granted_by, granted_at)
    values (p_user_id, v_company, auth.uid(), now())
    on conflict (user_id) do update set company_id = excluded.company_id, granted_by = excluded.granted_by, granted_at = excluded.granted_at;
  else
    delete from public.user_price_access where user_id = p_user_id;
  end if;
  if v_had is distinct from coalesce(p_open, false) then
    select au.email into v_email from auth.users au where au.id = auth.uid();
    insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, new_data)
    values (auth.uid(), v_email, case when p_open then 'insert' else 'delete' end, 'user_price_access', p_user_id::text,
            jsonb_build_object('user_id', p_user_id, 'company_id', v_company, 'open', coalesce(p_open, false)));
  end if;
end $$;
revoke execute on function public.set_user_price_access(uuid, boolean) from public, anon;
grant execute on function public.set_user_price_access(uuid, boolean) to authenticated;
