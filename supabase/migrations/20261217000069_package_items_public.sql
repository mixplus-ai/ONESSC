-- Package detail page showed only some items: package_items were read, then each SKU was
-- re-read from product_variants, whose RLS hides SKUs that are inactive or whose product is
-- not published. Those items silently disappeared from "ในแพ็กเกจประกอบด้วย".
-- This function returns every item of a published package (security definer), with a flag
-- telling whether the product page can be opened.

create or replace function public.package_items_public(p_package_id uuid)
returns table (
  variant_id uuid,
  qty numeric,
  sort integer,
  sku text,
  variant_name text,
  unit text,
  base_price numeric,
  show_price boolean,
  product_id uuid,
  product_name text,
  product_slug text,
  cover_url text,
  images text[],
  brand_name text,
  is_visible boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select pi.variant_id,
         pi.qty::numeric,
         pi.sort::integer,
         v.sku,
         v.name,
         v.unit,
         v.base_price::numeric,
         coalesce(v.show_price, true),
         p.id,
         p.name,
         p.slug,
         p.cover_url,
         p.images,
         b.name,
         (v.is_active and p.is_published)
    from public.package_items pi
    join public.packages pk on pk.id = pi.package_id
    join public.product_variants v on v.id = pi.variant_id
    join public.products p on p.id = v.product_id
    left join public.brands b on b.id = p.brand_id
   where pi.package_id = p_package_id
     and (pk.is_published or public.is_staff_or_admin())
   order by pi.sort, v.sku;
$$;

revoke all on function public.package_items_public(uuid) from public;
grant execute on function public.package_items_public(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
