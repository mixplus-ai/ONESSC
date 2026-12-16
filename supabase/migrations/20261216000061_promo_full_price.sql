-- Promotions & packages: optional ราคาเต็ม (full / compare-at price) set by Admin.
-- promotion_items.full_price: struck-through price next to the promo price (null = SKU's ราคาปกติ).
-- packages.full_price: struck-through price of the whole set (null = sum of the items' ราคาปกติ).
-- Additive only, safe to re-run.
alter table public.promotion_items add column if not exists full_price numeric(12, 2) check (full_price is null or full_price >= 0);
alter table public.packages        add column if not exists full_price numeric(12, 2) check (full_price is null or full_price >= 0);
notify pgrst, 'reload schema';
