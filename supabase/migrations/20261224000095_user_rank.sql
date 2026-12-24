-- Rank ราคารายคน (Dec 24 2026)
-- After SQL 85 sales opens rank prices per user, but everyone opened in a company saw the same company rank.
-- Now sales may pick a rank per user, e.g. นาย A (พนักงาน) = Gold, นาย B (จัดซื้อ) = Platinum, so A never sees B's prices.
--   * user_price_access.rank_code: the user's own rank (null = follow the company's rank)
--   * user_price_access.company_prices: may this user also see the company's own prices (Rank+)
--   * my_prices / effective_price (quote & reservation snapshot) / my_price_rank use the user's row.
--   * A customer can read only their own row (RLS from SQL 85); other people's ranks and prices are never returned.

alter table public.user_price_access
  add column if not exists rank_code text references public.price_ranks (code) on update cascade on delete set null,
  add column if not exists company_prices boolean not null default true;
comment on column public.user_price_access.rank_code is 'Rank ของผู้ใช้คนนี้ (ว่าง = ใช้ Rank ของบริษัท)';
comment on column public.user_price_access.company_prices is 'ให้เห็นราคาเฉพาะบริษัท (Rank+) ด้วยหรือไม่';

-- Prices for one user: their own rank (or the company's), company prices only when allowed
create or replace function public.user_price_list(p_user_id uuid, p_variant_ids uuid[])
returns table (variant_id uuid, price numeric, kind text)
language sql stable security definer set search_path = ''
as $$
  with u as (
    select p.company_id, r.code as rank, r.discount_pct, a.company_prices
      from public.profiles p
      join public.user_price_access a on a.user_id = p.id and a.company_id = p.company_id
      join public.companies c on c.id = p.company_id
      left join public.price_ranks r on r.code = coalesce(a.rank_code, c.price_rank) and r.is_active
     where p.id = p_user_id and p.company_status = 'approved'
  )
  select v.id,
         coalesce(cp.price, rp.price, case when u.discount_pct is not null and v.base_price is not null
                                           then round(v.base_price * (100 - u.discount_pct) / 100, 2) end),
         case when cp.price is not null then 'company' else 'rank' end
  from u
  join public.product_variants v on v.id = any (p_variant_ids)
  left join public.company_prices cp on u.company_prices and cp.company_id = u.company_id and cp.variant_id = v.id
  left join public.rank_prices rp on rp.rank_code = u.rank and rp.variant_id = v.id
  where coalesce(cp.price, rp.price, case when u.discount_pct is not null and v.base_price is not null then 0 end) is not null
$$;
revoke execute on function public.user_price_list(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.my_prices(p_variant_ids uuid[])
returns table (variant_id uuid, price numeric, kind text)
language sql stable security definer set search_path = ''
as $$
  select * from public.user_price_list(auth.uid(), p_variant_ids)
$$;
revoke execute on function public.my_prices(uuid[]) from public, anon;
grant execute on function public.my_prices(uuid[]) to authenticated;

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
      (select l.price from public.user_price_list(auth.uid(), array[p_variant_id]) l),
      (select v.base_price from public.product_variants v where v.id = p_variant_id)
    ) end
$$;
revoke execute on function public.effective_price(uuid) from public, anon;
grant execute on function public.effective_price(uuid) to authenticated;

-- Rank badge of one user (own, or staff who may see that company)
create or replace function public.user_rank_info(p_user_id uuid)
returns table (code text, name text, color text, logo_url text, plus boolean)
language sql stable security definer set search_path = ''
as $$
  select r.code, r.name, r.color, r.logo_url,
         a.company_prices and exists (select 1 from public.company_prices cp where cp.company_id = p.company_id)
    from public.profiles p
    join public.user_price_access a on a.user_id = p.id and a.company_id = p.company_id
    join public.companies c on c.id = p.company_id
    join public.price_ranks r on r.code = coalesce(a.rank_code, c.price_rank) and r.is_active
   where p.id = p_user_id and p.company_status = 'approved'
     and (p.id = auth.uid() or public.can_see_company(p.company_id))
$$;
revoke execute on function public.user_rank_info(uuid) from public, anon;
grant execute on function public.user_rank_info(uuid) to authenticated;

create or replace function public.my_price_rank()
returns table (code text, name text, color text, logo_url text, plus boolean)
language sql stable security definer set search_path = ''
as $$
  select * from public.user_rank_info(auth.uid())
$$;
revoke execute on function public.my_price_rank() from public, anon;
grant execute on function public.my_price_rank() to authenticated;

-- Open / close (same as SQL 85). Re-opening in the same company keeps the user's rank; a new company starts over.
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
    insert into public.user_price_access as a (user_id, company_id, granted_by, granted_at)
    values (p_user_id, v_company, auth.uid(), now())
    on conflict (user_id) do update
      set granted_by = excluded.granted_by, granted_at = excluded.granted_at,
          rank_code = case when a.company_id = excluded.company_id then a.rank_code end,
          company_prices = case when a.company_id = excluded.company_id then a.company_prices else true end,
          company_id = excluded.company_id;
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

-- Pick a user's rank: '' / null = follow the company's rank. Opens the user's prices too.
create or replace function public.set_user_price_rank(p_user_id uuid, p_rank text, p_company_prices boolean default true)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_company uuid;
  v_rank text := nullif(trim(coalesce(p_rank, '')), '');
  v_old jsonb;
  v_new jsonb;
  v_email text;
begin
  select p.company_id into v_company from public.profiles p where p.id = p_user_id and p.company_status = 'approved';
  if v_company is null then
    raise exception 'ผู้ใช้นี้ยังไม่ได้ผูกบริษัท (หรือยังไม่อนุมัติ)';
  end if;
  if not (public.has_perm('pricing') or public.has_perm('companies')) or not public.can_see_company(v_company) then
    raise exception 'ไม่มีสิทธิ์ตั้ง Rank ราคา' using errcode = '42501';
  end if;
  if v_rank is not null and not exists (select 1 from public.price_ranks r where r.code = v_rank) then
    raise exception 'ไม่พบ Rank %', v_rank;
  end if;
  select to_jsonb(a) into v_old from public.user_price_access a where a.user_id = p_user_id;
  insert into public.user_price_access as a (user_id, company_id, rank_code, company_prices, granted_by, granted_at)
  values (p_user_id, v_company, v_rank, coalesce(p_company_prices, true), auth.uid(), now())
  on conflict (user_id) do update
    set company_id = excluded.company_id, rank_code = excluded.rank_code, company_prices = excluded.company_prices,
        granted_by = excluded.granted_by, granted_at = excluded.granted_at
  returning to_jsonb(a) into v_new;
  if v_old is distinct from v_new then
    select au.email into v_email from auth.users au where au.id = auth.uid();
    insert into public.audit_logs (actor_id, actor_email, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), v_email, case when v_old is null then 'insert' else 'update' end, 'user_price_access', p_user_id::text, v_old, v_new);
  end if;
end $$;
revoke execute on function public.set_user_price_rank(uuid, text, boolean) from public, anon;
grant execute on function public.set_user_price_rank(uuid, text, boolean) to authenticated;
