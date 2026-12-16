// SEO Center data helpers for the back office.
// Previews and scans read through the PUBLIC anon REST API on purpose (no staff session), so what the admin
// sees is exactly what crawlers get, and a leak of private data would show up here first.
import { supabase } from "../supabase";
import { analyzeSeo, citationReadiness, normalizeConfig, normalizeEntity, stripHtml, type CompanyInfo, type PageModel, type SeoConfig, type SeoEntity, type SeoOverride } from "./core";
import { listPublicUrls, loadSiteCtx, resolvePage, type Fetcher, type SiteCtx, type UrlEntry } from "./resolve";

const SB_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const SB_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";

export const publicFetch: Fetcher = async (q) => {
  if (!SB_URL || !SB_KEY) return [];
  try {
    const r = await fetch(`${SB_URL}/rest/v1/${q}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
};

/** Same fetcher, but the page's SEO row is the unsaved form (live preview). */
export function withDraft(f: Fetcher, path: string, draft: Partial<SeoOverride> | null): Fetcher {
  return async (q) => {
    if (draft && q.startsWith("seo_pages?") && q.includes(`path=eq.${encodeURIComponent(path)}`)) return [{ ...draft, path }];
    return f(q);
  };
}

export const siteOrigin = () => window.location.origin;
export const loadCtx = () => loadSiteCtx(publicFetch, siteOrigin());

// ---------------------------------------------------------------------------
// Settings (edited with the signed-in session; RLS checks the 'seo' permission)
// ---------------------------------------------------------------------------
export async function loadSeoSettings(): Promise<{ cfg: SeoConfig; entity: SeoEntity; company: CompanyInfo }> {
  const { data, error } = await supabase.from("site_settings").select("key, value").in("key", ["seo_config", "seo_entity", "company"]);
  if (error) throw error;
  const get = (k: string) => (data ?? []).find((r) => r.key === k)?.value ?? {};
  return { cfg: normalizeConfig(get("seo_config")), entity: normalizeEntity(get("seo_entity")), company: { name_th: "", name_en: "", ...(get("company") as object) } as CompanyInfo };
}
export async function saveSetting(key: "seo_config" | "seo_entity" | "company", value: object) {
  const { error } = await supabase.from("site_settings").upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function loadOverride(path: string): Promise<SeoOverride | null> {
  const { data, error } = await supabase.from("seo_pages").select("*").eq("path", path).maybeSingle();
  if (error) throw error;
  return data as SeoOverride | null;
}
export async function saveOverride(row: SeoOverride) {
  const { error } = await supabase.from("seo_pages").upsert(row);
  if (error) throw error;
}
export async function deleteOverride(path: string) {
  const { error } = await supabase.from("seo_pages").delete().eq("path", path);
  if (error) throw error;
}

export function entityCompleteness(company: CompanyInfo, entity: SeoEntity) {
  const items = [
    { ok: !!company.logo_url, label: "โลโก้" },
    { ok: !!(company.legal_name_th || company.legal_name_en), label: "ชื่อนิติบุคคล" },
    { ok: !!company.address, label: "ที่อยู่" },
    { ok: !!company.phone, label: "โทรศัพท์" },
    { ok: !!company.email, label: "อีเมล" },
    { ok: (entity.description_th ?? "").length >= 80, label: "คำอธิบายบริษัท (TH) 80 ตัวอักษรขึ้นไป" },
    { ok: !!entity.description_en, label: "คำอธิบายบริษัท (EN)" },
    { ok: !!entity.business_type, label: "ประเภทธุรกิจ" },
    { ok: entity.customer_groups.length > 0, label: "กลุ่มลูกค้า" },
    { ok: [company.facebook_url, company.line_oa_url, company.youtube_url, ...entity.same_as].filter(Boolean).length >= 2, label: "Social Media อย่างน้อย 2 ช่องทาง" },
  ];
  return { items, score: Math.round((items.filter((x) => x.ok).length / items.length) * 100), complete: items.filter((x) => !x.ok).length <= 2 };
}

// ---------------------------------------------------------------------------
// Whole-site scan
// ---------------------------------------------------------------------------
export interface ScanRow {
  path: string;
  label: string;
  group: UrlEntry["group"];
  status: number;
  title: string;
  description: string;
  index: boolean;
  seo: number;
  ai: number;
  ldErrors: number;
  missingAlt: number;
  textLength: number;
  links: string[];          // internal links in the main content
  problems: string[];       // failed checks (labels)
}
export interface ScanResult {
  at: string;
  rows: ScanRow[];
  duplicateTitles: string[][];
  duplicateDescriptions: string[][];
  brokenLinks: { from: string; to: string }[];
  orphans: string[];
  reviewDue: { path: string; due: string }[];
}

const SCAN_KEY = "seo_scan_v1";
export function cachedScan(): ScanResult | null {
  try {
    return JSON.parse(localStorage.getItem(SCAN_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function scoreRow(m: PageModel, e: UrlEntry, ctx: SiteCtx, entityOk: boolean): ScanRow {
  const a = analyzeSeo(m);
  const r = citationReadiness(m, { crawlers: ctx.cfg.crawlers, entityComplete: entityOk });
  const main = m.bodyHtml.split("<main>")[1]?.split("</main>")[0] ?? "";
  const imgs = main.match(/<img\b[^>]*>/g) ?? [];
  return {
    path: e.path, label: e.label, group: e.group, status: m.status, title: m.fullTitle, description: m.description, index: m.index,
    seo: a.score, ai: r.score,
    ldErrors: a.checks.find((c) => c.id === "ld" && !c.ok) ? 1 : 0,
    missingAlt: imgs.filter((t) => /alt=""/.test(t) || !/alt=/.test(t)).length,
    textLength: m.facts.textLength,
    links: [...main.matchAll(/href="(\/[^"#]*)"/g)].map((x) => x[1].replace(/&amp;/g, "&")),
    problems: a.checks.filter((c) => !c.ok && c.level !== "info").map((c) => c.label),
  };
}

export async function scanSite(onProgress: (done: number, total: number) => void): Promise<ScanResult> {
  const ctx = await loadCtx();
  const { company, entity } = ctx;
  const entityOk = entityCompleteness(company, entity).complete;
  const urls = await listPublicUrls(publicFetch);
  const rows: ScanRow[] = [];
  let i = 0;
  let done = 0;
  const worker = async () => {
    while (i < urls.length) {
      const e = urls[i++];
      try {
        const m = await resolvePage(publicFetch, ctx, new URL(e.path, ctx.siteUrl));
        rows.push(scoreRow(m, e, ctx, entityOk));
      } catch {
        rows.push({ path: e.path, label: e.label, group: e.group, status: 0, title: "", description: "", index: false, seo: 0, ai: 0, ldErrors: 0, missingAlt: 0, textLength: 0, links: [], problems: ["อ่านหน้าไม่สำเร็จ"] });
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  rows.sort((a, b) => urls.findIndex((u) => u.path === a.path) - urls.findIndex((u) => u.path === b.path));

  const dup = (key: "title" | "description") => {
    const m = new Map<string, string[]>();
    for (const r of rows) if (r.index && r[key]) m.set(r[key], [...(m.get(r[key]) ?? []), r.path]);
    return [...m.values()].filter((x) => x.length > 1);
  };
  const known = new Set(rows.map((r) => r.path));
  const inbound = new Map<string, number>();
  const broken: { from: string; to: string }[] = [];
  for (const r of rows) {
    for (const l of new Set(r.links)) {
      const clean = l.split("#")[0];
      const base = clean.split("?")[0];
      if (base !== r.path) inbound.set(clean, (inbound.get(clean) ?? 0) + 1);
      const ok = known.has(clean) || known.has(base) || /^\/(contact|login|register|products|training|promotions|portfolio)(\?|$)/.test(clean) || base.startsWith("/app");
      if (!ok) broken.push({ from: r.path, to: clean });
    }
  }
  const { data: due } = await supabase.from("seo_pages").select("path, review_due").lt("review_due", new Date().toISOString().slice(0, 10));
  const result: ScanResult = {
    at: new Date().toISOString(),
    rows,
    duplicateTitles: dup("title"),
    duplicateDescriptions: dup("description"),
    brokenLinks: broken,
    orphans: rows.filter((r) => r.path !== "/" && r.group !== "pages" && !inbound.get(r.path)).map((r) => r.path),
    reviewDue: (due ?? []).map((d) => ({ path: d.path as string, due: d.review_due as string })),
  };
  try {
    localStorage.setItem(SCAN_KEY, JSON.stringify(result));
  } catch {
    /* storage full: keep in memory only */
  }
  return result;
}

/** Live HTML the edge serves for a URL (only on Netlify; the dev server has no edge). */
export async function fetchServedHtml(path: string): Promise<{ ok: boolean; status: number; html: string; edge: boolean }> {
  try {
    const r = await fetch(path, { headers: { accept: "text/html" }, cache: "no-store" });
    const html = await r.text();
    return { ok: r.ok, status: r.status, html, edge: r.headers.get("x-seo-center") === "1" || html.includes('id="ssr"') };
  } catch {
    return { ok: false, status: 0, html: "", edge: false };
  }
}

export const plain = (html: string) => stripHtml(html);
