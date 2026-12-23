-- กำหนดการใช้งาน (owner, 23 Dec 2026): in the cart the customer picks when they need each item
-- (ภายใน 7 วัน / 1 เดือน / 3 เดือน / 6 เดือน / กำหนดเอง), per line or once for all lines, before
-- ขอใบเสนอราคา or จองสินค้า. Saved on every item as the date + the label they picked, so sales see it.
-- Optional in the database (the ATMOCE BOM page and older clients send none); the cart requires it.
-- Safe to run more than once. Both functions = latest versions (SQL 72 / phase 2) plus need_by.

alter table public.quote_request_items add column if not exists need_by date;
alter table public.quote_request_items add column if not exists need_label text check (length(need_label) <= 40);
alter table public.reservation_items add column if not exists need_by date;
alter table public.reservation_items add column if not exists need_label text check (length(need_label) <= 40);

create or replace function public.create_quote_request(p_items jsonb, p_note text default null, p_contact_name text default null, p_contact_phone text default null)
returns public.quote_requests
language plpgsql security definer set search_path = ''
as $$
declare
  v_q public.quote_requests;
  v_profile public.profiles;
  v_item jsonb;
  v_label text;
  v_need date;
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
    v_need := nullif(v_item ->> 'need_by', '')::date;
    if v_need is not null and v_need < (now() at time zone 'Asia/Bangkok')::date then
      raise exception 'กำหนดการใช้งานต้องไม่เป็นวันที่ผ่านมาแล้ว';
    end if;
    if v_item ? 'variant_id' then
      select v.sku || ' · ' || p.name || case when v.name <> v.sku then ' ' || v.name else '' end into v_label
        from public.product_variants v join public.products p on p.id = v.product_id
       where v.id = (v_item ->> 'variant_id')::uuid and v.is_active;
      if v_label is null then raise exception 'ไม่พบสินค้าบางรายการ'; end if;
      insert into public.quote_request_items (quote_id, variant_id, label, qty, unit_price, need_by, need_label)
      values (v_q.id, (v_item ->> 'variant_id')::uuid, v_label, (v_item ->> 'qty')::numeric,
              public.effective_price_qty((v_item ->> 'variant_id')::uuid, (v_item ->> 'qty')::numeric),
              v_need, case when v_need is null then null else left(nullif(trim(v_item ->> 'need_label'), ''), 40) end);
    else
      select pk.name into v_label from public.packages pk where pk.id = (v_item ->> 'package_id')::uuid and pk.is_published;
      if v_label is null then raise exception 'ไม่พบแพ็กเกจ'; end if;
      insert into public.quote_request_items (quote_id, package_id, label, qty, unit_price, need_by, need_label)
      select v_q.id, pk.id, 'แพ็กเกจ · ' || pk.name, (v_item ->> 'qty')::numeric, pk.price,
             v_need, case when v_need is null then null else left(nullif(trim(v_item ->> 'need_label'), ''), 40) end
        from public.packages pk where pk.id = (v_item ->> 'package_id')::uuid;
    end if;
    v_label := null;
  end loop;
  return v_q;
end $$;

create or replace function public.create_reservation(p_items jsonb, p_note text default null)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_r public.reservations;
  v_profile public.profiles;
  v_item jsonb;
  v_variant public.product_variants;
  v_avail numeric;
  v_days int;
  v_need date;
begin
  select * into v_profile from public.profiles where id = auth.uid() and is_active;
  if not found then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'ยังไม่มีสินค้าในรายการ';
  end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'รายการมากเกินไป'; end if;
  select reservation_days into v_days from public.stock_config where id = 1;

  -- serialize reservations so two customers cannot both take the last unit
  perform pg_advisory_xact_lock(hashtext('onessc.reservations'));

  insert into public.reservations (code, user_id, company_id, note, expires_at)
  values (public.next_doc_no('RS'), v_profile.id, public.my_company_id(), nullif(trim(p_note), ''), now() + make_interval(days => v_days))
  returning * into v_r;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if not v_item ? 'variant_id' then raise exception 'จองได้เฉพาะสินค้ารายรหัส'; end if;
    if (v_item ->> 'qty')::numeric is null or (v_item ->> 'qty')::numeric <= 0 then
      raise exception 'จำนวนต้องมากกว่า 0';
    end if;
    v_need := nullif(v_item ->> 'need_by', '')::date;
    if v_need is not null and v_need < (now() at time zone 'Asia/Bangkok')::date then
      raise exception 'กำหนดการใช้งานต้องไม่เป็นวันที่ผ่านมาแล้ว';
    end if;
    select * into v_variant from public.product_variants where id = (v_item ->> 'variant_id')::uuid and is_active;
    if not found then raise exception 'ไม่พบสินค้าบางรายการ'; end if;
    select sl.available - coalesce((select h.held from public.app_holds() h where h.sku = sl.sku), 0)
      into v_avail from public.stock_levels sl where sl.sku = v_variant.sku;
    if coalesce(v_avail, 0) < (v_item ->> 'qty')::numeric then
      raise exception 'สินค้า % คงเหลือไม่พอ (จองได้ %)', v_variant.sku, greatest(coalesce(v_avail, 0), 0);
    end if;
    insert into public.reservation_items (reservation_id, variant_id, sku, label, qty, need_by, need_label)
    select v_r.id, v_variant.id, v_variant.sku, v_variant.sku || ' · ' || p.name, (v_item ->> 'qty')::numeric,
           v_need, case when v_need is null then null else left(nullif(trim(v_item ->> 'need_label'), ''), 40) end
      from public.products p where p.id = v_variant.product_id;
  end loop;
  return v_r;
end $$;

notify pgrst, 'reload schema';
