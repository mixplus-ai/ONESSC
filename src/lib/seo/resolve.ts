// Builds the SEO page model for any public URL from the live database, through the PUBLIC (anon) REST API.
// Used by the Netlify edge (what crawlers get) and by the SEO Center (preview / analyzer), so both always agree,
// and anything RLS hides from anonymous visitors (dealer prices, customers, claims, drafts) can never appear here.
// Data comes from the existing tables only: products, brands, categories, packages, promotions, courses,
// portfolio, site_settings, builder pages; the seo_* tables add overrides, Q&A, experts and references.
import {
  absUrl, applyTemplate, breadcrumbLd, clean, crumbsHtml, escapeHtml, faqHtml, faqLd, fmtMonths, formatThb, isoDate,
  isPrivatePath, itemListLd, linksHtml, normalizeConfig, normalizeEntity, organizationLd, paragraphs, personLd, prune,
  specsHtml, stripHtml, truncate, websiteLd,
  type CompanyInfo, type Crumb, type ExpertLite, type Faq, type PageModel, type SeoConfig, type SeoEntity, type SeoOverride, type SitemapUrl,
} from "./core.ts";
import { blockStructured, loadBlockData, pageHeadings, seoBlockHtml, seoNodes, type BlockData, type SeoKind } from "./blocks.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
/** PostgREST GET relative to /rest/v1/, e.g. "products?select=id&slug=eq.x". Must return [] on failure. */
export type Fetcher = (query: string) => Promise<Row[]>;

export interface SiteCtx {
  cfg: SeoConfig;
  entity: SeoEntity;
  company: CompanyInfo;
  siteUrl: string;
  siteName: string;
  pages: Record<string, { eyebrow?: string; title?: string; subtitle?: string; image_url?: string }>;
  hero: Row;
  about: Row;
  loadedAt: number;
}

const enc = encodeURIComponent;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Bangkok date

export async function loadSiteCtx(f: Fetcher, origin: string): Promise<SiteCtx> {
  const rows = await f("site_settings?select=key,value&key=in.(company,seo_config,seo_entity,pages,hero,about)");
  const get = (k: string) => (rows.find((r) => r.key === k)?.value ?? {}) as Row;
  const cfg = normalizeConfig(get("seo_config"));
  const entity = normalizeEntity(get("seo_entity"));
  const company = { name_th: "SSC", name_en: "SSC", ...get("company") } as CompanyInfo;
  const siteUrl = (clean(cfg.site_url) || origin).replace(/\/+$/, "");
  return {
    cfg, entity, company, siteUrl,
    siteName: clean(entity.brand_name) || clean(company.name_en) || clean(company.name_th),
    pages: get("pages") as SiteCtx["pages"], hero: get("hero"), about: get("about"), loadedAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// Static routes of the React app
// ---------------------------------------------------------------------------
interface StaticRoute { name: string; key?: string; type: string; kind: string; changefreq: string; priority: number; desc: string }
export const STATIC_ROUTES: Record<string, StaticRoute> = {
  "/": { name: "หน้าแรก", type: "WebPage", kind: "home", changefreq: "daily", priority: 1, desc: "" },
  "/about": { name: "เกี่ยวกับเรา", key: "about", type: "AboutPage", kind: "about", changefreq: "monthly", priority: 0.8, desc: "" },
  "/products": { name: "สินค้า", key: "products", type: "CollectionPage", kind: "products", changefreq: "daily", priority: 0.9, desc: "" },
  "/promotions": { name: "โปรโมชั่นและแพ็กเกจ", key: "promotions", type: "CollectionPage", kind: "promotions", changefreq: "daily", priority: 0.8, desc: "" },
  "/training": { name: "อบรมและกิจกรรม", key: "training", type: "CollectionPage", kind: "training", changefreq: "weekly", priority: 0.7, desc: "" },
  "/portfolio": { name: "ผลงาน", key: "portfolio", type: "CollectionPage", kind: "portfolio", changefreq: "weekly", priority: 0.7, desc: "" },
  "/team": { name: "ทีมงาน", key: "team", type: "WebPage", kind: "team", changefreq: "monthly", priority: 0.5, desc: "" },
  "/contact": { name: "ติดต่อเรา", key: "contact", type: "ContactPage", kind: "contact", changefreq: "monthly", priority: 0.7, desc: "" },
  "/peoples-solar": { name: "โซลาร์ภาคประชาชน รัฐสนับสนุนสูงสุด 75,000 บาท", type: "WebPage", kind: "page", changefreq: "weekly", priority: 0.8, desc: "โครงการโซลาร์ภาคประชาชน ติดตั้งโซลาร์ 3–10 kWp รับเงินสนับสนุนจากรัฐตามที่จ่ายจริงสูงสุด 75,000 บาท คุณสมบัติ ขั้นตอนลงทะเบียนกับ MEA/PEA กำหนดเวลา และโปรโมชั่น 4 แบรนด์จาก SSC" },
  "/claims": { name: "แจ้งเคลมสินค้า", key: "claims", type: "WebPage", kind: "claims", changefreq: "monthly", priority: 0.5, desc: "" },
  "/privacy": { name: "นโยบายความเป็นส่วนตัว", type: "WebPage", kind: "legal", changefreq: "yearly", priority: 0.2, desc: "นโยบายความเป็นส่วนตัวตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562" },
  "/cookies": { name: "นโยบายคุกกี้", type: "WebPage", kind: "legal", changefreq: "yearly", priority: 0.2, desc: "คุกกี้ที่เว็บไซต์ใช้และวิธีตั้งค่าความยินยอม" },
  "/terms": { name: "ข้อกำหนดการใช้งาน", type: "WebPage", kind: "legal", changefreq: "yearly", priority: 0.2, desc: "ข้อกำหนดและเงื่อนไขการใช้งานเว็บไซต์" },
};
const NAV = ["/", "/about", "/products", "/promotions", "/training", "/portfolio", "/claims", "/contact"];

// ---------------------------------------------------------------------------
// Draft = what a route builder fills in; finish() applies overrides and computes the rest
// ---------------------------------------------------------------------------
interface Draft {
  path: string;
  kind: string;
  status?: number;
  pageType: string;          // WebPage / CollectionPage / AboutPage / ContactPage / ItemPage
  title: string;
  description: string;
  h1: string;
  image?: string;
  imageAlt?: string;
  ogType?: string;
  crumbs: Crumb[];
  ld: Row[];                 // main entity JSON-LD (Product, Course, …)
  article: string;           // semantic HTML of the main content (without h1 / crumbs / faq)
  faqs?: Faq[];
  inlineFaqs?: Faq[];        // FAQ already visible inside the article (builder FAQ blocks): JSON-LD only, no extra HTML
  lastmod?: string;
  index?: boolean;
  facts?: Partial<PageModel["facts"]>;
}

const OV_COLS = "path,title,description,primary_keyword,keywords,canonical_url,robots_index,robots_follow,og_title,og_description,og_image,image_alt,breadcrumb_label,hreflang,in_sitemap,sitemap_priority,sitemap_changefreq,author_id,reviewer_id,reviewed_at,updated_at";
export async function override(f: Fetcher, path: string): Promise<SeoOverride | null> {
  const r = await f(`seo_pages?select=${OV_COLS}&path=eq.${enc(path)}`);
  return (r[0] as SeoOverride) ?? null;
}
export async function qaFor(f: Fetcher, path: string, productId?: string): Promise<Faq[]> {
  const base = "seo_qa?select=id,question,short_answer,detailed_answer,sort&status=eq.published&order=sort,created_at";
  const [a, b] = await Promise.all([
    f(`${base}&page_paths=cs.${enc(`{"${path}"}`)}`),
    productId ? f(`${base}&product_ids=cs.${enc(`{${productId}}`)}`) : Promise.resolve([]),
  ]);
  const seen = new Set<string>();
  return [...a, ...b].filter((q) => !seen.has(q.id) && seen.add(q.id)).map((q) => ({ q: q.question, a: q.detailed_answer ? `${q.short_answer}\n\n${q.detailed_answer}` : q.short_answer }));
}
export async function experts(f: Fetcher, ids: (string | null | undefined)[]): Promise<Map<string, ExpertLite>> {
  const list = ids.filter((x): x is string => !!x && UUID.test(x));
  if (!list.length) return new Map();
  const r = await f(`seo_experts?select=id,full_name,full_name_en,job_title,bio,expertise,credentials,photo_url,same_as&id=in.(${list.join(",")})`);
  return new Map(r.map((e) => [e.id, e as ExpertLite]));
}

function finish(ctx: SiteCtx, d: Draft, ov: SeoOverride | null, people: Map<string, ExpertLite>, search: URLSearchParams | null): PageModel {
  const { cfg, siteUrl, siteName } = ctx;
  const title = clean(ov?.title) || d.title;
  const description = truncate(clean(ov?.description) || d.description || clean(cfg.default_description) || clean(ctx.entity.description_th), 300);
  const canonical = ov?.canonical_url ? absUrl(ov.canonical_url, siteUrl) : absUrl(d.path, siteUrl);
  const crumbs = d.crumbs.map((c, i) => (i === d.crumbs.length - 1 && clean(ov?.breadcrumb_label) ? { ...c, name: clean(ov!.breadcrumb_label) } : c));
  const faqs = d.faqs ?? [];
  const image = absUrl(clean(ov?.og_image) || d.image || cfg.default_og_image || ctx.company.logo_url || "", siteUrl);
  const imageAlt = clean(ov?.image_alt) || clean(d.imageAlt) || clean(d.h1);
  const reviewedAt = isoDate(ov?.reviewed_at) ?? undefined;
  const lastmod = [d.lastmod, ov?.updated_at, ov?.reviewed_at].filter(Boolean).map(String).sort().pop();
  const author = ov?.author_id ? people.get(ov.author_id) : undefined;
  const reviewer = ov?.reviewer_id ? people.get(ov.reviewer_id) : undefined;
  // a search-result / filtered listing isn't a page of its own
  const noisy = !!search && ["q", "sort", "promo", "stock", "page"].some((k) => search.has(k));
  const index = (d.status ?? 200) === 200 && d.index !== false && ov?.robots_index !== false && !noisy;

  const page = prune({
    "@context": "https://schema.org",
    "@type": d.pageType,
    "@id": canonical + "#webpage",
    url: canonical,
    name: title,
    description,
    inLanguage: "th-TH",
    isPartOf: { "@id": `${siteUrl}/#website` },
    primaryImageOfPage: image ? { "@type": "ImageObject", url: image, caption: imageAlt || undefined } : undefined,
    dateModified: lastmod,
    lastReviewed: reviewedAt,
    author: author ? personLd(author, siteUrl) : undefined,
    reviewedBy: reviewer ? personLd(reviewer, siteUrl) : undefined,
    about: d.kind === "about" || d.kind === "contact" || d.kind === "home" ? { "@id": `${siteUrl}/#organization` } : undefined,
  });
  const jsonLd = [page, ...d.ld, breadcrumbLd(crumbs, siteUrl), faqLd([...(d.inlineFaqs ?? []), ...faqs])].filter(Boolean) as Row[];

  const byline = [
    author ? `<p>เขียนโดย ${escapeHtml(author.full_name)}${author.job_title ? ` (${escapeHtml(author.job_title)})` : ""}</p>` : "",
    reviewer ? `<p>ตรวจสอบข้อมูลโดย ${escapeHtml(reviewer.full_name)}${reviewer.job_title ? ` (${escapeHtml(reviewer.job_title)})` : ""}</p>` : "",
    reviewedAt ? `<p>ตรวจสอบข้อมูลล่าสุด <time datetime="${reviewedAt}">${reviewedAt}</time></p>` : "",
  ].join("");
  const main = `${crumbsHtml(crumbs)}<article><h1>${escapeHtml(d.h1)}</h1>${d.article}${byline}${faqHtml(faqs)}</article>`;
  const c = ctx.company;
  const bodyHtml = [
    `<header><a href="/">${escapeHtml(siteName)}</a><nav aria-label="เมนูหลัก"><ul>${NAV.map((p) => `<li><a href="${p}">${escapeHtml(STATIC_ROUTES[p].name)}</a></li>`).join("")}</ul></nav></header>`,
    `<main>${main}</main>`,
    `<footer><p>${escapeHtml(clean(c.legal_name_th) || clean(c.name_th))}</p>${clean(c.address) ? `<address>${escapeHtml(c.address)}${c.phone ? ` · โทร ${escapeHtml(c.phone)}` : ""}${c.email ? ` · ${escapeHtml(c.email)}` : ""}</address>` : ""}<p><a href="/privacy">นโยบายความเป็นส่วนตัว</a> · <a href="/cookies">นโยบายคุกกี้</a> · <a href="/terms">ข้อกำหนดการใช้งาน</a></p></footer>`,
  ].join("");

  const text = stripHtml(d.article + faqs.map((x) => x.q + x.a).join(" "));
  const links = (d.article.match(/href="\//g) ?? []).length;
  const hreflang = [{ lang: "th", href: canonical }, ...(ov?.hreflang ?? []).filter((h) => h?.lang && h?.href).map((h) => ({ lang: h.lang, href: absUrl(h.href, siteUrl) })), { lang: "x-default", href: canonical }];

  return {
    path: d.path,
    status: d.status ?? 200,
    kind: d.kind,
    title,
    fullTitle: applyTemplate(title, cfg, siteName),
    description,
    h1: d.h1,
    canonical,
    index,
    follow: ov?.robots_follow !== false,
    ogType: d.ogType ?? "website",
    ogTitle: clean(ov?.og_title) || title,
    ogDescription: clean(ov?.og_description) || description,
    ogImage: image,
    imageAlt,
    crumbs,
    hreflang,
    jsonLd,
    bodyHtml,
    lastmod,
    reviewedAt,
    primaryKeyword: clean(ov?.primary_keyword) || undefined,
    keywords: ov?.keywords ?? [],
    faqs,
    facts: {
      specs: 0, references: 0, datasheet: false, warranty: false, brand: false, model: false, summary: false, images: image ? 1 : 0,
      ...d.facts,
      author: !!(author || reviewer),
      internalLinks: links,
      textLength: text.length,
    },
  };
}

const home: Crumb = { name: "หน้าแรก", path: "/" };
const pageText = (ctx: SiteCtx, key: string | undefined, fallbackTitle: string) => {
  const p = (key && ctx.pages?.[key]) || {};
  return { title: clean(p.title) || fallbackTitle, subtitle: clean(p.subtitle), image: clean(p.image_url) };
};

// ---------------------------------------------------------------------------
// Route builders
// ---------------------------------------------------------------------------
async function productPage(f: Fetcher, ctx: SiteCtx, slug: string): Promise<Draft | null> {
  if (!SLUG.test(slug)) return null;
  const sel = "id,name,slug,summary,description,specs,tags,cover_url,images,datasheet_url,manual_url,video_url,warranty_months,perf_warranty_months,updated_at,brand_id,category_id,brands(name,slug,logo_url),product_categories(name,slug),product_variants(id,sku,name,detail,specs,base_price,show_price,special_price,special_ends_at,warranty_months,perf_warranty_months,sort)";
  const [p] = await f(`products?select=${sel}&slug=eq.${slug}&is_published=eq.true`);
  if (!p) return null;
  const variants = ((p.product_variants ?? []) as Row[]).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const ids = variants.map((v) => v.id);
  const [promos, refs] = await Promise.all([
    ids.length ? f(`promotion_items?select=variant_id,promo_price,promotions!inner(starts_at,ends_at,is_published)&variant_id=in.(${ids.join(",")})`) : Promise.resolve([]),
    f(`seo_references?select=title,url,publisher,kind,verified_at&is_public=eq.true&or=(product_id.eq.${p.id}${p.brand_id ? `,brand_id.eq.${p.brand_id}` : ""})&order=kind,title`),
  ]);
  const now = Date.now();
  const offers: Row[] = [];
  const priceRows: string[] = [];
  for (const v of variants) {
    if (v.show_price === false) { priceRows.push(`<tr><td>${escapeHtml(v.sku)}</td><td>${escapeHtml(v.name)}</td><td>สอบถามราคา</td></tr>`); continue; }
    let price: number | null = v.base_price == null ? null : Number(v.base_price);
    let until: string | undefined;
    for (const pi of promos.filter((x) => x.variant_id === v.id)) {
      const pr = pi.promotions ?? {};
      const running = pr.is_published !== false && (!pr.starts_at || Date.parse(pr.starts_at) <= now) && (!pr.ends_at || Date.parse(pr.ends_at) > now);
      if (running && (price == null || Number(pi.promo_price) < price)) { price = Number(pi.promo_price); until = isoDate(pr.ends_at); }
    }
    const special = v.special_price != null && (!v.special_ends_at || Date.parse(v.special_ends_at) > now) ? Number(v.special_price) : null;
    if (special != null && (price == null || special <= price)) { price = special; until = isoDate(v.special_ends_at); }
    priceRows.push(`<tr><td>${escapeHtml(v.sku)}</td><td>${escapeHtml(v.name)}</td><td>${price == null ? "สอบถามราคา" : escapeHtml(formatThb(price))}</td></tr>`);
    if (price == null) continue;
    const wm = v.warranty_months ?? p.warranty_months;
    offers.push(prune({
      "@type": "Offer", sku: v.sku, name: v.name, price: price.toFixed(2), priceCurrency: "THB", priceValidUntil: until,
      url: `${ctx.siteUrl}/products/${p.slug}`, seller: { "@id": `${ctx.siteUrl}/#organization` },
      warranty: wm ? { "@type": "WarrantyPromise", durationOfWarranty: { "@type": "QuantitativeValue", value: wm, unitCode: "MON" } } : undefined,
    }));
  }
  const specs = [...((p.specs ?? []) as Row[]), ...(variants.length === 1 ? (variants[0].specs ?? []) : [])].filter((s) => clean(s?.label) && clean(s?.value));
  const images = [p.cover_url, ...(p.images ?? [])].filter(Boolean).map((u: string) => absUrl(u, ctx.siteUrl));
  const brand = p.brands;
  const cat = p.product_categories;
  const wm = p.warranty_months ?? variants.find((v) => v.warranty_months)?.warranty_months;
  const pm = p.perf_warranty_months ?? variants.find((v) => v.perf_warranty_months)?.perf_warranty_months;
  const name = clean(p.name);
  const product = prune({
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${ctx.siteUrl}/products/${p.slug}#product`,
    name,
    description: stripHtml(p.summary || p.description || "") || undefined,
    image: [...new Set(images)],
    brand: brand ? { "@type": "Brand", name: brand.name, logo: brand.logo_url ? absUrl(brand.logo_url, ctx.siteUrl) : undefined, url: `${ctx.siteUrl}/products?brand=${brand.slug}` } : undefined,
    category: cat?.name,
    sku: variants.length === 1 ? variants[0].sku : undefined,
    model: variants.length === 1 ? variants[0].name : undefined,
    additionalProperty: specs.map((s) => ({ "@type": "PropertyValue", name: clean(s.label), value: clean(s.value) })),
    offers: offers.length === 0 ? undefined : offers.length === 1 ? offers[0]
      : { "@type": "AggregateOffer", priceCurrency: "THB", lowPrice: Math.min(...offers.map((o) => Number(o.price))).toFixed(2), highPrice: Math.max(...offers.map((o) => Number(o.price))).toFixed(2), offerCount: offers.length, offers },
    subjectOf: refs.length ? refs.map((r) => prune({ "@type": "CreativeWork", name: r.title, url: r.url, publisher: r.publisher ? { "@type": "Organization", name: r.publisher } : undefined })) : undefined,
  });
  const facts: Row[] = [
    brand ? { label: "แบรนด์", value: brand.name } : null,
    cat ? { label: "ประเภท", value: cat.name } : null,
    wm ? { label: "รับประกันสินค้า", value: fmtMonths(wm) } : null,
    pm ? { label: "รับประกันประสิทธิภาพ", value: fmtMonths(pm) } : null,
  ].filter(Boolean) as Row[];
  const docs = [
    p.datasheet_url ? `<li><a href="${escapeHtml(absUrl(p.datasheet_url, ctx.siteUrl))}">Datasheet ${escapeHtml(name)}</a></li>` : "",
    p.manual_url ? `<li><a href="${escapeHtml(absUrl(p.manual_url, ctx.siteUrl))}">คู่มือ ${escapeHtml(name)}</a></li>` : "",
    p.video_url ? `<li><a href="${escapeHtml(p.video_url)}">วิดีโอ ${escapeHtml(name)}</a></li>` : "",
    ...refs.map((r) => `<li><a href="${escapeHtml(r.url)}">${escapeHtml(r.title)}</a>${r.publisher ? ` (${escapeHtml(r.publisher)})` : ""}${r.verified_at ? ` · ตรวจสอบ ${escapeHtml(isoDate(r.verified_at))}` : ""}</li>`),
  ].join("");
  const article = [
    images[0] ? `<img src="${escapeHtml(images[0])}" alt="${escapeHtml([name, brand?.name].filter(Boolean).join(" "))}" width="600" />` : "",
    p.summary ? `<p><strong>${escapeHtml(stripHtml(p.summary))}</strong></p>` : "",
    paragraphs(p.description),
    specsHtml(facts as { label: string; value: string }[], "ข้อมูลสินค้า"),
    specsHtml(specs as { label: string; value: string }[]),
    variants.length ? `<table><caption>รุ่นและราคา</caption><thead><tr><th>รหัส</th><th>รุ่น</th><th>ราคา</th></tr></thead><tbody>${priceRows.join("")}</tbody></table>` : "",
    docs ? `<section><h2>เอกสารและแหล่งอ้างอิง</h2><ul>${docs}</ul></section>` : "",
    (p.tags ?? []).length ? `<p>แท็ก: ${(p.tags as string[]).map(escapeHtml).join(", ")}</p>` : "",
    `<p><a href="/products">ดูสินค้าทั้งหมด</a>${brand ? ` · <a href="/products?brand=${escapeHtml(brand.slug)}">สินค้า ${escapeHtml(brand.name)}</a>` : ""}${cat ? ` · <a href="/products?category=${escapeHtml(cat.slug)}">${escapeHtml(cat.name)}</a>` : ""} · <a href="/contact?topic=quotation">ขอใบเสนอราคา</a></p>`,
  ].join("");
  return {
    path: `/products/${p.slug}`, kind: "product", pageType: "ItemPage", ogType: "product",
    title: [name, brand && !name.toLowerCase().includes(String(brand.name).toLowerCase()) ? brand.name : ""].filter(Boolean).join(" "),
    description: stripHtml(p.summary || p.description || "") || `${name}${brand ? ` แบรนด์ ${brand.name}` : ""} ข้อมูลสเปก รุ่น และราคา`,
    h1: name, image: images[0], imageAlt: [name, brand?.name].filter(Boolean).join(" "),
    crumbs: [home, { name: "สินค้า", path: "/products" }, ...(cat ? [{ name: cat.name, path: `/products?category=${cat.slug}` }] : []), { name, path: `/products/${p.slug}` }],
    ld: [product], article, lastmod: p.updated_at, faqs: await qaFor(f, `/products/${p.slug}`, p.id),
    facts: { specs: specs.length, references: refs.length, datasheet: !!p.datasheet_url, warranty: !!wm, brand: !!brand, model: variants.length > 0, summary: !!clean(p.summary), images: images.length },
  };
}

async function productsList(f: Fetcher, ctx: SiteCtx, search: URLSearchParams): Promise<Draft | null> {
  const brandSlug = search.get("brand") ?? "";
  const catSlug = search.get("category") ?? "";
  const pt = pageText(ctx, "products", "สินค้า");
  let filter = "";
  let brand: Row | null = null;
  let cat: Row | null = null;
  if (brandSlug) {
    if (!SLUG.test(brandSlug)) return null;
    [brand] = await f(`brands?select=id,name,slug,logo_url,description&slug=eq.${brandSlug}&is_published=eq.true`);
    if (!brand) return null;
    filter += `&brand_id=eq.${brand.id}`;
  }
  if (catSlug) {
    if (!SLUG.test(catSlug)) return null;
    [cat] = await f(`product_categories?select=id,name,slug&slug=eq.${catSlug}`);
    if (!cat) return null;
    filter += `&category_id=eq.${cat.id}`;
  }
  const [items, brands, cats] = await Promise.all([
    f(`products?select=name,slug,summary,updated_at,brands(name)&is_published=eq.true${filter}&order=is_featured.desc,sort,name&limit=300`),
    brand || cat ? Promise.resolve([]) : f("brands?select=name,slug&is_published=eq.true&order=sort,name"),
    brand || cat ? Promise.resolve([]) : f("product_categories?select=name,slug&order=sort,name"),
  ]);
  const list = items.map((x) => ({ name: [x.name, x.brands?.name].filter(Boolean).join(" · "), path: `/products/${x.slug}`, text: stripHtml(x.summary ?? "") }));
  const label = [cat?.name, brand ? `แบรนด์ ${brand.name}` : ""].filter(Boolean).join(" ");
  const keep = new URLSearchParams();
  if (brand) keep.set("brand", brand.slug);
  if (cat) keep.set("category", cat.slug);
  const path = `/products${keep.toString() ? `?${keep}` : ""}`;
  const ld: Row[] = [];
  const il = itemListLd(list.slice(0, 100), ctx.siteUrl);
  if (il) ld.push({ "@context": "https://schema.org", ...il, name: label || pt.title });
  if (brand) ld.push(prune({ "@context": "https://schema.org", "@type": "Brand", name: brand.name, logo: brand.logo_url ? absUrl(brand.logo_url, ctx.siteUrl) : undefined, description: stripHtml(brand.description ?? "") || undefined, url: absUrl(path, ctx.siteUrl) }));
  const typesHtml = !brand && !cat
    ? `<section><h2>ประเภทสินค้าหลัก</h2><ul>${ctx.entity.product_types.map((t) => `<li>${escapeHtml(t.name_th)} (${escapeHtml(t.name_en)})${t.description ? ` · ${escapeHtml(t.description)}` : ""}</li>`).join("")}</ul></section>`
    : "";
  return {
    path, kind: brand ? "brand" : "products", pageType: "CollectionPage",
    title: label ? `${label}` : pt.title,
    description: brand?.description ? stripHtml(brand.description) : label ? `รวมสินค้า${label} พร้อมสเปก รุ่น และราคา` : pt.subtitle,
    h1: label || pt.title, image: brand?.logo_url || pt.image,
    crumbs: [home, { name: "สินค้า", path: "/products" }, ...(label ? [{ name: label, path }] : [])],
    ld,
    article: [
      brand?.description ? paragraphs(brand.description) : pt.subtitle ? `<p>${escapeHtml(pt.subtitle)}</p>` : "",
      typesHtml,
      linksHtml(`สินค้า (${list.length})`, list),
      linksHtml("แบรนด์", brands.map((b) => ({ name: b.name, path: `/products?brand=${b.slug}` }))),
      linksHtml("หมวดหมู่", cats.map((c) => ({ name: c.name, path: `/products?category=${c.slug}` }))),
    ].join(""),
    lastmod: items.map((x) => x.updated_at).filter(Boolean).sort().pop(),
    faqs: await qaFor(f, path),
    facts: { brand: !!brand, summary: !!(brand?.description || pt.subtitle) },
  };
}

async function packagePage(f: Fetcher, ctx: SiteCtx, slug: string): Promise<Draft | null> {
  if (!SLUG.test(slug)) return null;
  const [k] = await f(`packages?select=id,code,name,slug,summary,description,cover_url,price,starts_at,ends_at,updated_at,package_items(qty,sort,product_variants(sku,name,products(name,slug)))&slug=eq.${slug}`);
  if (!k) return null;
  const items = ((k.package_items ?? []) as Row[]).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const name = clean(k.name);
  const product = prune({
    "@context": "https://schema.org", "@type": "Product", "@id": `${ctx.siteUrl}/packages/${k.slug}#product`,
    name, description: stripHtml(k.summary || k.description || "") || undefined, sku: k.code || undefined,
    image: k.cover_url ? [absUrl(k.cover_url, ctx.siteUrl)] : undefined,
    offers: k.price != null ? { "@type": "Offer", price: Number(k.price).toFixed(2), priceCurrency: "THB", priceValidUntil: isoDate(k.ends_at), url: `${ctx.siteUrl}/packages/${k.slug}`, seller: { "@id": `${ctx.siteUrl}/#organization` } } : undefined,
    isRelatedTo: items.map((i) => i.product_variants?.products).filter(Boolean).map((pp: Row) => ({ "@type": "Product", name: pp.name, url: `${ctx.siteUrl}/products/${pp.slug}` })),
  });
  return {
    path: `/packages/${k.slug}`, kind: "package", pageType: "ItemPage", ogType: "product",
    title: name, description: stripHtml(k.summary || k.description || "") || `แพ็กเกจ ${name}`, h1: name, image: k.cover_url, imageAlt: name,
    crumbs: [home, { name: "โปรโมชั่นและแพ็กเกจ", path: "/promotions" }, { name, path: `/packages/${k.slug}` }],
    ld: [product], lastmod: k.updated_at,
    article: [
      k.summary ? `<p><strong>${escapeHtml(stripHtml(k.summary))}</strong></p>` : "",
      paragraphs(k.description),
      `<p>ราคาแพ็กเกจ: ${k.price != null ? escapeHtml(formatThb(Number(k.price))) : "สอบถามราคา"}${k.ends_at ? ` · ถึง ${escapeHtml(isoDate(k.ends_at))}` : ""}</p>`,
      items.length ? `<table><caption>รายการในแพ็กเกจ</caption><tbody>${items.map((i) => `<tr><td>${escapeHtml(i.product_variants?.sku ?? "")}</td><td>${i.product_variants?.products ? `<a href="/products/${escapeHtml(i.product_variants.products.slug)}">${escapeHtml(i.product_variants.products.name)}</a> ` : ""}${escapeHtml(i.product_variants?.name ?? "")}</td><td>${escapeHtml(i.qty)}</td></tr>`).join("")}</tbody></table>` : "",
    ].join(""),
    faqs: await qaFor(f, `/packages/${k.slug}`),
    facts: { model: !!k.code, summary: !!clean(k.summary), specs: items.length },
  };
}

async function promotionsList(f: Fetcher, ctx: SiteCtx): Promise<Draft> {
  const pt = pageText(ctx, "promotions", "โปรโมชั่นและแพ็กเกจ");
  const [pkgs, promos] = await Promise.all([
    f("packages?select=name,slug,summary,updated_at&is_published=eq.true&order=sort,name"),
    f("promotions?select=title,description,ends_at,updated_at&is_published=eq.true&order=sort"),
  ]);
  const list = pkgs.map((k) => ({ name: k.name, path: `/packages/${k.slug}`, text: stripHtml(k.summary ?? "") }));
  const il = itemListLd(list, ctx.siteUrl);
  return {
    path: "/promotions", kind: "promotions", pageType: "CollectionPage", title: pt.title, description: pt.subtitle, h1: pt.title, image: pt.image,
    crumbs: [home, { name: pt.title, path: "/promotions" }], ld: il ? [{ "@context": "https://schema.org", ...il, name: "แพ็กเกจ" }] : [],
    article: [
      pt.subtitle ? `<p>${escapeHtml(pt.subtitle)}</p>` : "",
      promos.length ? `<section><h2>โปรโมชั่นที่กำลังจัด</h2><ul>${promos.map((p) => `<li>${escapeHtml(p.title)}${p.ends_at ? ` (ถึง ${escapeHtml(isoDate(p.ends_at))})` : ""}${p.description ? ` · ${escapeHtml(truncate(stripHtml(p.description), 200))}` : ""}</li>`).join("")}</ul></section>` : "",
      linksHtml("แพ็กเกจ", list),
    ].join(""),
    lastmod: [...pkgs, ...promos].map((x) => x.updated_at).filter(Boolean).sort().pop(),
    faqs: await qaFor(f, "/promotions"),
  };
}

async function coursePage(f: Fetcher, ctx: SiteCtx, code: string): Promise<Draft | null> {
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(code)) return null;
  const [c] = await f(`courses?select=id,code,title,subtitle,description,hours,price,cover_url,details,updated_at&code=eq.${code}`);
  if (!c) return null;
  const sessions = await f(`course_sessions?select=title,starts_on,ends_on,start_time,end_time,location,status,price&course_id=eq.${c.id}&starts_on=gte.${today()}&status=neq.cancelled&order=starts_on&limit=20`);
  const det = (c.details ?? {}) as Row;
  const instructors = ((det.instructors ?? []) as Row[]).filter((i) => clean(i?.name));
  const faqs: Faq[] = [...((det.faqs ?? []) as Row[]).filter((x) => clean(x?.q) && clean(x?.a)).map((x) => ({ q: x.q, a: x.a })), ...(await qaFor(f, `/training/course/${c.code}`))];
  const title = clean(c.title);
  const t = (d: string, tm: string) => `${d}T${String(tm || "09:00").slice(0, 5)}:00+07:00`;
  const course = prune({
    "@context": "https://schema.org", "@type": "Course", "@id": `${ctx.siteUrl}/training/course/${c.code}#course`,
    name: title, courseCode: c.code, description: stripHtml(c.subtitle || c.description || "") || title,
    provider: { "@type": "Organization", "@id": `${ctx.siteUrl}/#organization`, name: ctx.siteName, url: ctx.siteUrl },
    image: c.cover_url ? absUrl(c.cover_url, ctx.siteUrl) : undefined,
    timeRequired: c.hours ? `PT${Number(c.hours)}H` : undefined,
    inLanguage: "th",
    teaches: (det.objectives ?? []).filter(Boolean),
    offers: c.price != null ? { "@type": "Offer", price: Number(c.price).toFixed(2), priceCurrency: "THB", category: Number(c.price) === 0 ? "Free" : "Paid" } : undefined,
    isAccessibleForFree: c.price == null || Number(c.price) === 0 ? true : undefined,
    hasCourseInstance: sessions.map((s) => ({
      "@type": "CourseInstance", name: s.title || title, courseMode: "Onsite", courseSchedule: undefined,
      startDate: t(s.starts_on, s.start_time), endDate: t(s.ends_on || s.starts_on, s.end_time),
      location: s.location ? { "@type": "Place", name: s.location, address: s.location } : undefined,
      instructor: instructors.map((i) => ({ "@type": "Person", name: i.name, jobTitle: i.role || undefined })),
      eventStatus: "https://schema.org/EventScheduled",
    })),
  });
  const list = (title: string, xs: unknown) => (Array.isArray(xs) && xs.filter(Boolean).length ? `<section><h2>${title}</h2><ul>${xs.filter(Boolean).map((x) => `<li>${escapeHtml(typeof x === "string" ? x : (x as Row).title ?? "")}${typeof x === "object" && (x as Row).detail ? ` · ${escapeHtml((x as Row).detail)}` : ""}</li>`).join("")}</ul></section>` : "");
  return {
    path: `/training/course/${c.code}`, kind: "course", pageType: "ItemPage", title, description: stripHtml(c.subtitle || c.description || "") || `หลักสูตร ${title}`,
    h1: title, image: c.cover_url, imageAlt: title,
    crumbs: [home, { name: "อบรมและกิจกรรม", path: "/training" }, { name: title, path: `/training/course/${c.code}` }],
    ld: [course], lastmod: c.updated_at, faqs,
    article: [
      c.subtitle ? `<p><strong>${escapeHtml(c.subtitle)}</strong></p>` : "",
      paragraphs(c.description),
      specsHtml([{ label: "จำนวนชั่วโมง", value: c.hours ? `${Number(c.hours)} ชั่วโมง` : "" }, { label: "ค่าอบรม", value: c.price == null || Number(c.price) === 0 ? "ฟรี" : formatThb(Number(c.price)) }], "ข้อมูลหลักสูตร"),
      list("วัตถุประสงค์", det.objectives), list("เหมาะสำหรับ", det.audience), list("หัวข้ออบรม", det.topics),
      instructors.length ? `<section><h2>วิทยากร</h2><ul>${instructors.map((i) => `<li>${escapeHtml(i.name)}${i.role ? ` · ${escapeHtml(i.role)}` : ""}</li>`).join("")}</ul></section>` : "",
      sessions.length ? `<section><h2>รอบอบรมที่เปิด</h2><ul>${sessions.map((s) => `<li><time datetime="${escapeHtml(s.starts_on)}">${escapeHtml(s.starts_on)}</time>${s.ends_on && s.ends_on !== s.starts_on ? ` – ${escapeHtml(s.ends_on)}` : ""} ${escapeHtml(String(s.start_time ?? "").slice(0, 5))}–${escapeHtml(String(s.end_time ?? "").slice(0, 5))}${s.location ? ` · ${escapeHtml(s.location)}` : ""}${s.status === "closed" ? " (เต็ม/ปิดรับ)" : ""}</li>`).join("")}</ul></section>` : "<p>ยังไม่มีรอบอบรมที่เปิดรับ</p>",
      `<p><a href="/training">ดูปฏิทินอบรมทั้งหมด</a> · <a href="/contact">สอบถามเพิ่มเติม</a></p>`,
    ].join(""),
    facts: { summary: !!clean(c.subtitle), specs: (det.topics ?? []).length },
  };
}

async function trainingList(f: Fetcher, ctx: SiteCtx): Promise<Draft> {
  const pt = pageText(ctx, "training", "อบรมและกิจกรรม");
  const courses = await f("courses?select=code,title,subtitle,updated_at&is_active=eq.true&order=sort,title");
  const list = courses.map((c) => ({ name: c.title, path: `/training/course/${c.code}`, text: c.subtitle ?? "" }));
  const il = itemListLd(list, ctx.siteUrl);
  return {
    path: "/training", kind: "training", pageType: "CollectionPage", title: pt.title, description: pt.subtitle, h1: pt.title, image: pt.image,
    crumbs: [home, { name: "อบรมและกิจกรรม", path: "/training" }], ld: il ? [{ "@context": "https://schema.org", ...il, name: "หลักสูตรอบรม" }] : [],
    article: (pt.subtitle ? `<p>${escapeHtml(pt.subtitle)}</p>` : "") + linksHtml("หลักสูตร", list),
    lastmod: courses.map((x) => x.updated_at).filter(Boolean).sort().pop(), faqs: await qaFor(f, "/training"),
  };
}

const PROJECT_TYPE: Record<string, string> = { residential: "บ้านพักอาศัย", factory: "โรงงาน", solar_farm: "Solar Farm", solar_floating: "Solar Floating", commercial: "อาคารพาณิชย์", other: "อื่น ๆ" };
async function portfolioPage(f: Fetcher, ctx: SiteCtx, id: string): Promise<Draft | null> {
  if (!UUID.test(id)) return null;
  const [p] = await f(`portfolio_projects?select=id,title,project_type,size_kwp,province,year,equipment,description,cover_url,images,updated_at&id=eq.${id}&is_published=eq.true`);
  if (!p) return null;
  const title = clean(p.title);
  const facts = [
    { label: "ประเภทงาน", value: PROJECT_TYPE[p.project_type] ?? "" },
    { label: "ขนาดระบบ", value: p.size_kwp ? `${Number(p.size_kwp)} kWp` : "" },
    { label: "จังหวัด", value: p.province ?? "" },
    { label: "ปีที่ติดตั้ง", value: p.year ? String(p.year) : "" },
    { label: "อุปกรณ์", value: p.equipment ?? "" },
  ];
  const images = [p.cover_url, ...(p.images ?? [])].filter(Boolean);
  return {
    path: `/portfolio/${p.id}`, kind: "portfolio_item", pageType: "ItemPage", title: [title, p.size_kwp ? `${Number(p.size_kwp)} kWp` : ""].filter(Boolean).join(" "),
    description: stripHtml(p.description ?? "") || `ผลงานติดตั้ง${PROJECT_TYPE[p.project_type] ?? ""} ${title}${p.province ? ` จังหวัด${p.province}` : ""}`,
    h1: title, image: images[0], imageAlt: `ผลงานติดตั้ง ${title}`,
    crumbs: [home, { name: "ผลงาน", path: "/portfolio" }, { name: title, path: `/portfolio/${p.id}` }],
    ld: [], lastmod: p.updated_at, faqs: [],
    article: [paragraphs(p.description), specsHtml(facts, "ข้อมูลโครงการ"), images.map((u: string, i: number) => `<img src="${escapeHtml(absUrl(u, ctx.siteUrl))}" alt="${escapeHtml(`${title} ภาพที่ ${i + 1}`)}" width="400" />`).join(""), `<p><a href="/portfolio">ดูผลงานทั้งหมด</a> · <a href="/contact">ปรึกษาโครงการ</a></p>`].join(""),
    facts: { specs: facts.filter((x) => x.value).length, images: images.length },
  };
}

async function portfolioList(f: Fetcher, ctx: SiteCtx): Promise<Draft> {
  const pt = pageText(ctx, "portfolio", "ผลงาน");
  const rows = await f("portfolio_projects?select=id,title,province,size_kwp,updated_at&is_published=eq.true&order=sort,created_at.desc&limit=300");
  const list = rows.map((r) => ({ name: r.title, path: `/portfolio/${r.id}`, text: [r.size_kwp ? `${Number(r.size_kwp)} kWp` : "", r.province].filter(Boolean).join(" · ") }));
  const il = itemListLd(list, ctx.siteUrl);
  return {
    path: "/portfolio", kind: "portfolio", pageType: "CollectionPage", title: pt.title, description: pt.subtitle || "ผลงานติดตั้งระบบโซลาร์เซลล์ บ้านพักอาศัย โรงงาน Solar Farm และ Solar Floating", h1: pt.title, image: pt.image,
    crumbs: [home, { name: "ผลงาน", path: "/portfolio" }], ld: il ? [{ "@context": "https://schema.org", ...il, name: "ผลงาน" }] : [],
    article: (pt.subtitle ? `<p>${escapeHtml(pt.subtitle)}</p>` : "") + linksHtml("โครงการ", list),
    lastmod: rows.map((x) => x.updated_at).filter(Boolean).sort().pop(), faqs: [],
  };
}

async function staticPage(f: Fetcher, ctx: SiteCtx, path: string): Promise<Draft> {
  const r = STATIC_ROUTES[path];
  const pt = pageText(ctx, r.key, r.name);
  const c = ctx.company;
  const e = ctx.entity;
  const ld: Row[] = [];
  let article = pt.subtitle ? `<p>${escapeHtml(pt.subtitle)}</p>` : r.desc ? `<p>${escapeHtml(r.desc)}</p>` : "";
  let title = pt.title;
  let description = pt.subtitle || r.desc;
  let h1 = pt.title;
  let image = pt.image;
  const types = `<section><h2>สินค้าหลัก</h2><ul>${e.product_types.map((t) => `<li><strong>${escapeHtml(t.name_th)}</strong> (${escapeHtml(t.name_en)})${t.description ? ` · ${escapeHtml(t.description)}` : ""}</li>`).join("")}</ul></section>`;
  const contact = specsHtml([
    { label: "ที่อยู่", value: c.address ?? "" }, { label: "โทรศัพท์", value: c.phone ?? "" }, { label: "อีเมล", value: c.email ?? "" },
    { label: "เวลาทำการ", value: c.office_hours ?? "" }, { label: "LINE", value: c.line_oa_url ?? "" },
  ], "ช่องทางติดต่อ");
  if (path === "/") {
    const org = organizationLd(c, e, ctx.siteUrl);
    ld.push(websiteLd(ctx.siteUrl, ctx.siteName), org);
    const featured = await f("products?select=name,slug,summary&is_published=eq.true&order=is_featured.desc,sort&limit=12");
    title = clean(ctx.hero.title) ? `${ctx.siteName} · ${clean(ctx.hero.title)}` : ctx.siteName;
    h1 = clean(ctx.hero.title) || ctx.siteName;
    description = clean(e.description_th) || clean(ctx.hero.subtitle) || clean(c.tagline);
    image = clean(ctx.hero.image_url);
    article = [
      ctx.hero.subtitle ? `<p>${escapeHtml(ctx.hero.subtitle)}</p>` : "",
      e.description_th ? paragraphs(e.description_th) : "",
      types,
      linksHtml("สินค้าแนะนำ", featured.map((p) => ({ name: p.name, path: `/products/${p.slug}`, text: stripHtml(p.summary ?? "") }))),
      linksHtml("บริการของเรา", [
        { name: "สินค้าและราคา", path: "/products" }, { name: "โปรโมชั่นและแพ็กเกจ", path: "/promotions" }, { name: "อบรมและกิจกรรม", path: "/training" },
        { name: "ผลงานติดตั้ง", path: "/portfolio" }, { name: "แจ้งเคลมสินค้า", path: "/claims" }, { name: "ติดต่อเรา", path: "/contact" },
      ]),
    ].join("");
  } else if (path === "/about") {
    ld.push(organizationLd(c, e, ctx.siteUrl));
    const a = ctx.about ?? {};
    article = [
      article,
      e.description_th ? paragraphs(e.description_th) : "",
      a.history ? `<section><h2>ประวัติบริษัท</h2>${paragraphs(a.history)}</section>` : "",
      a.vision ? `<section><h2>วิสัยทัศน์</h2>${paragraphs(a.vision)}</section>` : "",
      specsHtml([{ label: "ชื่อบริษัท", value: clean(c.legal_name_th) || c.name_th }, { label: "ชื่อภาษาอังกฤษ", value: clean(c.legal_name_en) || c.name_en }, { label: "ประเภทธุรกิจ", value: e.business_type }, { label: "ก่อตั้ง", value: e.founding_year }, { label: "เลขประจำตัวผู้เสียภาษี", value: c.tax_id ?? "" }], "ข้อมูลบริษัท"),
      types,
      e.customer_groups.length ? `<section><h2>กลุ่มลูกค้า</h2><ul>${e.customer_groups.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}</ul></section>` : "",
      Array.isArray(a.brands) && a.brands.length ? `<section><h2>แบรนด์ที่จำหน่าย</h2><ul>${a.brands.map((b: string) => `<li>${escapeHtml(b)}</li>`).join("")}</ul></section>` : "",
      contact,
    ].join("");
    description = description || clean(e.description_th) || clean(a.history);
  } else if (path === "/contact") {
    ld.push(organizationLd(c, e, ctx.siteUrl));
    article += contact;
  } else if (path === "/team") {
    const ex = await f("seo_experts?select=id,full_name,full_name_en,job_title,bio,expertise,credentials,photo_url,same_as&is_published=eq.true&order=sort,full_name");
    if (ex.length) {
      ld.push({ "@context": "https://schema.org", "@type": "ItemList", name: "ผู้เชี่ยวชาญ", itemListElement: ex.map((x, i) => ({ "@type": "ListItem", position: i + 1, item: personLd(x as ExpertLite, ctx.siteUrl) })) });
      article += `<section><h2>ผู้เชี่ยวชาญ</h2><ul>${ex.map((x) => `<li><strong>${escapeHtml(x.full_name)}</strong>${x.job_title ? ` · ${escapeHtml(x.job_title)}` : ""}${x.bio ? `<br />${escapeHtml(truncate(x.bio, 300))}` : ""}</li>`).join("")}</ul></section>`;
    }
  } else if (path === "/claims") {
    article += `<p>ลูกค้าแจ้งเคลมสินค้าได้หลังเข้าสู่ระบบ ขั้นตอน: แจ้งเคลมพร้อมรายละเอียด → บริษัทรับสินค้า → ซ่อมหรือเปลี่ยน → ส่งสินค้ากลับ → ปิดงาน</p><p><a href="/login">เข้าสู่ระบบเพื่อแจ้งเคลม</a> · <a href="/contact">ติดต่อฝ่ายบริการ</a></p>`;
  }
  return {
    path, kind: r.kind, pageType: r.type, title, description, h1, image,
    crumbs: path === "/" ? [home] : [home, { name: r.name, path }], ld, article, faqs: await qaFor(f, path),
    facts: { summary: !!description },
  };
}

/** Text of a builder page (site_published_pages.content) as semantic HTML. SEO blocks use the same generator
 *  as the browser, so crawlers read exactly what visitors see. */
export function builderHtml(doc: Row, data?: BlockData): { html: string; h1: string; image: string; imageAlt: string; text: string } {
  let h1 = "";
  let image = "";
  let imageAlt = "";
  const toc = pageHeadings(doc?.root);
  const walk = (n: Row): string => {
    if (!n || n.hidden) return "";
    const p = n.props ?? {};
    const kids = (n.children ?? []).map(walk).join("");
    switch (n.type) {
      case "text": {
        const tag = /^(h[1-6]|p|blockquote|li)$/.test(String(p.tag ?? "")) ? String(p.tag) : "p";
        const t = clean(stripHtml(String(p.text ?? "")));
        if (!t) return "";
        if (tag === "h1" && !h1) { h1 = t; return ""; }
        const id = tag === "h2" || tag === "h3" ? ` id="h-${escapeHtml(n.id)}"` : "";
        return `<${tag}${id}>${escapeHtml(t)}</${tag}>`;
      }
      case "image":
        if (!p.src) return "";
        if (!image) { image = String(p.src); imageAlt = clean(p.alt); }
        return `<img src="${escapeHtml(p.src)}" alt="${escapeHtml(clean(p.alt))}" />`;
      case "button":
        return p.href && /^(\/|https?:)/.test(String(p.href)) ? `<p><a href="${escapeHtml(p.href)}">${escapeHtml(clean(p.label) || "ดูเพิ่มเติม")}</a></p>` : "";
      case "slider":
        return ((p.slides ?? []) as Row[]).map((s) => [s.caption ? `<p>${escapeHtml(s.caption)}</p>` : "", s.src ? `<img src="${escapeHtml(s.src)}" alt="${escapeHtml(clean(s.alt || s.caption))}" />` : ""].join("")).join("");
      case "seo": {
        if (!data) return "";
        // the page's first H1 heading block becomes the page H1 (rendered once, by the page shell)
        if (p.kind === "heading" && p.level === "h1" && !h1 && clean(p.text)) {
          h1 = clean(p.text);
          return clean(p.subtitle) ? `<p>${escapeHtml(clean(p.subtitle))}</p>` : "";
        }
        return `<div>${seoBlockHtml(String(n.id), p.kind as SeoKind, p, data, { editing: false, toc })}</div>`;
      }
      case "section":
        return kids ? `<section>${kids}</section>` : "";
      default:
        return kids;
    }
  };
  const html = walk(doc?.root ?? {});
  // the table of contents only repeats headings: keep it out of the summary text
  return { html, h1, image, imageAlt, text: stripHtml(html.replace(/<nav class="sb-toc"[\s\S]*?<\/nav>/g, "")) };
}

async function builderPage(f: Fetcher, ctx: SiteCtx, slug: string): Promise<Draft | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/.test(slug)) return null;
  const [p] = await f(`site_published_pages?select=slug,title,seo,content,published_at&slug=eq.${enc(slug)}`);
  if (!p) return null;
  const root = (p.content ?? {}).root;
  const data = await loadBlockData(f, seoNodes(root));
  const b = builderHtml(p.content ?? {}, data);
  const st = blockStructured(root, data);
  const seo = (p.seo ?? {}) as Row;
  const title = clean(seo.title) || clean(p.title);
  const ld: Row[] = [];
  const seen = new Set<string>();
  const products = st.products.filter((x) => x?.slug && !seen.has(x.slug) && seen.add(x.slug));
  const list = itemListLd(products.map((x) => ({ name: String(x.name), path: `/products/${x.slug}` })), ctx.siteUrl);
  if (list) ld.push({ "@context": "https://schema.org", ...list, name: "สินค้าที่กล่าวถึงในหน้านี้" });
  if (st.terms.length)
    ld.push({
      "@context": "https://schema.org", "@type": "DefinedTermSet", name: `คำศัพท์ใน ${clean(p.title)}`, url: absUrl(`/${p.slug}`, ctx.siteUrl),
      hasDefinedTerm: st.terms.map((t) => ({ "@type": "DefinedTerm", name: t.term, description: t.definition })),
    });
  const blockQ = new Set(st.faqs.map((x) => clean(x.q)));
  return {
    path: `/${p.slug}`, kind: "builder", pageType: "WebPage", title, description: clean(seo.description) || truncate(b.text, 160),
    h1: b.h1 || clean(p.title), image: clean(seo.og_image) || b.image, imageAlt: b.imageAlt,
    crumbs: [home, { name: clean(p.title), path: `/${p.slug}` }], ld, article: b.html, lastmod: p.published_at,
    inlineFaqs: st.faqs,
    faqs: (await qaFor(f, `/${p.slug}`)).filter((x) => !blockQ.has(clean(x.q))),
    facts: { summary: b.text.length > 60 },
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
export async function resolvePage(f: Fetcher, ctx: SiteCtx, url: URL): Promise<PageModel> {
  const path = decodeURIComponent(url.pathname).replace(/\/+$/, "") || "/";
  let d: Draft | null = null;
  let m: RegExpMatchArray | null;
  if (isPrivatePath(path)) {
    d = { path, kind: "private", pageType: "WebPage", title: "เข้าสู่ระบบ", description: "", h1: ctx.siteName, crumbs: [], ld: [], article: "", index: false };
  } else if (STATIC_ROUTES[path]) {
    d = path === "/products" ? await productsList(f, ctx, url.searchParams)
      : path === "/promotions" ? await promotionsList(f, ctx)
      : path === "/training" ? await trainingList(f, ctx)
      : path === "/portfolio" ? await portfolioList(f, ctx)
      : await staticPage(f, ctx, path);
  } else if ((m = path.match(/^\/products\/([^/]+)$/))) d = await productPage(f, ctx, m[1]);
  else if ((m = path.match(/^\/packages\/([^/]+)$/))) d = await packagePage(f, ctx, m[1]);
  else if ((m = path.match(/^\/training\/course\/([^/]+)$/))) d = await coursePage(f, ctx, m[1]);
  else if ((m = path.match(/^\/portfolio\/([^/]+)$/))) d = await portfolioPage(f, ctx, m[1]);
  else d = await builderPage(f, ctx, path.slice(1));

  if (!d) d = { path, kind: "notfound", status: 404, pageType: "WebPage", title: "ไม่พบหน้าที่คุณค้นหา", description: "", h1: "ไม่พบหน้าที่คุณค้นหา", crumbs: [], ld: [], article: `<p><a href="/">กลับหน้าแรก</a> · <a href="/products">ดูสินค้า</a></p>`, index: false };
  const ov = d.kind === "notfound" || d.kind === "private" ? null : await override(f, d.path);
  const people = await experts(f, [ov?.author_id, ov?.reviewer_id]);
  return finish(ctx, d, ov, people, url.searchParams);
}

// ---------------------------------------------------------------------------
// Sitemap + inventory of every public URL (the SEO Center lists the same set)
// ---------------------------------------------------------------------------
export interface UrlEntry { path: string; group: "pages" | "products" | "training" | "portfolio"; label: string; lastmod?: string; changefreq?: string; priority?: number }

export async function listPublicUrls(f: Fetcher): Promise<UrlEntry[]> {
  const [products, brands, cats, pkgs, courses, projects, builder] = await Promise.all([
    f("products?select=name,slug,updated_at&is_published=eq.true&order=sort,name"),
    f("brands?select=name,slug,updated_at&is_published=eq.true&order=sort,name"),
    f("product_categories?select=name,slug&order=sort,name"),
    f("packages?select=name,slug,updated_at&is_published=eq.true&order=sort,name"),
    f("courses?select=code,title,updated_at&is_active=eq.true&order=sort,title"),
    f("portfolio_projects?select=id,title,updated_at&is_published=eq.true&order=sort"),
    f("site_published_pages?select=slug,title,published_at&order=slug"),
  ]);
  const out: UrlEntry[] = Object.entries(STATIC_ROUTES).map(([path, r]) => ({ path, group: "pages", label: r.name, changefreq: r.changefreq, priority: r.priority }));
  out.push(...builder.map((p) => ({ path: `/${p.slug}`, group: "pages" as const, label: p.title, lastmod: p.published_at, changefreq: "monthly", priority: 0.6 })));
  out.push(...brands.map((b) => ({ path: `/products?brand=${b.slug}`, group: "products" as const, label: `แบรนด์ ${b.name}`, lastmod: b.updated_at, changefreq: "weekly", priority: 0.7 })));
  out.push(...cats.map((c) => ({ path: `/products?category=${c.slug}`, group: "products" as const, label: `หมวด ${c.name}`, changefreq: "weekly", priority: 0.6 })));
  out.push(...products.map((p) => ({ path: `/products/${p.slug}`, group: "products" as const, label: p.name, lastmod: p.updated_at, changefreq: "weekly", priority: 0.8 })));
  out.push(...pkgs.map((p) => ({ path: `/packages/${p.slug}`, group: "products" as const, label: `แพ็กเกจ ${p.name}`, lastmod: p.updated_at, changefreq: "weekly", priority: 0.6 })));
  out.push(...courses.map((c) => ({ path: `/training/course/${c.code}`, group: "training" as const, label: c.title, lastmod: c.updated_at, changefreq: "weekly", priority: 0.6 })));
  out.push(...projects.map((p) => ({ path: `/portfolio/${p.id}`, group: "portfolio" as const, label: p.title, lastmod: p.updated_at, changefreq: "monthly", priority: 0.5 })));
  return out;
}

export async function sitemapUrls(f: Fetcher, ctx: SiteCtx, group?: UrlEntry["group"]): Promise<SitemapUrl[]> {
  const [all, ovs] = await Promise.all([listPublicUrls(f), f("seo_pages?select=path,robots_index,in_sitemap,sitemap_priority,sitemap_changefreq,canonical_url,hreflang,updated_at")]);
  const byPath = new Map(ovs.map((o) => [o.path, o as SeoOverride]));
  return all
    .filter((u) => !group || u.group === group)
    .filter((u) => { const o = byPath.get(u.path); return !o || (o.robots_index !== false && o.in_sitemap !== false && (!o.canonical_url || absUrl(o.canonical_url, ctx.siteUrl) === absUrl(u.path, ctx.siteUrl))); })
    .map((u) => {
      const o = byPath.get(u.path);
      const loc = absUrl(u.path, ctx.siteUrl);
      const alts = (o?.hreflang ?? []).filter((h) => h?.lang && h?.href);
      return {
        loc,
        lastmod: [u.lastmod, o?.updated_at].filter(Boolean).map(String).sort().pop(),
        changefreq: o?.sitemap_changefreq ?? u.changefreq,
        priority: o?.sitemap_priority ?? u.priority,
        alternates: alts.length ? [{ lang: "th", href: loc }, ...alts.map((h) => ({ lang: h.lang, href: absUrl(h.href, ctx.siteUrl) }))] : undefined,
      };
    });
}

export async function llmsTxt(f: Fetcher, ctx: SiteCtx): Promise<string> {
  const { entity: e, company: c, siteUrl } = ctx;
  const [products, courses, qa] = await Promise.all([
    f("products?select=name,slug,summary,brands(name),product_categories(name)&is_published=eq.true&order=sort,name&limit=500"),
    f("courses?select=code,title,subtitle&is_active=eq.true&order=sort,title"),
    f("seo_qa?select=question,short_answer&status=eq.published&order=sort,created_at&limit=100"),
  ]);
  const L = (t: string, p: string, d?: string) => `- [${t}](${absUrl(p, siteUrl)})${d ? `: ${truncate(stripHtml(d), 200)}` : ""}`;
  return [
    `# ${ctx.siteName}`,
    "",
    ...((clean(e.description_th) || clean(c.tagline)) ? [`> ${clean(e.description_th) || clean(c.tagline)}`, ""] : []),
    [e.business_type, clean(c.legal_name_th) || c.name_th, c.address ? `ที่อยู่ ${c.address}` : "", c.phone ? `โทร ${c.phone}` : "", c.email ? `อีเมล ${c.email}` : ""].filter((x) => clean(x)).join(" · "),
    "",
    "## ประเภทสินค้าหลัก",
    ...e.product_types.map((t) => `- ${t.name_en} (${t.name_th})${t.description ? `: ${t.description}` : ""}`),
    "",
    "## หน้าสำคัญ",
    L("เกี่ยวกับเรา", "/about"), L("สินค้าทั้งหมด", "/products"), L("โปรโมชั่นและแพ็กเกจ", "/promotions"), L("อบรมและกิจกรรม", "/training"),
    L("ผลงานติดตั้ง", "/portfolio"), L("แจ้งเคลมสินค้า", "/claims"), L("ติดต่อเรา", "/contact"),
    "",
    "## สินค้า",
    ...products.map((p) => L([p.name, p.brands?.name].filter(Boolean).join(" · "), `/products/${p.slug}`, p.summary ?? p.product_categories?.name)),
    ...(courses.length ? ["", "## หลักสูตรอบรม", ...courses.map((x) => L(x.title, `/training/course/${x.code}`, x.subtitle))] : []),
    ...(qa.length ? ["", "## คำถามที่พบบ่อย", ...qa.map((q) => `- ${clean(q.question)}: ${truncate(stripHtml(q.short_answer), 300)}`)] : []),
    "",
    "## Optional",
    L("Sitemap", "/sitemap.xml"),
    "",
  ].join("\n");
}

