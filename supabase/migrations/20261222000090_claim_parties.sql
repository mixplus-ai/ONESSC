-- Claims: บริษัทหลักที่ซื้อ (main buyer, picked from companies) + ผู้รับเหมาช่วง (subcontractor: a company in the
-- system or free text). Names are snapshotted on the claim so old claims keep showing them.
alter table public.claims
  add column if not exists main_company_id   uuid references public.companies(id) on delete set null,
  add column if not exists main_company_name text,
  add column if not exists subcon_company_id uuid references public.companies(id) on delete set null,
  add column if not exists subcon_name       text;
create index if not exists claims_main_company_idx on public.claims (main_company_id);
create index if not exists claims_subcon_company_idx on public.claims (subcon_company_id);

-- Picked company → name comes from companies (fresh on every write that touches these columns).
create or replace function public.claims_fill_parties()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.main_company_id is not null then
    select c.name into new.main_company_name from public.companies c where c.id = new.main_company_id;
  end if;
  if new.subcon_company_id is not null then
    select c.name into new.subcon_name from public.companies c where c.id = new.subcon_company_id;
  end if;
  new.main_company_name := nullif(trim(new.main_company_name), '');
  new.subcon_name := nullif(trim(new.subcon_name), '');
  return new;
end $$;
drop trigger if exists claims_fill_parties on public.claims;
create trigger claims_fill_parties before insert or update of main_company_id, main_company_name, subcon_company_id, subcon_name
  on public.claims for each row execute function public.claims_fill_parties();

-- Company search for the claim form. Signed-in users only; returns id + name only (no tax ID, address, phone).
-- Customers: at least 3 characters (or a full 13-digit tax ID), max 8 results. Staff/Admin: 1 character, 20 results.
create or replace function public.claim_company_search(p_q text)
returns table (id uuid, name text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_q     text := trim(coalesce(p_q, ''));
  v_staff boolean := public.is_staff_or_admin();
  v_like  text;
  v_tax   text := regexp_replace(v_q, '\D', '', 'g');
begin
  if auth.uid() is null then return; end if;
  if char_length(v_q) < (case when v_staff then 1 else 3 end) then return; end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select c.id, c.name from public.companies c
    where c.name ilike v_like or (char_length(v_tax) = 13 and c.tax_id = v_tax)
    order by (c.name ilike (substr(v_like, 2))) desc, char_length(c.name), c.name
    limit case when v_staff then 20 else 8 end;
end $$;
revoke execute on function public.claim_company_search(text) from public, anon;
grant execute on function public.claim_company_search(text) to authenticated;

-- Set both parties on a claim: the customer who submitted it (until it is closed / rejected) or Staff/Admin.
create or replace function public.set_claim_parties(p_claim uuid, p_main uuid, p_subcon_id uuid, p_subcon_name text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.claims c set
    main_company_id   = p_main,
    main_company_name = case when p_main is null then null else c.main_company_name end,
    subcon_company_id = p_subcon_id,
    subcon_name       = case when p_subcon_id is null then nullif(trim(p_subcon_name), '') else c.subcon_name end
  where c.id = p_claim
    and (public.is_staff_or_admin() or (c.user_id = auth.uid() and c.status not in ('closed', 'rejected')));
  if not found then raise exception 'ไม่พบเคลม หรือไม่มีสิทธิ์แก้ไขข้อมูลนี้'; end if;
end $$;
revoke execute on function public.set_claim_parties(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.set_claim_parties(uuid, uuid, uuid, text) to authenticated;

-- my_claims(): same as before + main_company_id/_name, subcon_company_id / subcon_name.
create or replace function public.my_claims()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', c.id, 'claim_no', c.claim_no, 'legacy_ref', c.legacy_ref, 'status', c.status,
      'product_type', c.product_type, 'model', c.model, 'brand', b.name, 'qty', c.qty,
      'company_name', c.company_name, 'contact_name', c.contact_name, 'contact_phone', c.contact_phone,
      'installer_name', c.installer_name, 'site_name', c.site_name,
      'main_company_id', c.main_company_id, 'main_company_name', c.main_company_name,
      'subcon_company_id', c.subcon_company_id, 'subcon_name', c.subcon_name, 'symptom', c.symptom,
      'details', c.details, 'reported_sns', c.reported_sns, 'returned_sns', c.returned_sns,
      'delivery_type', c.delivery_type, 'delivery_address', c.delivery_address,
      'case_id', c.case_id, 'customer_note', c.customer_note, 'claim_doc_path', c.claim_doc_path,
      'returned_at', c.returned_at, 'closed_at', c.closed_at, 'created_at', c.created_at, 'updated_at', c.updated_at,
      'ship_fee', c.ship_fee, 'ship_carrier', c.ship_carrier, 'ship_tracking', c.ship_tracking, 'ship_status', c.ship_status,
      'ship_receipt_path', c.ship_receipt_path, 'ship_slip_path', c.ship_slip_path, 'ship_note', c.ship_note,
      'ship_slip_at', c.ship_slip_at, 'ship_paid_at', c.ship_paid_at,
      'mine', c.user_id = auth.uid(),
      'handler', (select coalesce(p.full_name, 'เจ้าหน้าที่') from public.profiles p where p.id = c.assigned_to),
      'closed_by', (select coalesce(p.full_name, 'เจ้าหน้าที่') from public.profiles p where p.id = c.closed_by),
      'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'path', f.path, 'file_name', f.file_name, 'created_at', f.created_at) order by f.created_at), '[]'::jsonb)
                  from public.claim_files f where f.claim_id = c.id and f.kind in ('customer', 'claim_doc', 'ship_receipt', 'ship_slip')),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'at', e.created_at) order by e.created_at), '[]'::jsonb)
                   from public.claim_events e where e.claim_id = c.id)
    ) as x
    from public.claims c
    left join public.brands b on b.id = c.brand_id
    where c.user_id = auth.uid()
  ) s
$$;
revoke execute on function public.my_claims() from public, anon;
grant execute on function public.my_claims() to authenticated;
