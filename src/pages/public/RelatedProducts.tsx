import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NoImage, PriceTag, discountPct } from "../../components/catalog";
import { productImage, usePricing, type PriceInfo, type Product } from "../../lib/catalog";
import { supabase, supabaseConfigured } from "../../lib/supabase";
import { PRODUCT_SELECT } from "./Products";

const SLOTS = 3;

/**
 * สินค้าที่เกี่ยวข้อง / แนะนำ: 3 cards picked automatically for the product page.
 * Admin's picks (products.related_ids) come first; the rest is filled automatically:
 * same category + same brand → same category → same brand → สินค้าแนะนำ (is_featured) → the rest.
 * Products with an open SKU come first inside each group.
 */
export default function RelatedProducts({ product, className }: { product: Product; className?: string }) {
  const [list, setList] = useState<Product[]>([]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    const picked = (product.related_ids ?? []).filter((id) => id && id !== product.id).slice(0, SLOTS);
    const ors = ["is_featured.eq.true"];
    if (product.category_id) ors.push(`category_id.eq.${product.category_id}`);
    if (product.brand_id) ors.push(`brand_id.eq.${product.brand_id}`);
    const clean = (x: Product): Product => ({
      ...x,
      product_variants: (x.product_variants ?? []).filter((v) => v.is_active).sort((a, b) => a.sort - b.sort || a.sku.localeCompare(b.sku)),
    });
    Promise.all([
      // admin's own picks (สินค้า → แก้ไข → สินค้าที่เกี่ยวข้อง), kept in their order
      picked.length ? supabase.from("products").select(PRODUCT_SELECT).eq("is_published", true).in("id", picked) : Promise.resolve({ data: [] }),
      // automatic fill for the rest
      picked.length >= SLOTS
        ? Promise.resolve({ data: [] })
        : supabase
            .from("products")
            .select(PRODUCT_SELECT)
            .eq("is_published", true)
            .neq("id", product.id)
            .or(ors.join(","))
            .order("is_featured", { ascending: false })
            .order("sort")
            .order("name")
            .limit(60),
    ]).then(([mine, auto]) => {
      if (!alive) return;
      const own = ((mine.data ?? []) as Product[]).map(clean).sort((a, b) => picked.indexOf(a.id) - picked.indexOf(b.id));
      const taken = new Set(own.map((x) => x.id));
      const rows = ((auto.data ?? []) as Product[]).filter((x) => !taken.has(x.id)).map(clean);
      const score = (x: Product) => {
        const cat = !!product.category_id && x.category_id === product.category_id;
        const brand = !!product.brand_id && x.brand_id === product.brand_id;
        let s = cat && brand ? 0 : cat ? 10 : brand ? 20 : 30;
        if (!x.product_variants?.length) s += 5;
        if (!x.is_featured) s += 1;
        return s;
      };
      // stable sort keeps the query's sort/name order inside each group
      const fill = rows.map((x, i) => ({ x, i, s: score(x) })).sort((a, b) => a.s - b.s || a.i - b.i).map((r) => r.x);
      setList([...own, ...fill].slice(0, SLOTS));
    });
    return () => {
      alive = false;
    };
  }, [product.id, product.category_id, product.brand_id, (product.related_ids ?? []).join(",")]);

  const variants = useMemo(() => list.flatMap((x) => x.product_variants ?? []), [list]);
  const { price } = usePricing(variants);

  if (!list.length) return null;
  return (
    <section className={className} aria-label="สินค้าที่เกี่ยวข้อง">
      <div className="mb-3 flex items-end justify-between gap-2">
        <h2 className="text-lg font-bold text-navy-900">สินค้าที่เกี่ยวข้อง / แนะนำ</h2>
        <Link
          to={product.product_categories ? `/products?category=${product.product_categories.slug}` : product.brands ? `/products?brand=${product.brands.slug}` : "/products"}
          className="shrink-0 text-sm font-semibold text-navy-700 hover:underline"
        >
          ดูทั้งหมด
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {list.map((x) => {
          const vs = x.product_variants ?? [];
          const prices = vs.map((v) => price(v)).filter((pi) => pi.price != null);
          const lowest: PriceInfo | null = prices.length
            ? prices.reduce((a, b) => ((b.price as number) < (a.price as number) ? b : a))
            : vs.length
              ? { price: null, base: null, kind: "ask" }
              : null;
          const off = discountPct(lowest);
          const img = productImage(x);
          return (
            <Link
              key={x.id}
              to={`/products/${x.slug}`}
              className="group relative flex flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              {off > 0 && <span className="absolute top-1.5 left-1.5 z-10 rounded bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">ลด {off}%</span>}
              <span className="grid aspect-square place-items-center overflow-hidden bg-gradient-to-b from-slate-50 to-slate-100">
                {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-contain p-2 transition duration-300 group-hover:scale-105" /> : <NoImage brand={x.brands} />}
              </span>
              <span className="flex flex-1 flex-col gap-0.5 p-2 sm:p-3">
                <span className="truncate text-[10px] font-semibold tracking-wide text-sun-600 sm:text-[11px]">{x.brands?.name ?? ""}</span>
                <span className="line-clamp-2 text-xs font-semibold text-navy-900 group-hover:underline sm:text-sm">{x.name}</span>
                <span className="mt-auto pt-1 text-xs">
                  {lowest ? (
                    <>
                      {vs.length > 1 && lowest.kind !== "ask" && <span className="mr-1 text-[10px] text-slate-500">เริ่ม</span>}
                      <PriceTag info={lowest} size="sm" />
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-500">ดูรายละเอียด</span>
                  )}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
