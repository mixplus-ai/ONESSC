-- Product page "สินค้าที่เกี่ยวข้อง / แนะนำ": admin picks up to 3 products per product (in order).
-- Empty = picked automatically (same category / brand / สินค้าแนะนำ). Slots not picked are filled automatically too.
alter table public.products add column if not exists related_ids uuid[] not null default '{}';
notify pgrst, 'reload schema';
