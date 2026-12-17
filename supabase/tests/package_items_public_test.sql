-- package_items_public returns every item of a published package, including items whose
-- product is unpublished (RLS hides those from a direct product_variants read).
\set ON_ERROR_STOP on
begin;
insert into public.products (id, name, slug, is_published) values
  ('20000000-0000-0000-0000-000000000001', 'Inverter', 'inv', true),
  ('20000000-0000-0000-0000-000000000002', 'Battery', 'bat', false);
insert into public.product_variants (id, product_id, sku, name, base_price) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'INV-1', 'inv', 100),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'BAT-1', 'bat', 50);
insert into public.packages (id, name, slug, is_published) values
  ('40000000-0000-0000-0000-000000000001', 'Pkg', 'pkg', true),
  ('40000000-0000-0000-0000-000000000002', 'Draft', 'draft', false);
insert into public.package_items (package_id, variant_id, qty, sort) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 1, 0),
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 2, 1),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 1, 0);

set local role anon;
do $$ begin
  assert (select count(*) from public.product_variants where id = '30000000-0000-0000-0000-000000000002') = 0, 'RLS hides unpublished SKU';
  assert (select count(*) from public.package_items_public('40000000-0000-0000-0000-000000000001')) = 2, 'both items returned';
  assert (select is_visible from public.package_items_public('40000000-0000-0000-0000-000000000001') where sku = 'BAT-1') = false, 'hidden flag';
  assert (select qty from public.package_items_public('40000000-0000-0000-0000-000000000001') where sku = 'BAT-1') = 2, 'qty';
  assert (select count(*) from public.package_items_public('40000000-0000-0000-0000-000000000002')) = 0, 'draft package hidden';
end $$;
rollback;
\echo ALL PACKAGE ITEMS PUBLIC TESTS PASSED
