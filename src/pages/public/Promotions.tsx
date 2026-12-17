import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AdSlot, PageBanner } from "../../components/banners";
import { AddToList, PackagePrice, PriceTag, StockBadge } from "../../components/catalog";
import { BoxIcon } from "../../components/icons";
import { Empty, Loading } from "../../components/ui";
import { formatDate, formatQty, packageFullPrice, productImage, usePricing, type Package, type Product, type Promotion, type Variant } from "../../lib/catalog";
import { useRows } from "../../lib/content";
import { supabase, supabaseConfigured } from "../../lib/supabase";

type VariantWithProduct = Variant & { products: Pick<Product, "id" | "name" | "slug" | "cover_url" | "images"> & { brands?: { id: string; name: string; logo_url: string | null } | null } };
const VARIANT_SELECT = "*, products!inner(id, name, slug, cover_url, images, is_published, brands(id, name, logo_url))";

type Brandish = { id: string; name: string; logo_url: string | null };
type PkgItem = { product_variants?: { products?: { brands?: Brandish | null } | null } | null };
/** Promotion items split by brand (A–Z, no brand last). */
function byBrand<T>(items: T[], brandOf: (i: T) => Brandish | null | undefined) {
  const m = new Map<string, { brand: Brandish | null; items: T[] }>();
  for (const i of items) {
    const b = brandOf(i) ?? null;
    const k = b?.id ?? "-";
    if (!m.has(k)) m.set(k, { brand: b, items: [] });
    m.get(k)!.items.push(i);
  }
  return [...m.values()].sort((a, b) => (!a.brand ? 1 : !b.brand ? -1 : a.brand.name.localeCompare(b.brand.name)));
}

function period(x: { starts_at: string | null; ends_at: string | null }) {
  if (!x.starts_at && !x.ends_at) return null;
  if (!x.ends_at) return `ตั้งแต่ ${formatDate(x.starts_at)}`;
  return `${x.starts_at ? formatDate(x.starts_at) + " – " : "ถึง "}${formatDate(x.ends_at)}`;
}

export default function Promotions() {
  const promos = useRows<Promotion>(() => supabase.from("promotions").select("*, promotion_items(*)").eq("is_published", true).order("sort").order("created_at", { ascending: false }));
  const packages = useRows<Package>(() => supabase.from("packages").select("*, package_items(variant_id, qty, sort, product_variants(base_price, show_price, products(brands(id, name, logo_url))))").eq("is_published", true).order("sort").order("name"));
  const variantIds = useMemo(() => [...new Set(promos.rows.flatMap((p) => (p.promotion_items ?? []).map((i) => i.variant_id)))], [promos.rows]);
  const variants = useRows<VariantWithProduct>(
    () => (variantIds.length ? supabase.from("product_variants").select(VARIANT_SELECT).in("id", variantIds) : Promise.resolve({ data: [], error: null })),
    [variantIds.join(",")],
  );
  const byId = useMemo(() => new Map(variants.rows.map((v) => [v.id, v])), [variants.rows]);
  const { price, stock } = usePricing(variants.rows);
  const [brand, setBrand] = useState("");
  const allBrands = useMemo(() => {
    const m = new Map<string, Brandish>();
    for (const v of variants.rows) if (v.products.brands) m.set(v.products.brands.id, v.products.brands);
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [variants.rows]);
  // a package belongs to every brand among its items (items of unpublished products come back without a brand)
  const pkgBrands = (pk: Package) => {
    const m = new Map<string, Brandish>();
    for (const i of (pk.package_items ?? []) as PkgItem[]) { const b = i.product_variants?.products?.brands; if (b) m.set(b.id, b); }
    return [...m.values()];
  };
  const packageBrands = useMemo(() => {
    const m = new Map<string, Brandish>();
    for (const pk of packages.rows) for (const b of pkgBrands(pk)) m.set(b.id, b);
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [packages.rows]);
  const [pkgBrand, setPkgBrand] = useState("");
  const shownPackages = pkgBrand ? packages.rows.filter((pk) => pkgBrands(pk).some((b) => b.id === pkgBrand)) : packages.rows;
  const shownPromos = brand ? promos.rows.filter((pr) => (pr.promotion_items ?? []).some((it) => byId.get(it.variant_id)?.products.brands?.id === brand)) : promos.rows;

  const renderPromo = (pr: Promotion) => (
    <section key={pr.id} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              {pr.banner_url && <img src={pr.banner_url} alt="" className="max-h-72 w-full object-cover" />}
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-bold text-navy-900">{pr.title}</h2>
                  {period(pr) && <span className="text-sm font-medium text-red-600">{period(pr)}</span>}
                </div>
                {pr.description && <p className="mt-2 whitespace-pre-line text-slate-600">{pr.description}</p>}
                <div className="mt-5 space-y-5">
                  {byBrand((pr.promotion_items ?? []).filter((it) => !brand || byId.get(it.variant_id)?.products.brands?.id === brand), (it) => byId.get(it.variant_id)?.products.brands).map((g) => (
                    <div key={g.brand?.id ?? "-"}>
                      <h3 className="mb-2 flex items-center gap-2 border-b border-slate-100 pb-1.5 text-sm font-bold tracking-wide text-sun-600">
                        {g.brand?.logo_url && <img src={g.brand.logo_url} alt="" className="h-5 w-auto max-w-14 object-contain" />}
                        {g.brand?.name ?? "อื่น ๆ"}
                        <span className="font-normal text-slate-400">· {g.items.length} รายการ</span>
                      </h3>
                      <div className="grid gap-3 md:grid-cols-2">
                        {g.items.map((it) => {
                          const v = byId.get(it.variant_id);
                          if (!v) return null;
                          return (
                            <div key={it.variant_id} className="flex gap-3 rounded-xl p-3 ring-1 ring-slate-200">
                              <Link to={`/products/${v.products.slug}`} className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
                                {productImage(v.products) ? <img src={productImage(v.products)} alt="" className="h-full w-full object-contain p-1" /> : <BoxIcon className="text-slate-300" />}
                              </Link>
                              <div className="min-w-0 flex-1">
                                <Link to={`/products/${v.products.slug}`} className="font-semibold text-navy-900 hover:underline">{v.products.name}</Link>
                                <p className="font-mono text-xs text-slate-500">{v.sku}{v.name !== v.sku && ` · ${v.name}`}</p>
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <PriceTag info={it.full_price != null ? { ...price(v), base: Number(it.full_price) } : price(v)} size="sm" unit={v.unit} />
                                  <StockBadge info={stock.get(v.sku)} />
                                </div>
                                <div className="mt-2">
                                  <AddToList compact line={{ kind: "variant", id: v.id, label: v.products.name, sku: v.sku, detail: v.name !== v.sku ? v.name : undefined, image: productImage(v.products), href: `/products/${v.products.slug}` }} />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>);

  return (
    <>
      <PageBanner page="promotions" />
      <AdSlot placement="promotions" className="mt-6" />
      <div className="container-x pt-2 pb-10">

      {promos.loading ? (
        <Loading />
      ) : (
        <div className="mt-8 space-y-10">
          {allBrands.length > 1 && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="เลือกแบรนด์">
              <BrandChip on={!brand} onClick={() => setBrand("")}>ทุกแบรนด์</BrandChip>
              {allBrands.map((b) => (
                <BrandChip key={b.id} on={brand === b.id} onClick={() => setBrand(brand === b.id ? "" : b.id)}>
                  {b.logo_url && <img src={b.logo_url} alt="" className="h-4 w-auto max-w-10 object-contain" />}{b.name}
                </BrandChip>
              ))}
            </div>
          )}
          {shownPromos.filter((pr) => !pr.is_clearance).map(renderPromo)}

          <section>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <h2 className="text-2xl font-bold text-navy-900">แพ็กเกจ</h2>
              {packageBrands.length > 0 && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto" role="group" aria-label="เลือกแบรนด์ของแพ็กเกจ">
                  <BrandChip on={!pkgBrand} onClick={() => setPkgBrand("")}>ทั้งหมด</BrandChip>
                  {packageBrands.map((b) => (
                    <BrandChip key={b.id} on={pkgBrand === b.id} onClick={() => setPkgBrand(pkgBrand === b.id ? "" : b.id)}>
                      {b.logo_url ? <img src={b.logo_url} alt={b.name} title={b.name} className="h-6 w-auto max-w-20 object-contain" /> : b.name}
                    </BrandChip>
                  ))}
                </div>
              )}
            </div>
            {packages.loading ? (
              <Loading />
            ) : packages.rows.length ? (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                {shownPackages.map((pk) => (
                  <Link key={pk.id} to={`/packages/${pk.slug}`} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:shadow-md">
                    <div className="grid aspect-[16/9] place-items-center bg-slate-100">
                      {pk.cover_url ? <img src={pk.cover_url} alt="" className="h-full w-full object-cover" /> : <BoxIcon className="h-10 w-10 text-slate-300" />}
                    </div>
                    <div className="flex flex-1 flex-col p-3 sm:p-4">
                      <div className="flex items-center justify-between gap-2">
                        {pk.code ? <p className="truncate font-mono text-xs text-slate-500">{pk.code}</p> : <span />}
                        {pkgBrands(pk).map((b) => (
                          b.logo_url ? <img key={b.id} src={b.logo_url} alt={b.name} title={b.name} className="h-4 w-auto max-w-14 shrink-0 object-contain" /> : <span key={b.id} className="shrink-0 text-xs font-bold text-sun-600">{b.name}</span>
                        ))}
                      </div>
                      <h3 className="mt-0.5 line-clamp-2 text-sm font-semibold text-navy-900 sm:text-base">{pk.name}</h3>
                      {pk.summary && <p className="mt-1 line-clamp-2 text-xs text-slate-500 sm:text-sm">{pk.summary}</p>}
                      <div className="mt-auto pt-3">
                        <PackagePrice price={pk.price} full={pk.full_price != null ? Number(pk.full_price) : packageFullPrice((pk.package_items ?? []).map((i) => ({ qty: i.qty, base_price: i.product_variants?.base_price, show_price: i.product_variants?.show_price })))} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-4"><Empty>ยังไม่มีแพ็กเกจในขณะนี้</Empty></div>
            )}
          </section>

          {shownPromos.some((pr) => pr.is_clearance) && (
            <section>
              <h2 className="flex items-center gap-3 text-2xl font-extrabold tracking-wide text-red-600">
                <span className="rounded-lg bg-red-600 px-3 py-1 text-white">CLEARANCE SALE</span>
                <span className="text-sm font-medium text-slate-500">สินค้าราคาพิเศษ จำนวนจำกัด</span>
              </h2>
              <div className="mt-4 space-y-10">{shownPromos.filter((pr) => pr.is_clearance).map(renderPromo)}</div>
            </section>
          )}

          {!promos.rows.length && <Empty>ยังไม่มีโปรโมชั่นในขณะนี้ ติดตามข่าวสารได้ทาง LINE</Empty>}
        </div>
      )}
    </div>
    </>
  );
}

export function PackageDetail() {
  const { slug } = useParams();
  const [pk, setPk] = useState<Package | null>(null);
  const [items, setItems] = useState<PackageLine[]>([]);
  const [loading, setLoading] = useState(supabaseConfigured);

  useEffect(() => {
    if (!supabaseConfigured) return;
    (async () => {
      const { data } = await supabase.from("packages").select("*, package_items(variant_id, qty, sort)").eq("slug", slug ?? "").maybeSingle();
      const p = data as Package | null;
      setPk(p);
      if (p) setItems(await loadPackageLines(p));
      setLoading(false);
    })();
  }, [slug]);

  const { stock } = usePricing(items);
  // full price of the items bought one by one, to show the saving (only when every item has a price)
  const sumBase = pk?.full_price != null ? Number(pk.full_price) : packageFullPrice(items);

  if (loading) return <Loading />;
  if (!pk) return <div className="container-x py-20 text-center text-slate-500">ไม่พบแพ็กเกจนี้</div>;
  return (
    <div className="container-x py-10">
      <nav className="mb-6 text-sm text-slate-500"><Link to="/promotions" className="hover:text-navy-700">โปรโมชั่นและแพ็กเกจ</Link> / <span className="text-slate-700">{pk.name}</span></nav>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="grid aspect-[16/10] place-items-center overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {pk.cover_url ? <img src={pk.cover_url} alt={pk.name} className="h-full w-full object-cover" /> : <BoxIcon className="h-16 w-16 text-slate-300" />}
        </div>
        <div>
          {pk.code && <p className="font-mono text-sm text-slate-500">รหัส {pk.code}</p>}
          <h1 className="text-3xl font-bold text-navy-900">{pk.name}</h1>
          {period(pk) && <p className="mt-1 text-sm font-medium text-red-600">{period(pk)}</p>}
          {pk.summary && <p className="mt-3 text-slate-600">{pk.summary}</p>}
          <div className="mt-4"><PackagePrice price={pk.price} full={sumBase} size="lg" /></div>
          <p className="mt-1 text-sm text-slate-500">ราคาเดียวทั้งชุด</p>
          <div className="mt-4">
            <AddToList line={{ kind: "package", id: pk.id, label: `แพ็กเกจ ${pk.name}`, sku: pk.code ?? undefined, image: pk.cover_url ?? undefined, href: `/packages/${pk.slug}` }} />
          </div>
          <h2 className="mt-8 text-sm font-semibold text-slate-700">ในแพ็กเกจประกอบด้วย</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {items.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  {v.visible ? (
                    <Link to={`/products/${v.slug}`} className="font-medium text-navy-900 hover:underline">{v.name}</Link>
                  ) : (
                    <span className="font-medium text-navy-900">{v.name}</span>
                  )}
                  <p className="font-mono text-xs text-slate-500">{v.sku}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StockBadge info={stock.get(v.sku)} />
                  <span className="font-semibold">× {formatQty(v.qty)} {v.unit}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {pk.description && <p className="mt-10 whitespace-pre-line text-slate-700">{pk.description}</p>}
    </div>
  );
}

/** One row of "ในแพ็กเกจประกอบด้วย". visible = the product page can be opened (published product, active SKU). */
type PackageLine = { id: string; sku: string; name: string; slug: string; unit: string; qty: number; base_price: number | null; show_price: boolean; visible: boolean };

type PackageItemRow = { variant_id: string; qty: number | string; sku: string; variant_name: string | null; unit: string; base_price: number | null; show_price: boolean; product_name: string; product_slug: string; is_visible: boolean };

/**
 * Every item of a package. package_items_public (migration 69) also returns items whose product is
 * unpublished or whose SKU is inactive — reading product_variants directly hides those by RLS, which
 * made items disappear from the package page. Falls back to the direct read if the function is missing.
 */
async function loadPackageLines(p: Package): Promise<PackageLine[]> {
  const { data, error } = await supabase.rpc("package_items_public", { p_package_id: p.id });
  if (!error && Array.isArray(data)) {
    return (data as PackageItemRow[]).map((r) => ({
      id: r.variant_id, sku: r.sku, name: r.product_name, slug: r.product_slug, unit: r.unit, qty: Number(r.qty),
      base_price: r.base_price, show_price: r.show_price, visible: r.is_visible,
    }));
  }
  const ids = (p.package_items ?? []).map((i) => i.variant_id);
  if (!ids.length) return [];
  const { data: vs } = await supabase.from("product_variants").select(VARIANT_SELECT).in("id", ids);
  const m = new Map(((vs ?? []) as VariantWithProduct[]).map((v) => [v.id, v]));
  return [...(p.package_items ?? [])]
    .sort((a, b) => a.sort - b.sort)
    .flatMap((i) => {
      const v = m.get(i.variant_id);
      return v ? [{ id: v.id, sku: v.sku, name: v.products.name, slug: v.products.slug, unit: v.unit, qty: Number(i.qty), base_price: v.base_price, show_price: v.show_price !== false, visible: true }] : [];
    });
}

function BrandChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition ${on ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-navy-800 ring-slate-200 hover:bg-slate-50"}`}>
      {children}
    </button>
  );
}
