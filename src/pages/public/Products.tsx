import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AdSlot } from "../../components/banners";
import { PriceLocked, ProductCard, discountPct, usePriceGate } from "../../components/catalog";
import { ArrowRightIcon, BoxIcon, FileIcon, SearchIcon, ShieldIcon, TagIcon, WrenchIcon, XIcon } from "../../components/icons";
import { Empty, Loading, cx } from "../../components/ui";
import { formatBaht, productImage, usePricing, type Brand, type Category, type PriceInfo, type Product, type StockInfo } from "../../lib/catalog";
import { useRows, useSiteSettings } from "../../lib/content";
import { supabase } from "../../lib/supabase";

export const PRODUCT_SELECT = "*, brands(id, name, slug, logo_url), product_categories(id, name, slug), product_variants(*)";

const SORTS = [
  { v: "", label: "แนะนำ" },
  { v: "price_asc", label: "ราคาต่ำ → สูง" },
  { v: "price_desc", label: "ราคาสูง → ต่ำ" },
  { v: "discount", label: "ส่วนลดมากสุด" },
  { v: "new", label: "มาใหม่" },
  { v: "name", label: "ชื่อ A–Z" },
] as const;

const PAGE = 24;

type Row = Product & { lowest: PriceInfo | null; off: number; inStock: boolean; stockOne?: StockInfo };

export default function Products() {
  const [params, setParams] = useSearchParams();
  const brand = params.get("brand") ?? "";
  const category = params.get("category") ?? "";
  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "";
  const promoOnly = params.get("promo") === "1";
  const stockOnly = params.get("stock") === "1";
  const [sheet, setSheet] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const brands = useRows<Brand>(() => supabase.from("brands").select("*").eq("is_published", true).order("sort").order("name"));
  const categories = useRows<Category>(() => supabase.from("product_categories").select("*").order("sort").order("name"));
  const products = useRows<Product>(() =>
    supabase.from("products").select(PRODUCT_SELECT).eq("is_published", true).order("is_featured", { ascending: false }).order("sort").order("name"),
  );

  const all = useMemo(
    () => products.rows.map((p) => ({ ...p, product_variants: (p.product_variants ?? []).filter((v) => v.is_active).sort((a, b) => a.sort - b.sort || a.sku.localeCompare(b.sku)) })),
    [products.rows],
  );
  const variants = useMemo(() => all.flatMap((p) => p.product_variants ?? []), [all]);
  const { price, stock } = usePricing(variants);

  // price + stock per product, computed once for filters, sort and cards
  const rows: Row[] = useMemo(
    () =>
      all.map((p) => {
        const vs = p.product_variants ?? [];
        const prices = vs.map((v) => price(v)).filter((x) => x.price != null);
        const lowest: PriceInfo | null = prices.length
          ? prices.reduce((a, b) => ((b.price as number) < (a.price as number) ? b : a))
          : vs.length
            ? { price: null, base: null, kind: "ask" }
            : null;
        const inStock = vs.some((v) => ["in_stock", "low"].includes(stock.get(v.sku)?.status ?? ""));
        return { ...p, lowest, off: Math.max(0, ...vs.map((v) => discountPct(price(v)))), inStock, stockOne: vs.length === 1 ? stock.get(vs[0].sku) : undefined };
      }),
    [all, price, stock],
  );

  const needle = q.trim().toLowerCase();
  const matchQ = (p: Row) =>
    !needle ||
    [p.name, p.summary, p.brands?.name, p.product_categories?.name, ...p.tags, ...(p.product_variants ?? []).flatMap((v) => [v.sku, v.name, v.detail])]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(needle);
  const base = rows.filter((p) => matchQ(p) && (!promoOnly || p.off > 0) && (!stockOnly || p.inStock));
  const visible = useMemo(() => {
    const list = base.filter((p) => (!brand || p.brands?.slug === brand) && (!category || p.product_categories?.slug === category));
    const pr = (p: Row) => p.lowest?.price ?? null;
    const by: Record<string, (a: Row, b: Row) => number> = {
      price_asc: (a, b) => (pr(a) ?? Infinity) - (pr(b) ?? Infinity),
      price_desc: (a, b) => (pr(b) ?? -Infinity) - (pr(a) ?? -Infinity),
      discount: (a, b) => b.off - a.off,
      new: (a, b) => b.created_at.localeCompare(a.created_at),
      name: (a, b) => a.name.localeCompare(b.name, "th"),
    };
    return by[sort] ? [...list].sort(by[sort]) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, brand, category, needle, sort, promoOnly, stockOnly]);

  useEffect(() => setShown(PAGE), [brand, category, needle, sort, promoOnly, stockOnly]);

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const clearAll = () => setParams(new URLSearchParams(), { replace: true });

  // counts reflect the other active filters, like an online store
  const catCount = (id: string) => base.filter((p) => p.category_id === id && (!brand || p.brands?.slug === brand)).length;
  const brandCount = (id: string) => base.filter((p) => p.brand_id === id && (!category || p.product_categories?.slug === category)).length;
  const usedCategories = categories.rows.filter((c) => rows.some((p) => p.category_id === c.id));
  const usedBrands = brands.rows.filter((b) => rows.some((p) => p.brand_id === b.id));
  // brand picker: brands split by product type, inverters and solar panels first
  const rank = (name: string) => (/อินเวอร์เตอร์|inverter/i.test(name) ? 0 : /แผง|panel|module/i.test(name) ? 1 : 2);
  const brandGroups: BrandGroup[] = [...usedCategories]
    .sort((a, b) => rank(a.name) - rank(b.name))
    .map((c) => ({
      key: c.slug, title: c.name,
      brands: usedBrands
        .map((b) => ({ ...b, n: rows.filter((p) => p.brand_id === b.id && p.category_id === c.id).length }))
        .filter((b) => b.n > 0)
        .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.brands.length > 0);
  const noCat = usedBrands.map((b) => ({ ...b, n: rows.filter((p) => p.brand_id === b.id && !p.category_id).length })).filter((b) => b.n > 0);
  if (noCat.length) brandGroups.push({ key: "", title: "อื่น ๆ", brands: noCat });
  const activeBrand = usedBrands.find((b) => b.slug === brand);
  const deals = rows.filter((p) => p.off > 0).sort((a, b) => b.off - a.off).slice(0, 10);
  const filtering = !!(brand || category || needle || promoOnly || stockOnly);
  const activeCount = [brand, category, promoOnly, stockOnly].filter(Boolean).length;

  const pills = [
    category && { k: "category", label: usedCategories.find((c) => c.slug === category)?.name ?? category },
    brand && { k: "brand", label: usedBrands.find((b) => b.slug === brand)?.name ?? brand },
    promoOnly && { k: "promo", label: "เฉพาะโปรโมชั่น" },
    stockOnly && { k: "stock", label: "มีสินค้าพร้อมส่ง" },
    needle && { k: "q", label: `“${q}”` },
  ].filter(Boolean) as { k: string; label: string }[];

  const filters = (
    <Filters
      categories={usedCategories.map((c) => ({ key: c.slug, label: c.name, n: catCount(c.id) }))}
      brands={usedBrands.map((b) => ({ key: b.slug, label: b.name, n: brandCount(b.id), logo: b.logo_url }))}
      category={category}
      brand={brand}
      promoOnly={promoOnly}
      stockOnly={stockOnly}
      set={set}
    />
  );

  const [picker, setPicker] = useState<null | "hero" | "bar">(null);
  const pickBrand = (slug: string, cat?: string) => {
    const from = picker;
    const next = new URLSearchParams(params);
    if (slug) next.set("brand", slug); else next.delete("brand");
    // a brand picked under "อินเวอร์เตอร์" shows that brand's inverters
    if (cat !== undefined) { if (cat) next.set("category", cat); else next.delete("category"); }
    setParams(next, { replace: true });
    setPicker(null);
    // picked from the banner: bring the filtered products into view
    if (from === "hero") setTimeout(() => document.getElementById("shop-list")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <>
      <ShopHero q={q} onSearch={(v) => set("q", v)} productCount={rows.length} brandCount={usedBrands.length} onPickBrand={usedBrands.length > 1 ? () => setPicker("hero") : undefined} />
      {picker && <BrandPicker groups={brandGroups} total={rows.length} brandTotal={usedBrands.length} active={brand} activeCat={category} onPick={pickBrand} onClose={() => setPicker(null)} />}
      <AdSlot placement="products" className="mt-6" />

      <div id="shop-list" className="container-x scroll-mt-16 pb-12">
        {/* deals row: compact strip that slides to the next deal every 4 s */}
        {deals.length > 0 && !filtering && <DealsStrip deals={deals} onAll={() => set("promo", "1")} />}

        <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-2xl bg-white p-5 ring-1 ring-slate-200">{filters}</div>
          </aside>

          <div className="min-w-0">
            {/* category chips (mobile/tablet) */}
            {usedCategories.length > 0 && (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden" role="group" aria-label="เลือกหมวดหมู่">
                <Chip active={!category} onClick={() => set("category", "")}>ทั้งหมด</Chip>
                {usedCategories.map((c) => <Chip key={c.id} active={category === c.slug} onClick={() => set("category", category === c.slug ? "" : c.slug)}>{c.name}</Chip>)}
              </div>
            )}

            {/* toolbar */}
            <div className="sticky top-16 z-20 -mx-4 mt-3 flex items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 py-2.5 backdrop-blur lg:static lg:mx-0 lg:mt-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none">
              <button type="button" onClick={() => setSheet(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-navy-800 ring-1 ring-slate-200 lg:hidden">
                <FilterIcon /> ตัวกรอง{activeCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sun-500 px-1 text-[11px] text-navy-950">{activeCount}</span>}
              </button>
              <p className="hidden shrink-0 text-sm text-slate-500 sm:block">
                {products.loading ? "กำลังโหลด…" : <>พบ <b className="text-navy-900">{visible.length.toLocaleString("th-TH")}</b> รายการ</>}
              </p>
              {usedBrands.length > 1 && <BrandButton brand={activeBrand} onOpen={() => setPicker("bar")} onClear={() => set("brand", "")} />}
              <label className="ml-auto shrink-0 inline-flex items-center gap-2 text-sm text-slate-500">
                <span className="hidden sm:inline">เรียงตาม</span>
                <select value={sort} onChange={(e) => set("sort", e.target.value)} className="rounded-lg border-0 bg-white py-2 pr-8 pl-3 text-sm font-medium text-navy-800 ring-1 ring-slate-200 focus:ring-2 focus:ring-navy-500">
                  {SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                </select>
              </label>
            </div>

            {pills.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {pills.map((p) => (
                  <button key={p.k} type="button" onClick={() => set(p.k, "")} className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-3 py-1 text-xs font-medium text-navy-800 ring-1 ring-navy-100 hover:bg-navy-100">
                    {p.label} <XIcon className="h-3.5 w-3.5" />
                  </button>
                ))}
                <button type="button" onClick={clearAll} className="text-xs font-semibold text-red-600 hover:underline">ล้างทั้งหมด</button>
              </div>
            )}

            <div className="mt-4">
              {products.loading ? (
                <Loading />
              ) : visible.length ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-4">
                    {visible.slice(0, shown).map((p) => <ProductCard key={p.id} p={p} price={p.lowest} stockSummary={p.stockOne} />)}
                  </div>
                  {shown < visible.length && (
                    <div className="mt-8 text-center">
                      <p className="mb-3 text-sm text-slate-500">แสดง {shown} จาก {visible.length} รายการ</p>
                      <button type="button" onClick={() => setShown((n) => n + PAGE)} className="rounded-xl bg-white px-6 py-2.5 text-sm font-semibold text-navy-800 ring-1 ring-slate-300 hover:ring-navy-600">
                        ดูสินค้าเพิ่มเติม
                      </button>
                    </div>
                  )}
                </>
              ) : products.rows.length ? (
                <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200">
                  <SearchIcon className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 font-semibold text-navy-900">ไม่พบสินค้าที่ตรงกับเงื่อนไข</p>
                  <p className="mt-1 text-sm text-slate-500">ลองเปลี่ยนคำค้นหรือล้างตัวกรอง หรือทักเซลล์ให้ช่วยหาให้</p>
                  <button type="button" onClick={clearAll} className="mt-4 rounded-lg bg-navy-700 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-600">ล้างตัวกรอง</button>
                </div>
              ) : (
                <Empty>กำลังย้ายข้อมูลสินค้าเข้าระบบ สอบถามสินค้าได้ทาง LINE หรือแบบฟอร์มติดต่อ</Empty>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* mobile filter sheet */}
      {sheet && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="ตัวกรอง">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="ปิด" onClick={() => setSheet(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl">
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-200" />
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold text-navy-900">ตัวกรอง</h2>
              <button type="button" onClick={clearAll} className="text-sm font-semibold text-red-600">ล้าง</button>
            </div>
            {filters}
            <button type="button" onClick={() => setSheet(false)} className="mt-6 w-full rounded-xl bg-navy-700 py-3 text-sm font-semibold text-white">
              ดูสินค้า {visible.length.toLocaleString("th-TH")} รายการ
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function ShopHero({ q, onSearch, productCount, brandCount, onPickBrand }: { q: string; onSearch: (v: string) => void; productCount: number; brandCount: number; onPickBrand?: () => void }) {
  const page = useSiteSettings().pages.products;
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  // search as you type, but don't rewrite the URL on every key
  useEffect(() => {
    const t = setTimeout(() => text !== q && onSearch(text), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    // same size and type scale as the home page banner, so pages feel like one site
    <section className="relative isolate flex min-h-[62vh] items-center overflow-hidden bg-navy-950 text-white md:min-h-[640px]">
      {page.image_url ? (
        <img src={page.image_url} alt="" className="kenburns absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0" aria-hidden>
          <div className="absolute -top-24 -right-16 h-72 w-72 rounded-full bg-sun-500/25 blur-3xl" />
          <div className="absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-navy-950/90 via-navy-950/65 to-navy-950/10" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-navy-950/70 to-transparent" aria-hidden />
      <div className="container-x relative py-20">
        <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sun-300 ring-1 ring-white/20 backdrop-blur">
          <TagIcon className="h-4 w-4" /> {page.eyebrow || "ร้านค้าออนไลน์"}
        </p>
        <h1 className="mt-5 text-4xl leading-tight font-bold sm:text-6xl sm:leading-tight">{page.title || "สินค้า"}</h1>
        {page.subtitle && <p className="mt-5 max-w-xl text-lg whitespace-pre-line text-navy-100 sm:text-xl">{page.subtitle}</p>}
        <div className="mt-9 flex max-w-3xl flex-col gap-3 sm:flex-row">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(text);
          }}
        >
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="ค้นหาชื่อสินค้า รุ่น หรือรหัสสินค้า"
            className="w-full rounded-2xl border-0 bg-white py-4 pr-28 pl-12 text-base text-navy-900 shadow-lg ring-0 placeholder:text-slate-400 focus:ring-2 focus:ring-sun-400"
          />
          <button type="submit" className="absolute top-1.5 right-1.5 bottom-1.5 rounded-xl bg-sun-500 px-5 text-sm font-semibold text-navy-950 hover:bg-sun-400">ค้นหา</button>
        </form>
        {onPickBrand && (
          <button type="button" onClick={onPickBrand} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-white/10 px-6 py-4 text-base font-semibold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/20">
            <GridIcon /> ค้นหาตามแบรนด์
          </button>
        )}
        </div>
        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-100">
          {productCount > 0 && <span className="inline-flex items-center gap-1.5"><BoxIcon className="h-4 w-4 text-sun-300" /> {productCount.toLocaleString("th-TH")} สินค้า · {brandCount} แบรนด์</span>}
          <span className="inline-flex items-center gap-1.5"><ShieldIcon className="h-4 w-4 text-sun-300" /> ของแท้จากตัวแทนจำหน่าย</span>
          <span className="inline-flex items-center gap-1.5"><FileIcon className="h-4 w-4 text-sun-300" /> ขอใบเสนอราคาออนไลน์</span>
          <span className="inline-flex items-center gap-1.5"><WrenchIcon className="h-4 w-4 text-sun-300" /> บริการเคลมหลังการขาย</span>
        </div>
        <Link to="/promotions" className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-white ring-1 ring-white/20 hover:bg-white/20">
          <TagIcon className="h-4 w-4 text-sun-300" /> โปรโมชั่นและแพ็กเกจ <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

type BrandOpt = Brand & { n: number };

type BrandGroup = { key: string; title: string; brands: BrandOpt[] };

/** "ค้นหาตามแบรนด์": opens the brand picker; shows the chosen brand with a clear button. */
function BrandButton({ brand, onOpen, onClear }: { brand?: Brand; onOpen: () => void; onClear: () => void }) {
  return (
    <div className="inline-flex shrink-0 items-center overflow-hidden rounded-xl bg-navy-800 text-white shadow-sm">
      <button type="button" onClick={onOpen} className="inline-flex h-10 items-center gap-2 px-4 text-sm font-semibold hover:bg-navy-700">
        <GridIcon />
        {brand ? <>แบรนด์: {brand.logo_url ? <img src={brand.logo_url} alt={brand.name} className="h-5 max-w-20 rounded bg-white object-contain px-1" /> : brand.name}</> : "ค้นหาตามแบรนด์"}
      </button>
      {brand && <button type="button" onClick={onClear} aria-label="ล้างแบรนด์" className="grid h-10 w-9 place-items-center border-l border-white/20 hover:bg-navy-700"><XIcon className="h-4 w-4" /></button>}
    </div>
  );
}

function BrandTile({ b, on, onClick, big }: { b: BrandOpt; on: boolean; onClick: () => void; big?: boolean }) {
  return (
    <button
      type="button" onClick={onClick} title={on ? "แสดงทุกแบรนด์" : `ดูสินค้า ${b.name} (${b.n})`} aria-pressed={on}
      className={cx("group shrink-0 rounded-xl bg-white ring-1 transition hover:-translate-y-0.5 hover:shadow-md", big ? "flex flex-col items-center gap-1.5 p-3" : "grid h-11 w-28 place-items-center px-3", on ? "shadow-md ring-2 ring-navy-700" : "ring-slate-200 hover:ring-sun-400")}
    >
      <span className={cx("grid w-full place-items-center", big && "h-10")}>
        {b.logo_url
          ? <img src={b.logo_url} alt={b.name} className={cx("max-w-full object-contain transition", big ? "max-h-9" : "max-h-6", !on && "opacity-70 grayscale group-hover:opacity-100 group-hover:grayscale-0")} />
          : <span className={cx("truncate font-bold tracking-wide", big ? "text-sm" : "text-xs", on ? "text-navy-900" : "text-slate-500 group-hover:text-navy-800")}>{b.name}</span>}
      </span>
      {big && <span className="w-full truncate text-center text-xs text-slate-500">{b.name} · {b.n}</span>}
    </button>
  );
}

const GridIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
);

function BrandPicker({ groups, total, brandTotal, active, activeCat, onPick, onClose }: { groups: BrandGroup[]; total: number; brandTotal: number; active: string; activeCat: string; onPick: (slug: string, cat?: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = groups.map((g) => ({ ...g, brands: g.brands.filter((b) => b.name.toLowerCase().includes(needle)) })).filter((g) => g.brands.length);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const jump = (key: string) => document.getElementById(`bp-${key || "other"}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-navy-950/50 p-4 pt-[8vh] backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="ค้นหาตามแบรนด์">
      <div className="flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-slate-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-3 border-b border-slate-200 bg-white p-4">
          <div className="flex items-center gap-3">
            <p className="flex-1 text-lg font-bold text-navy-900">ค้นหาตามแบรนด์</p>
            <button type="button" onClick={onClose} aria-label="ปิด" className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><XIcon className="h-5 w-5" /></button>
          </div>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`พิมพ์ชื่อแบรนด์ (${brandTotal} แบรนด์)`} className="w-full rounded-xl border-0 py-2.5 pr-3 pl-9 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
          </div>
          {!needle && groups.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <button key={g.key} type="button" onClick={() => jump(g.key)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-navy-800 hover:bg-navy-50">{g.title} <span className="text-slate-400">{g.brands.length}</span></button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-6 overflow-y-auto p-4">
          {!needle && (
            <button type="button" onClick={() => onPick("", "")} className={cx("w-full rounded-xl p-3 text-sm font-semibold ring-1 transition", !active ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-navy-800 ring-slate-200 hover:ring-sun-400")}>
              ดูสินค้าทุกแบรนด์ <span className={cx("font-normal", !active ? "text-navy-200" : "text-slate-500")}>({total} สินค้า)</span>
            </button>
          )}
          {shown.map((g) => (
            <section key={g.key} id={`bp-${g.key || "other"}`} className="scroll-mt-2">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-navy-900">
                <span className="h-4 w-1 rounded-full bg-sun-500" /> {g.title} <span className="font-normal text-slate-400">{g.brands.length} แบรนด์</span>
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {g.brands.map((b) => {
                  const on = active === b.slug && activeCat === g.key;
                  return <BrandTile key={b.id} b={b} big on={on} onClick={() => onPick(on ? "" : b.slug, on ? "" : g.key)} />;
                })}
              </div>
            </section>
          ))}
          {!shown.length && <p className="py-8 text-center text-sm text-slate-500">ไม่พบแบรนด์ "{q}"</p>}
        </div>
      </div>
    </div>
  );
}

type Opt = { key: string; label: string; n: number; logo?: string | null };

function Filters({ categories, brands, category, brand, promoOnly, stockOnly, set }: { categories: Opt[]; brands: Opt[]; category: string; brand: string; promoOnly: boolean; stockOnly: boolean; set: (k: string, v: string) => void }) {
  return (
    <div className="space-y-6">
      {categories.length > 0 && (
        <FilterGroup title="หมวดหมู่">
          <OptRow active={!category} onClick={() => set("category", "")} label="ทั้งหมด" />
          {categories.map((c) => <OptRow key={c.key} active={category === c.key} onClick={() => set("category", category === c.key ? "" : c.key)} label={c.label} n={c.n} />)}
        </FilterGroup>
      )}
      {brands.length > 0 && (
        <FilterGroup title="แบรนด์">
          <OptRow active={!brand} onClick={() => set("brand", "")} label="ทุกแบรนด์" />
          {brands.map((b) => <OptRow key={b.key} active={brand === b.key} onClick={() => set("brand", brand === b.key ? "" : b.key)} label={b.label} n={b.n} logo={b.logo} />)}
        </FilterGroup>
      )}
      <FilterGroup title="ตัวเลือก">
        <Toggle on={promoOnly} onClick={() => set("promo", promoOnly ? "" : "1")} label="เฉพาะสินค้าโปรโมชั่น" />
        <Toggle on={stockOnly} onClick={() => set("stock", stockOnly ? "" : "1")} label="มีสินค้าพร้อมส่ง" />
      </FilterGroup>
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">{title}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function OptRow({ active, onClick, label, n, logo }: { active: boolean; onClick: () => void; label: string; n?: number; logo?: string | null }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition", active ? "bg-navy-700 font-semibold text-white" : "text-slate-700 hover:bg-slate-100")}
    >
      {logo && <img src={logo} alt="" className="h-4 w-auto" />}
      <span className="flex-1 truncate">{label}</span>
      {n != null && <span className={cx("text-xs", active ? "text-navy-100" : "text-slate-400")}>{n}</span>}
    </button>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-slate-700 hover:bg-slate-100">
      {label}
      <span className={cx("relative h-5 w-9 rounded-full transition", on ? "bg-sun-500" : "bg-slate-300")}>
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap ring-1 transition",
        active ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-slate-700 ring-slate-200 hover:ring-navy-600",
      )}
    >
      {children}
    </button>
  );
}

/** ดีลโปรโมชั่น: half-height strip of small deal cards, auto-sliding every 4 s (pauses on hover / touch). */
function DealsStrip({ deals, onAll }: { deals: Row[]; onAll: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || deals.length < 2) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      const el = ref.current;
      if (!el) return;
      const step = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 200;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + step + 8, behavior: "smooth" });
    }, 4000);
    return () => window.clearInterval(t);
  }, [paused, deals.length]);
  return (
    <section
      className="mt-6 overflow-hidden rounded-2xl bg-gradient-to-r from-red-600 via-red-500 to-orange-500 px-3 py-2.5 sm:px-4"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onTouchStart={() => setPaused(true)} onTouchEnd={() => setPaused(false)}
    >
      <div className="flex items-center gap-3">
        <div className="hidden shrink-0 items-center gap-2 text-white sm:flex">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/20"><TagIcon className="h-4 w-4" /></span>
          <div className="leading-tight">
            <h2 className="text-sm font-bold">ดีลโปรโมชั่น</h2>
            <p className="text-[11px] text-white/80">ลดสูงสุด {deals[0].off}%</p>
          </div>
        </div>
        <div ref={ref} className="no-scrollbar flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto scroll-smooth">
          {deals.map((p) => <DealCard key={p.id} p={p} />)}
        </div>
        <button type="button" onClick={onAll} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">
          <span className="sm:hidden">ดีล</span><span className="hidden sm:inline">ดูทั้งหมด</span> <ArrowRightIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}

function DealCard({ p }: { p: Row }) {
  const gate = usePriceGate();
  const img = productImage(p);
  return (
    <Link to={`/products/${p.slug}`} className="flex w-56 shrink-0 snap-start items-center gap-2 rounded-xl bg-white p-1.5 pr-2.5 shadow-sm transition hover:shadow-md sm:w-64">
      <span className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-50">
        {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-contain p-1" /> : <BoxIcon className="h-6 w-6 text-slate-300" />}
        {p.off > 0 && <span className="absolute top-0 left-0 rounded-br-md bg-red-500 px-1 text-[10px] font-bold text-white">-{p.off}%</span>}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[10px] font-semibold tracking-wide text-sun-600">{p.brands?.name ?? ""}</span>
        <span className="block truncate text-xs font-semibold text-navy-900">{p.name}</span>
        {gate !== "ok" && <span className="mt-0.5 block"><PriceLocked gate={gate} size="sm" /></span>}
        {p.lowest?.price != null && (
          <span className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-sm font-bold text-red-600">{formatBaht(p.lowest.price)}</span>
            {p.lowest.base != null && p.lowest.base > p.lowest.price && <span className="text-[11px] text-slate-400 line-through">{formatBaht(p.lowest.base)}</span>}
          </span>
        )}
      </span>
    </Link>
  );
}
