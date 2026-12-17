-- ราคาตามจำนวน (quantity-tier pricing)
-- A SKU can get a lower unit price once the customer orders at least min_qty
-- (e.g. 50–99, 100–199, 200 ขึ้นไป, or any custom steps). The highest step the qty
-- reaches wins. The tier price is used only when it is cheaper than the price the
-- customer already gets (promotion / special / company / rank / base).

create table if not exists public.variant_qty_tiers (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  min_qty    integer not null check (min_qty >= 2),
  price      numeric(12, 2) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  primary key (variant_id, min_qty)
);
comment on table public.variant_qty_tiers is 'ราคาตามจำนวน: ซื้อตั้งแต่ min_qty ชิ้น ได้ราคาต่อหน่วย price';

alter table public.variant_qty_tiers enable row level security;

drop policy if exists qty_tiers_select on public.variant_qty_tiers;
create policy qty_tiers_select on public.variant_qty_tiers for select to anon, authenticated
  using (exists (select 1 from public.product_variants v where v.id = variant_id));  -- follows variants_select RLS
drop policy if exists qty_tiers_write on public.variant_qty_tiers;
create policy qty_tiers_write on public.variant_qty_tiers for all to authenticated
  using ((select public.has_perm('products'))) with check ((select public.has_perm('products')));

grant select on public.variant_qty_tiers to anon, authenticated;
grant insert, update, delete on public.variant_qty_tiers to authenticated;

drop trigger if exists audit_qty_tiers on public.variant_qty_tiers;
create trigger audit_qty_tiers after insert or update or delete on public.variant_qty_tiers
  for each row execute function public.audit_row();

-- Price for a quantity: the normal effective price, or the tier price when cheaper.
create or replace function public.effective_price_qty(p_variant_id uuid, p_qty numeric)
returns numeric language sql stable security definer set search_path = ''
as $$
  select case when coalesce((select v.show_price from public.product_variants v where v.id = p_variant_id), true) then
    least(
      public.effective_price(p_variant_id),
      (select t.price from public.variant_qty_tiers t
        where t.variant_id = p_variant_id and t.min_qty <= coalesce(p_qty, 1)
        order by t.min_qty desc limit 1)
    ) end
$$;
revoke execute on function public.effective_price_qty(uuid, numeric) from public, anon;
grant execute on function public.effective_price_qty(uuid, numeric) to authenticated;

-- Reservation lines: snapshot the price for the reserved qty
create or replace function public.reservation_item_price()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.unit_price is null and new.variant_id is not null then
    new.unit_price := public.effective_price_qty(new.variant_id, new.qty);
  end if;
  return new;
end $$;
revoke execute on function public.reservation_item_price() from public, anon, authenticated;

-- Quote requests: same as before, but the unit price follows the qty tier
create or replace function public.create_quote_request(p_items jsonb, p_note text default null, p_contact_name text default null, p_contact_phone text default null)
returns public.quote_requests
language plpgsql security definer set search_path = ''
as $$
declare
  v_q public.quote_requests;
  v_profile public.profiles;
  v_item jsonb;
  v_label text;
begin
  select * into v_profile from public.profiles where id = auth.uid() and is_active;
  if not found then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ยังไม่มีสินค้าในรายการ';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'รายการมากเกินไป'; end if;

  insert into public.quote_requests (code, user_id, company_id, contact_name, contact_phone, project_note)
  values (public.next_doc_no('QT'), v_profile.id, public.my_company_id(),
          coalesce(nullif(trim(p_contact_name), ''), v_profile.full_name),
          coalesce(nullif(trim(p_contact_phone), ''), v_profile.phone),
          nullif(trim(p_note), ''))
  returning * into v_q;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if (v_item ->> 'qty')::numeric is null or (v_item ->> 'qty')::numeric <= 0 then
      raise exception 'จำนวนต้องมากกว่า 0';
    end if;
    if v_item ? 'variant_id' then
      select v.sku || ' · ' || p.name || case when v.name <> v.sku then ' ' || v.name else '' end into v_label
        from public.product_variants v join public.products p on p.id = v.product_id
       where v.id = (v_item ->> 'variant_id')::uuid and v.is_active;
      if v_label is null then raise exception 'ไม่พบสินค้าบางรายการ'; end if;
      insert into public.quote_request_items (quote_id, variant_id, label, qty, unit_price)
      values (v_q.id, (v_item ->> 'variant_id')::uuid, v_label, (v_item ->> 'qty')::numeric,
              public.effective_price_qty((v_item ->> 'variant_id')::uuid, (v_item ->> 'qty')::numeric));
    else
      select pk.name into v_label from public.packages pk where pk.id = (v_item ->> 'package_id')::uuid and pk.is_published;
      if v_label is null then raise exception 'ไม่พบแพ็กเกจ'; end if;
      insert into public.quote_request_items (quote_id, package_id, label, qty, unit_price)
      select v_q.id, pk.id, 'แพ็กเกจ · ' || pk.name, (v_item ->> 'qty')::numeric, pk.price
        from public.packages pk where pk.id = (v_item ->> 'package_id')::uuid;
    end if;
    v_label := null;
  end loop;
  return v_q;
end $$;

notify pgrst, 'reload schema';
