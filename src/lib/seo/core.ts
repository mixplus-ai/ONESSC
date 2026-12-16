// SEO & AI Visibility Center: pure helpers shared by the Netlify edge (Deno) and the admin (browser).
// No imports on purpose, so both runtimes can load this file as is.
// Rule for everything here: only describe what really exists in the database. No invented prices, stock,
// reviews, ratings or certificates; empty fields are left out of the markup instead of being filled in.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = Record<string, any>;

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export type CrawlerRule = "allow" | "disallow";
export interface SeoConfig {
  site_url: string;
  title_template: string;
  default_description: string;
  default_og_image: string;
  crawlers: Record<string, CrawlerRule>;
  robots_extra: string;
  llms_enabled: boolean;
  indexnow_enabled: boolean;
  indexnow_key: string;
  ga4_measurement_id: string;   // G-XXXXXXX (public id; the tag loads only after analytics cookie consent)
  gtm_container_id: string;     // GTM-XXXXXXX (same rule)
}

export interface ProductType { key: string; name_th: string; name_en: string; description: string; category_ids: string[] }
export interface SeoEntity {
  brand_name: string;
  description_th: string;
  description_en: string;
  business_type: string;
  founding_year: string;
  customer_groups: string[];
  product_types: ProductType[];
  area_served: string;
  same_as: string[];
  languages: string[];
}

/** the existing site_settings.company row (edited in เนื้อหาเว็บ and in the SEO Center) */
export interface CompanyInfo {
  name_th: string;
  name_en: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  line_oa_url?: string;
  facebook_url?: string;
  youtube_url?: string;
  tiktok_url?: string;
  instagram_url?: string;
  x_url?: string;
  website_url?: string;
  logo_url?: string;
  legal_name_th?: string;
  legal_name_en?: string;
  tax_id?: string;
  office_hours?: string;
}

export const DEFAULT_PRODUCT_TYPES: ProductType[] = [
  { key: "solar_panels", name_th: "แผงโซลาร์เซลล์", name_en: "Solar Panels", description: "", category_ids: [] },
  { key: "solar_inverters", name_th: "อินเวอร์เตอร์", name_en: "Solar Inverters", description: "", category_ids: [] },
  { key: "battery_storage", name_th: "แบตเตอรี่และระบบกักเก็บพลังงาน", name_en: "Battery & Energy Storage Systems", description: "", category_ids: [] },
];

export const DEFAULT_SEO_CONFIG: SeoConfig = {
  site_url: "https://onessc.netlify.app",
  title_template: "%s | SIAM SOLAR CELL",
  default_description: "",
  default_og_image: "",
  crawlers: {},
  robots_extra: "",
  llms_enabled: false,
  indexnow_enabled: false,
  indexnow_key: "",
  ga4_measurement_id: "",
  gtm_container_id: "",
};

export const DEFAULT_SEO_ENTITY: SeoEntity = {
  brand_name: "SIAM SOLAR CELL",
  description_th: "",
  description_en: "",
  business_type: "",
  founding_year: "",
  customer_groups: [],
  product_types: DEFAULT_PRODUCT_TYPES,
  area_served: "TH",
  same_as: [],
  languages: ["th", "en"],
};

export function normalizeConfig(v: unknown): SeoConfig {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SeoConfig>;
  const id = (x: unknown, re: RegExp) => (typeof x === "string" && re.test(x.trim()) ? x.trim().toUpperCase() : "");
  return {
    ...DEFAULT_SEO_CONFIG, ...o, crawlers: { ...(o.crawlers ?? {}) },
    ga4_measurement_id: id(o.ga4_measurement_id, /^G-[A-Z0-9]{4,20}$/i),
    gtm_container_id: id(o.gtm_container_id, /^GTM-[A-Z0-9]{4,12}$/i),
  };
}
export function normalizeEntity(v: unknown): SeoEntity {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SeoEntity>;
  // always exactly the 3 main product types, in this order (names can be edited, types can't be added)
  const types = DEFAULT_PRODUCT_TYPES.map((d) => ({ ...d, ...((o.product_types ?? []).find((t) => t?.key === d.key) ?? {}) }));
  return {
    ...DEFAULT_SEO_ENTITY,
    ...o,
    customer_groups: arr(o.customer_groups),
    same_as: arr(o.same_as),
    languages: arr(o.languages).length ? arr(o.languages) : ["th", "en"],
    product_types: types.map((t) => ({ ...t, category_ids: arr(t.category_ids) })),
  };
}

// ---------------------------------------------------------------------------
// Crawlers
// ---------------------------------------------------------------------------
export type CrawlerKind = "search" | "ai_search" | "ai_user" | "training";
export interface CrawlerInfo { name: string; owner: string; kind: CrawlerKind; note: string; locked?: boolean }
/** Bots we write rules for. "locked" = the search engines themselves; turning those off removes the site from search. */
export const CRAWLERS: CrawlerInfo[] = [
  { name: "Googlebot", owner: "Google", kind: "search", note: "Google Search (รวม AI Overviews / AI Mode)", locked: true },
  { name: "Bingbot", owner: "Microsoft", kind: "search", note: "Bing Search และ Microsoft Copilot", locked: true },
  { name: "OAI-SearchBot", owner: "OpenAI", kind: "ai_search", note: "ผลค้นหาใน ChatGPT Search" },
  { name: "ChatGPT-User", owner: "OpenAI", kind: "ai_user", note: "ผู้ใช้ ChatGPT สั่งให้เปิดหน้าเว็บ" },
  { name: "PerplexityBot", owner: "Perplexity", kind: "ai_search", note: "ผลค้นหาใน Perplexity" },
  { name: "Perplexity-User", owner: "Perplexity", kind: "ai_user", note: "ผู้ใช้ Perplexity สั่งให้เปิดหน้าเว็บ" },
  { name: "Claude-SearchBot", owner: "Anthropic", kind: "ai_search", note: "ผลค้นหาใน Claude" },
  { name: "Claude-User", owner: "Anthropic", kind: "ai_user", note: "ผู้ใช้ Claude สั่งให้เปิดหน้าเว็บ" },
  { name: "GPTBot", owner: "OpenAI", kind: "training", note: "เก็บข้อมูลไปฝึกโมเดล OpenAI" },
  { name: "ClaudeBot", owner: "Anthropic", kind: "training", note: "เก็บข้อมูลไปฝึกโมเดล Anthropic" },
  { name: "Google-Extended", owner: "Google", kind: "training", note: "ใช้ข้อมูลฝึก Gemini (ไม่กระทบ Google Search)" },
  { name: "CCBot", owner: "Common Crawl", kind: "training", note: "ชุดข้อมูลสาธารณะที่ AI หลายเจ้านำไปใช้" },
  { name: "Applebot-Extended", owner: "Apple", kind: "training", note: "ใช้ข้อมูลฝึก Apple Intelligence" },
];
export const CRAWLER_KIND_LABEL: Record<CrawlerKind, string> = {
  search: "Search Engine",
  ai_search: "AI Search (แสดงผลและอ้างอิง)",
  ai_user: "AI เปิดหน้าตามคำสั่งผู้ใช้",
  training: "AI Training (ฝึกโมเดล)",
};

/** Paths that are never for crawlers: back office, sign-in, personal certificate lookups. */
export const PRIVATE_PREFIXES = ["/app", "/login", "/register", "/forgot-password", "/reset-password", "/verify"];
export const isPrivatePath = (p: string) => PRIVATE_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));

export function robotsTxt(cfg: SeoConfig, siteUrl: string, production: boolean): string {
  if (!production) return "# Preview / branch deploy: not for search engines\nUser-agent: *\nDisallow: /\n";
  const lines = ["# Generated by SEO & AI Visibility Center", "User-agent: *", "Allow: /"];
  for (const p of PRIVATE_PREFIXES) lines.push(`Disallow: ${p}`);
  const blocked = CRAWLERS.filter((c) => !c.locked && cfg.crawlers[c.name] === "disallow");
  for (const c of blocked) lines.push("", `# ${c.owner}: ${c.note}`, `User-agent: ${c.name}`, "Disallow: /");
  const extra = (cfg.robots_extra ?? "").trim();
  if (extra) lines.push("", "# Custom rules", extra);
  lines.push("", `Sitemap: ${siteUrl}/sitemap.xml`);
  return lines.join("\n") + "\n";
}

/** Effective rule for a user-agent string (for the edge's X-Robots-Tag and the admin checker). */
export function crawlerAllowed(cfg: SeoConfig, name: string): boolean {
  const c = CRAWLERS.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!c) return true;
  return c.locked ? true : cfg.crawlers[c.name] !== "disallow";
}

// ---------------------------------------------------------------------------
// Small utils
// ---------------------------------------------------------------------------
function arr<T = string>(v: unknown): T[] {
  return Array.isArray(v) ? (v.filter((x) => x != null && x !== "") as T[]) : [];
}
export const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
export function escapeHtml(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
export function truncate(s: string, n: number): string {
  const t = clean(s);
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(" ");
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut) + "…";
}
export function absUrl(u: string | null | undefined, siteUrl: string): string {
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  return siteUrl.replace(/\/$/, "") + (u.startsWith("/") ? u : "/" + u);
}
export const isoDate = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : undefined);
/** drops empty values so JSON-LD only carries facts that exist */
export function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune).filter((x) => !isEmpty(x)) as unknown as T;
  if (v && typeof v === "object") {
    const o: Json = {};
    for (const [k, x] of Object.entries(v as Json)) {
      const p = prune(x);
      if (!isEmpty(p)) o[k] = p;
    }
    return o as T;
  }
  return v;
}
function isEmpty(x: unknown) {
  return x == null || x === "" || (Array.isArray(x) && !x.length) || (typeof x === "object" && !Array.isArray(x) && !Object.keys(x as object).length);
}
export const stripHtml = (s: string) => clean(String(s ?? "").replace(/<[^>]+>/g, " "));
export const formatThb = (n: number) => "฿" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
export function fmtMonths(m: number | null | undefined): string {
  if (!m) return "";
  return m % 12 === 0 ? `${m / 12} ปี` : `${m} เดือน`;
}

// ---------------------------------------------------------------------------
// Page model: what one URL tells crawlers
// ---------------------------------------------------------------------------
export interface Crumb { name: string; path: string }
export interface Faq { q: string; a: string }
export interface PageModel {
  path: string;            // canonical path incl. kept query (e.g. /products?brand=solaredge)
  status: number;          // 200 / 404 / 410
  kind: string;            // home / product / brand / course / ... (for the analyzer)
  title: string;           // <title> before the template
  fullTitle: string;       // after the template
  description: string;
  h1: string;
  canonical: string;       // absolute
  index: boolean;
  follow: boolean;
  ogType: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  imageAlt: string;
  crumbs: Crumb[];
  hreflang: { lang: string; href: string }[];
  jsonLd: Json[];
  bodyHtml: string;        // semantic HTML for crawlers that don't run JavaScript
  lastmod?: string;
  reviewedAt?: string;
  primaryKeyword?: string;
  keywords?: string[];
  faqs: Faq[];
  facts: { specs: number; references: number; datasheet: boolean; warranty: boolean; brand: boolean; model: boolean; summary: boolean; author: boolean; images: number; internalLinks: number; textLength: number };
}

export interface SeoOverride {
  path: string;
  title?: string | null;
  description?: string | null;
  title_en?: string | null;
  description_en?: string | null;
  primary_keyword?: string | null;
  keywords?: string[] | null;
  canonical_url?: string | null;
  robots_index?: boolean | null;
  robots_follow?: boolean | null;
  og_title?: string | null;
  og_description?: string | null;
  og_image?: string | null;
  image_alt?: string | null;
  breadcrumb_label?: string | null;
  hreflang?: { lang: string; href: string }[] | null;
  in_sitemap?: boolean | null;
  sitemap_priority?: number | null;
  sitemap_changefreq?: string | null;
  author_id?: string | null;
  reviewer_id?: string | null;
  reviewed_at?: string | null;
  review_due?: string | null;
  updated_at?: string | null;
}

export function applyTemplate(title: string, cfg: SeoConfig, brand: string): string {
  const t = clean(title);
  const tpl = cfg.title_template || "%s";
  if (!t) return brand;
  if (t.includes(brand)) return t;
  return tpl.includes("%s") ? tpl.replace("%s", t) : `${t} | ${tpl}`;
}

// ---------------------------------------------------------------------------
// JSON-LD builders
// ---------------------------------------------------------------------------
export function orgId(siteUrl: string) { return siteUrl.replace(/\/$/, "") + "/#organization"; }
export function siteId(siteUrl: string) { return siteUrl.replace(/\/$/, "") + "/#website"; }

export function organizationLd(company: CompanyInfo, entity: SeoEntity, siteUrl: string): Json {
  const socials = [company.facebook_url, company.line_oa_url, company.youtube_url, company.tiktok_url, company.instagram_url, company.x_url, ...entity.same_as]
    .map(clean).filter((u) => /^https?:\/\//.test(u));
  return prune({
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": orgId(siteUrl),
    name: clean(entity.brand_name) || clean(company.name_en) || clean(company.name_th),
    alternateName: [clean(company.name_th), clean(company.name_en)].filter((n) => n && n !== clean(entity.brand_name)),
    legalName: clean(company.legal_name_th) || clean(company.legal_name_en) || undefined,
    url: siteUrl,
    logo: company.logo_url ? { "@type": "ImageObject", url: absUrl(company.logo_url, siteUrl) } : undefined,
    description: clean(entity.description_th) || clean(company.tagline) || undefined,
    foundingDate: clean(entity.founding_year) || undefined,
    taxID: clean(company.tax_id) || undefined,
    address: clean(company.address) ? { "@type": "PostalAddress", streetAddress: clean(company.address), addressCountry: "TH" } : undefined,
    telephone: clean(company.phone) || undefined,
    email: clean(company.email) || undefined,
    areaServed: clean(entity.area_served) ? { "@type": "Country", name: entity.area_served === "TH" ? "Thailand" : entity.area_served } : undefined,
    knowsAbout: entity.product_types.map((t) => t.name_en),
    contactPoint: clean(company.phone) || clean(company.email)
      ? [{ "@type": "ContactPoint", contactType: "customer service", telephone: clean(company.phone) || undefined, email: clean(company.email) || undefined, availableLanguage: entity.languages.map((l) => (l === "th" ? "Thai" : l === "en" ? "English" : l)), areaServed: "TH" }]
      : undefined,
    sameAs: [...new Set(socials)],
  });
}

export function websiteLd(siteUrl: string, name: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": siteId(siteUrl),
    url: siteUrl,
    name,
    inLanguage: "th-TH",
    publisher: { "@id": orgId(siteUrl) },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/products?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbLd(crumbs: Crumb[], siteUrl: string): Json | null {
  if (crumbs.length < 2) return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absUrl(c.path, siteUrl) })),
  };
}

export function faqLd(faqs: Faq[]): Json | null {
  const list = faqs.filter((f) => clean(f.q) && clean(f.a));
  if (!list.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: list.map((f) => ({ "@type": "Question", name: clean(f.q), acceptedAnswer: { "@type": "Answer", text: stripHtml(f.a) } })),
  };
}

export function itemListLd(items: { name: string; path: string }[], siteUrl: string): Json | null {
  if (!items.length) return null;
  return {
    "@type": "ItemList",
    numberOfItems: items.length,
    itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: absUrl(x.path, siteUrl) })),
  };
}

export interface ExpertLite { id: string; full_name: string; full_name_en?: string | null; job_title?: string | null; bio?: string | null; expertise?: string[]; credentials?: string | null; photo_url?: string | null; same_as?: string[] }
export function personLd(e: ExpertLite, siteUrl: string): Json {
  return prune({
    "@type": "Person",
    name: clean(e.full_name),
    alternateName: clean(e.full_name_en) || undefined,
    jobTitle: clean(e.job_title) || undefined,
    description: clean(e.bio) || undefined,
    knowsAbout: arr(e.expertise),
    hasCredential: clean(e.credentials) ? { "@type": "EducationalOccupationalCredential", name: clean(e.credentials) } : undefined,
    image: e.photo_url ? absUrl(e.photo_url, siteUrl) : undefined,
    sameAs: arr(e.same_as).filter((u) => /^https?:\/\//.test(u)),
    worksFor: { "@id": orgId(siteUrl) },
  });
}

// ---------------------------------------------------------------------------
// <head> + body rendering
// ---------------------------------------------------------------------------
const ldScript = (o: Json) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

export function headHtml(m: PageModel, siteName: string): string {
  const robots = `${m.index ? "index" : "noindex"},${m.follow ? "follow" : "nofollow"}${m.index ? ",max-image-preview:large,max-snippet:-1" : ""}`;
  const t = [
    `<title>${escapeHtml(m.fullTitle)}</title>`,
    `<meta name="description" content="${escapeHtml(m.description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<link rel="canonical" href="${escapeHtml(m.canonical)}" />`,
    ...m.hreflang.map((h) => `<link rel="alternate" hreflang="${escapeHtml(h.lang)}" href="${escapeHtml(h.href)}" />`),
    `<meta property="og:type" content="${escapeHtml(m.ogType)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta property="og:locale" content="th_TH" />`,
    `<meta property="og:title" content="${escapeHtml(m.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtml(m.ogDescription)}" />`,
    `<meta property="og:url" content="${escapeHtml(m.canonical)}" />`,
    m.ogImage ? `<meta property="og:image" content="${escapeHtml(m.ogImage)}" />` : "",
    m.ogImage && m.imageAlt ? `<meta property="og:image:alt" content="${escapeHtml(m.imageAlt)}" />` : "",
    `<meta name="twitter:card" content="${m.ogImage ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${escapeHtml(m.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(m.ogDescription)}" />`,
    m.ogImage ? `<meta name="twitter:image" content="${escapeHtml(m.ogImage)}" />` : "",
    m.lastmod ? `<meta property="article:modified_time" content="${escapeHtml(m.lastmod)}" />` : "",
    ...m.jsonLd.map(ldScript),
  ];
  return t.filter(Boolean).join("\n    ");
}

/** Puts the page's own head + crawler HTML into the built index.html. */
export function injectHtml(indexHtml: string, m: PageModel, siteName: string): string {
  let html = indexHtml
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="robots"[^>]*>\s*/i, "");
  html = html.replace(/<\/head>/i, `    ${headHtml(m, siteName)}\n    <style>.js #ssr{display:none}#ssr{max-width:72rem;margin:0 auto;padding:1rem;font-family:system-ui,sans-serif;line-height:1.6}#ssr table{border-collapse:collapse}#ssr td,#ssr th{border:1px solid #ddd;padding:.25rem .5rem;text-align:left}</style>\n    <script>document.documentElement.classList.add("js")</script>\n  </head>`);
  html = html.replace(/<div id="root"><\/div>/i, `<div id="root"><div id="ssr">${m.bodyHtml}</div></div>`);
  return html;
}

export function crumbsHtml(crumbs: Crumb[]): string {
  if (crumbs.length < 2) return "";
  return `<nav aria-label="breadcrumb"><ol>${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<li aria-current="page">${escapeHtml(c.name)}</li>` : `<li><a href="${escapeHtml(c.path)}">${escapeHtml(c.name)}</a></li>`)).join("")}</ol></nav>`;
}
export function faqHtml(faqs: Faq[]): string {
  if (!faqs.length) return "";
  return `<section aria-labelledby="faq"><h2 id="faq">คำถามที่พบบ่อย</h2>${faqs.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><div>${escapeHtml(stripHtml(f.a))}</div></details>`).join("")}</section>`;
}
export function specsHtml(specs: { label: string; value: string }[], caption = "ข้อมูลทางเทคนิค"): string {
  const rows = specs.filter((s) => clean(s?.label) && clean(s?.value));
  if (!rows.length) return "";
  return `<table><caption>${escapeHtml(caption)}</caption><tbody>${rows.map((s) => `<tr><th scope="row">${escapeHtml(s.label)}</th><td>${escapeHtml(s.value)}</td></tr>`).join("")}</tbody></table>`;
}
export function linksHtml(title: string, items: { name: string; path: string; text?: string }[]): string {
  if (!items.length) return "";
  return `<section><h2>${escapeHtml(title)}</h2><ul>${items.map((x) => `<li><a href="${escapeHtml(x.path)}">${escapeHtml(x.name)}</a>${x.text ? ` · ${escapeHtml(truncate(x.text, 160))}` : ""}</li>`).join("")}</ul></section>`;
}
export function paragraphs(text: string | null | undefined): string {
  const t = String(text ?? "").trim();
  if (!t) return "";
  if (/<(p|ul|ol|h[1-6]|table|div)\b/i.test(t)) return `<div>${stripUnsafe(t)}</div>`;
  return t.split(/\n{2,}|\r\n\r\n/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br />")}</p>`).join("");
}
/** keeps simple formatting tags only (for rich text stored as HTML) */
function stripUnsafe(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(?!\/?(p|br|ul|ol|li|strong|b|em|i|h[2-6]|table|thead|tbody|tr|th|td|a)\b)[^>]*>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/href="\s*javascript:[^"]*"/gi, 'href="#"');
}

// ---------------------------------------------------------------------------
// SEO Analyzer
// ---------------------------------------------------------------------------
export type CheckLevel = "error" | "warn" | "info";
export interface Check { id: string; ok: boolean; level: CheckLevel; label: string; tip: string; weight: number }
export interface Score { score: number; checks: Check[] }

const has = (s: string, kw: string) => !!kw && s.toLowerCase().includes(kw.toLowerCase());

export function analyzeSeo(m: PageModel): Score {
  const kw = clean(m.primaryKeyword);
  const tl = clean(m.fullTitle).length;
  const dl = clean(m.description).length;
  const checks: Check[] = [
    { id: "title", ok: tl >= 15 && tl <= 65, level: tl ? "warn" : "error", weight: 3, label: `SEO Title ${tl} ตัวอักษร`, tip: "ควรยาว 15–65 ตัวอักษร ขึ้นต้นด้วยคำสำคัญ ไม่ซ้ำกับหน้าอื่น" },
    { id: "desc", ok: dl >= 60 && dl <= 160, level: dl ? "warn" : "error", weight: 3, label: `Meta Description ${dl} ตัวอักษร`, tip: "ควรยาว 60–160 ตัวอักษร สรุปว่าหน้านี้ตอบเรื่องอะไร และชวนให้คลิก" },
    { id: "kw", ok: !!kw, level: "info", weight: 1, label: kw ? `คำหลัก: ${kw}` : "ยังไม่ได้ตั้ง Primary Keyword", tip: "ตั้งคำค้นหลัก 1 คำที่ลูกค้าใช้ค้นหาหน้านี้" },
    { id: "kw_title", ok: !kw || has(m.fullTitle, kw), level: "warn", weight: 2, label: "คำหลักอยู่ใน Title", tip: "ใส่ Primary Keyword ไว้ช่วงต้นของ SEO Title" },
    { id: "kw_desc", ok: !kw || has(m.description, kw), level: "info", weight: 1, label: "คำหลักอยู่ใน Description", tip: "ใส่ Primary Keyword ใน Meta Description อย่างเป็นธรรมชาติ" },
    { id: "h1", ok: !!clean(m.h1), level: "error", weight: 2, label: "มีหัวข้อ H1", tip: "ทุกหน้าต้องมีหัวข้อหลัก 1 ข้อ" },
    { id: "kw_h1", ok: !kw || has(m.h1, kw) || has(m.bodyHtml, kw), level: "info", weight: 1, label: "คำหลักอยู่ในหัวข้อหรือเนื้อหา", tip: "ใช้คำหลักในหัวข้อหรือย่อหน้าแรก" },
    { id: "canonical", ok: !!m.canonical, level: "error", weight: 1, label: "มี Canonical URL", tip: "ระบบสร้างให้อัตโนมัติ ตั้งเองได้เมื่อมีหน้าซ้ำ" },
    { id: "index", ok: m.index, level: "warn", weight: 2, label: m.index ? "อนุญาตให้ Index" : "หน้านี้ตั้งเป็น Noindex", tip: "Noindex = ไม่แสดงใน Google/Bing/AI Search ใช้เฉพาะหน้าที่ไม่ต้องการให้ค้นเจอ" },
    { id: "og", ok: !!m.ogImage, level: "warn", weight: 1, label: "มีรูป Social Preview (OG Image)", tip: "ใส่รูปขนาด 1200×630 สำหรับตอนแชร์ลิงก์ใน Facebook / LINE" },
    { id: "alt", ok: !m.ogImage || !!clean(m.imageAlt), level: "warn", weight: 1, label: "รูปหลักมี Alt Text", tip: "อธิบายรูปเป็นข้อความ เช่น ชื่อรุ่นและแบรนด์" },
    { id: "ld", ok: m.jsonLd.length > 0 && validateJsonLd(m.jsonLd).every((x) => x.level !== "error"), level: "warn", weight: 2, label: "Structured Data ถูกต้อง", tip: "ระบบสร้าง JSON-LD จากข้อมูลจริง ดูรายละเอียดในแท็บ JSON-LD" },
    { id: "crumbs", ok: m.crumbs.length >= 2 || m.kind === "home", level: "info", weight: 1, label: "มี Breadcrumb", tip: "ช่วยให้ Search Engine เข้าใจโครงสร้างเว็บ" },
    { id: "content", ok: m.facts.textLength >= 300, level: "warn", weight: 2, label: `เนื้อหาที่อ่านได้ ${m.facts.textLength} ตัวอักษร`, tip: "ควรมีเนื้อหาเป็นข้อความอย่างน้อย 300 ตัวอักษร (ไม่ใช่รูปภาพ)" },
    { id: "links", ok: m.facts.internalLinks >= 3, level: "info", weight: 1, label: `ลิงก์ภายใน ${m.facts.internalLinks} ลิงก์`, tip: "ลิงก์ไปหน้าที่เกี่ยวข้องอย่างน้อย 3 ลิงก์" },
    { id: "slug", ok: /^[a-z0-9/\-?=&.]*$/.test(m.path) && m.path.length <= 90, level: "info", weight: 1, label: "URL อ่านง่าย", tip: "ใช้ภาษาอังกฤษตัวเล็กและขีด - สั้นกระชับ" },
  ];
  return { score: weighted(checks), checks };
}

function weighted(checks: Check[]): number {
  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0);
  return total ? Math.round((got / total) * 100) : 0;
}

// ---------------------------------------------------------------------------
// AI Citation Readiness (internal estimate, not a score from any AI platform)
// ---------------------------------------------------------------------------
export interface Readiness { score: number; parts: { key: string; label: string; score: number; checks: Check[] }[] }

export function citationReadiness(m: PageModel, ctx: { crawlers: SeoConfig["crawlers"]; entityComplete: boolean }): Readiness {
  const f = m.facts;
  const product = m.kind === "product" || m.kind === "package";
  const months = m.reviewedAt ? (Date.now() - new Date(m.reviewedAt).getTime()) / (30.44 * 864e5) : Infinity;
  const aiAllowed = ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"].filter((b) => ctx.crawlers[b] !== "disallow").length;
  const parts = [
    {
      key: "complete", label: "ความครบถ้วน",
      checks: product
        ? [
            c("brand", f.brand, "มีแบรนด์", "เลือกแบรนด์ของสินค้า"),
            c("model", f.model, "มีรุ่น / รหัสสินค้า", "เพิ่มรหัสสินค้า (SKU) อย่างน้อย 1 รหัส"),
            c("specs", f.specs >= 3, `ข้อมูลทางเทคนิค ${f.specs} รายการ`, "ใส่สเปกอย่างน้อย 3 รายการ (เช่น กำลังไฟ ประสิทธิภาพ ขนาด)"),
            c("summary", f.summary, "มีจุดเด่น / คำอธิบายสั้น", "เขียนคำอธิบายสั้น 1–2 ประโยค"),
            c("datasheet", f.datasheet, "มี Datasheet", "อัปโหลด Datasheet ในหน้าสินค้า"),
            c("warranty", f.warranty, "มีข้อมูลรับประกัน", "ใส่จำนวนเดือนรับประกันของสินค้า"),
          ]
        : [
            c("desc", clean(m.description).length >= 60, "มีคำอธิบายหน้า", "ใส่ Meta Description"),
            c("text", f.textLength >= 300, "มีเนื้อหาเพียงพอ", "เพิ่มเนื้อหาที่เป็นข้อความ"),
            c("faq", m.faqs.length > 0, "มีคำถาม-คำตอบ", "เพิ่ม Q&A ที่เกี่ยวกับหน้านี้"),
          ],
    },
    {
      key: "clear", label: "ความชัดเจน",
      checks: [
        c("h1", !!clean(m.h1), "หัวข้อหลักชัดเจน", "ตั้งหัวข้อ H1 ที่บอกว่าหน้านี้คืออะไร"),
        c("answer", f.summary || clean(m.description).length >= 60, "มีคำตอบสั้นช่วงต้นหน้า", "เพิ่มย่อหน้าสรุป 1–2 ประโยคไว้ต้นหน้า (Direct Answer)"),
        c("faq", m.faqs.length >= (product ? 2 : 1), `Q&A ${m.faqs.length} ข้อ`, "เพิ่มคำถามที่ลูกค้าถามบ่อยพร้อมคำตอบสั้น"),
        c("table", !product || f.specs > 0, "ข้อมูลเป็นตาราง", "ใช้ตารางสเปกแทนรูปภาพ"),
      ],
    },
    {
      key: "trust", label: "ความน่าเชื่อถือ",
      checks: [
        c("refs", f.references > 0 || f.datasheet, `แหล่งอ้างอิง ${f.references} รายการ`, "เพิ่มแหล่งอ้างอิงในคลังอ้างอิง (เอกสารผู้ผลิต มาตรฐาน ใบรับรอง)"),
        c("author", f.author, "ระบุผู้เขียน / ผู้ตรวจ", "เลือกผู้เชี่ยวชาญที่ตรวจข้อมูลหน้านี้"),
        c("reviewed", months <= 12, m.reviewedAt ? `ตรวจข้อมูลล่าสุด ${m.reviewedAt}` : "ยังไม่ระบุวันที่ตรวจข้อมูล", "กดบันทึกวันที่ตรวจข้อมูลล่าสุด (ไม่เกิน 12 เดือน)"),
        c("entity", ctx.entityComplete, "ข้อมูลบริษัทครบ", "กรอกข้อมูลบริษัท ที่อยู่ โทรศัพท์ โลโก้ ในแท็บข้อมูลบริษัท"),
      ],
    },
    {
      key: "access", label: "การเข้าถึง",
      checks: [
        c("index", m.index, "เปิดให้ Index", "เปิด Index ในการตั้งค่า SEO ของหน้า"),
        c("ssr", f.textLength > 0, "อ่านได้โดยไม่ต้องรัน JavaScript", "ระบบส่ง HTML ให้ Crawler อัตโนมัติ"),
        c("bots", aiAllowed === 3, `AI Search Bot อนุญาต ${aiAllowed}/3`, "อนุญาต OAI-SearchBot, PerplexityBot, Claude-SearchBot ในแท็บ Crawler"),
        c("ld", m.jsonLd.length > 0, "มี Structured Data", "ระบบสร้างให้อัตโนมัติ"),
      ],
    },
  ].map((p) => ({ ...p, score: Math.round((p.checks.filter((x) => x.ok).length / p.checks.length) * 25) }));
  return { score: parts.reduce((s, p) => s + p.score, 0), parts };
}
function c(id: string, ok: boolean, label: string, tip: string): Check {
  return { id, ok, level: "warn", label, tip, weight: 1 };
}

// ---------------------------------------------------------------------------
// JSON-LD validation (required / recommended properties per type)
// ---------------------------------------------------------------------------
export interface LdIssue { level: "error" | "warn"; type: string; msg: string }
const REQUIRED: Record<string, string[]> = {
  Organization: ["name", "url"],
  WebSite: ["name", "url"],
  WebPage: ["name", "url"],
  CollectionPage: ["name", "url"],
  AboutPage: ["name", "url"],
  ContactPage: ["name", "url"],
  Product: ["name"],
  Offer: ["price", "priceCurrency"],
  AggregateOffer: ["lowPrice", "priceCurrency"],
  Brand: ["name"],
  Article: ["headline"],
  BlogPosting: ["headline"],
  Course: ["name", "description", "provider"],
  CourseInstance: ["courseMode"],
  Event: ["name", "startDate", "location"],
  Person: ["name"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  BreadcrumbList: ["itemListElement"],
  VideoObject: ["name", "thumbnailUrl", "uploadDate"],
  ItemList: ["itemListElement"],
};
const RECOMMENDED: Record<string, string[]> = {
  Organization: ["logo", "address", "telephone", "sameAs"],
  Product: ["image", "description", "brand"],
  Course: ["hasCourseInstance"],
  Event: ["image", "description", "endDate"],
};
export function validateJsonLd(list: Json[]): LdIssue[] {
  const out: LdIssue[] = [];
  const walk = (o: any, depth = 0) => {
    if (Array.isArray(o)) return o.forEach((x) => walk(x, depth));
    if (!o || typeof o !== "object") return;
    const type = typeof o["@type"] === "string" ? o["@type"] : "";
    if (type && !(Object.keys(o).length === 1 || (o["@id"] && Object.keys(o).length === 2))) {
      for (const k of REQUIRED[type] ?? []) if (isEmpty(o[k])) out.push({ level: "error", type, msg: `${type}: ไม่มี ${k}` });
      if (depth === 0) for (const k of RECOMMENDED[type] ?? []) if (isEmpty(o[k])) out.push({ level: "warn", type, msg: `${type}: แนะนำให้มี ${k}` });
      if (type === "Product" && !o.offers) out.push({ level: "warn", type, msg: "Product: ไม่มี offers เพราะราคาซ่อนอยู่ (สอบถามราคา) ระบบจะไม่สร้างราคาขึ้นเอง" });
      if ((type === "Offer" || type === "AggregateOffer") && o.price != null && !(Number(o.price) >= 0)) out.push({ level: "error", type, msg: "Offer: ราคาไม่ถูกต้อง" });
    }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  list.forEach((x) => walk(x, 0));
  return out;
}

// ---------------------------------------------------------------------------
// Sitemap
// ---------------------------------------------------------------------------
export interface SitemapUrl { loc: string; lastmod?: string; changefreq?: string; priority?: number; alternates?: { lang: string; href: string }[] }
export function urlsetXml(urls: SitemapUrl[]): string {
  const x = (s: string) => escapeHtml(s);
  const body = urls.map((u) => [
    "  <url>",
    `    <loc>${x(u.loc)}</loc>`,
    u.lastmod ? `    <lastmod>${x(u.lastmod.slice(0, 10))}</lastmod>` : "",
    u.changefreq ? `    <changefreq>${x(u.changefreq)}</changefreq>` : "",
    u.priority != null ? `    <priority>${Number(u.priority).toFixed(1)}</priority>` : "",
    ...(u.alternates ?? []).map((a) => `    <xhtml:link rel="alternate" hreflang="${x(a.lang)}" href="${x(a.href)}" />`),
    "  </url>",
  ].filter(Boolean).join("\n")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
}
export function sitemapIndexXml(items: { loc: string; lastmod?: string }[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items
    .map((i) => `  <sitemap>\n    <loc>${escapeHtml(i.loc)}</loc>${i.lastmod ? `\n    <lastmod>${escapeHtml(i.lastmod.slice(0, 10))}</lastmod>` : ""}\n  </sitemap>`)
    .join("\n")}\n</sitemapindex>\n`;
}
