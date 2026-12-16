// Round 3: technical SEO monitor (live HTTP checks of what the site really serves), IndexNow queue,
// and the AI writing assistant client. Results of a monitor run are saved in seo_scan_runs so the whole
// team sees the same history and alerts.
import { supabase } from "../supabase";
import { absUrl } from "./core";
import { listPublicUrls, type SiteCtx, type UrlEntry } from "./resolve";
import { loadCtx, publicFetch, type ScanResult } from "./admin";

export type Level = "error" | "warn" | "info";
export interface Issue { path: string; check: string; level: Level; detail: string }
export interface MonitorRun { id?: string; started_at: string; pages: number; summary: Record<string, number>; issues: Issue[] }

export const CHECK_LABEL: Record<string, string> = {
  status: "สถานะ HTTP",
  redirect: "URL ใน Sitemap ถูก Redirect",
  ssr: "ไม่มี HTML ฝั่งเซิร์ฟเวอร์",
  canonical: "Canonical ไม่ตรง",
  noindex: "หน้าใน Sitemap ตั้ง noindex",
  title: "Title",
  description: "Meta Description",
  h1: "H1",
  alt: "รูปไม่มี Alt",
  jsonld: "JSON-LD อ่านไม่ได้",
  slow: "ตอบช้า",
  thin: "เนื้อหาน้อย",
  robots: "robots.txt",
  sitemap: "Sitemap",
  redirect_rule: "กฎ Redirect",
  broken_link: "ลิงก์ภายในเสีย",
  duplicate_title: "Title ซ้ำ",
  duplicate_description: "Description ซ้ำ",
  orphan: "หน้า Orphan",
  review_due: "ถึงกำหนดทบทวนข้อมูล",
};

const timed = async (path: string, init?: RequestInit) => {
  const t = performance.now();
  try {
    const r = await fetch(path, { cache: "no-store", ...init });
    return { r, ms: performance.now() - t };
  } catch {
    return { r: null, ms: performance.now() - t };
  }
};

/** Is the SEO edge running here? (not on the local dev server) */
export async function edgeAvailable(): Promise<boolean> {
  const { r } = await timed("/robots.txt");
  if (!r?.ok) return false;
  return (await r.text()).includes("SEO & AI Visibility Center") || r.headers.get("x-seo-center") === "1";
}
export const isPreviewHost = () => /^deploy-preview-|--/.test(window.location.hostname);

function checkHtml(path: string, html: string, ctx: SiteCtx, inSitemap: boolean, preview: boolean): Issue[] {
  const out: Issue[] = [];
  const add = (check: string, level: Level, detail: string) => out.push({ path, check, level, detail });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const ssr = doc.getElementById("ssr");
  if (!ssr) add("ssr", "error", "เว็บส่งหน้านี้ไปโดยไม่มีเนื้อหาให้ Bot อ่าน");
  const title = doc.querySelector("title")?.textContent?.trim() ?? "";
  if (!title) add("title", "error", "ไม่มี <title>");
  else if (title.length > 70) add("title", "warn", `ยาว ${title.length} ตัวอักษร (แนะนำไม่เกิน 60–70)`);
  const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  if (!desc) add("description", "warn", "ไม่มี Meta Description");
  else if (desc.length < 50 || desc.length > 170) add("description", "info", `ยาว ${desc.length} ตัวอักษร (แนะนำ 70–160)`);
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
  const expected = absUrl(path, ctx.siteUrl);
  if (!canonical) add("canonical", "warn", "ไม่มี Canonical");
  else if (inSitemap && canonical !== expected) add("canonical", "warn", `ชี้ไปที่ ${canonical}`);
  const robots = doc.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "";
  if (!preview && inSitemap && /noindex/i.test(robots)) add("noindex", "error", "อยู่ใน Sitemap แต่ห้าม Index");
  if (ssr) {
    const h1 = ssr.querySelectorAll("h1").length;
    if (h1 !== 1) add("h1", "warn", h1 ? `มี H1 ${h1} อัน` : "ไม่มี H1");
    const noAlt = [...ssr.querySelectorAll("img")].filter((i) => !(i.getAttribute("alt") ?? "").trim()).length;
    if (noAlt) add("alt", "info", `${noAlt} รูป`);
    const words = (ssr.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim().length;
    if (words < 250) add("thin", "info", `ข้อความหลัก ${words} ตัวอักษร`);
  }
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { JSON.parse(s.textContent ?? ""); } catch { add("jsonld", "error", "JSON ไม่ถูกต้อง"); }
  }
  return out;
}

/** Fetch every public URL from the real site (through the edge) and check what crawlers receive. */
export async function liveCheck(scan: ScanResult | null, onProgress: (done: number, total: number) => void): Promise<MonitorRun> {
  const ctx = await loadCtx();
  const preview = isPreviewHost();
  const urls: UrlEntry[] = await listPublicUrls(publicFetch);
  const issues: Issue[] = [];
  const site = (path: string, check: string, level: Level, detail: string) => issues.push({ path, check, level, detail });

  // site-wide files
  const robots = await timed("/robots.txt");
  if (!robots.r?.ok) site("/robots.txt", "robots", "error", `HTTP ${robots.r?.status ?? "ไม่ตอบ"}`);
  else if (!preview && /^Disallow:\s*\/\s*$/m.test(await robots.r.text())) site("/robots.txt", "robots", "error", "ปิดทั้งเว็บ (Disallow: /)");
  const sm = await timed("/sitemap.xml");
  const smText = sm.r?.ok ? await sm.r.text() : "";
  if (!sm.r?.ok || !smText.includes("<sitemapindex")) site("/sitemap.xml", "sitemap", "error", `HTTP ${sm.r?.status ?? "ไม่ตอบ"}`);
  for (const loc of [...smText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)) {
    const g = await timed(loc);
    if (!g.r?.ok) site(loc, "sitemap", "error", `HTTP ${g.r?.status ?? "ไม่ตอบ"}`);
  }

  // every URL
  let i = 0;
  let done = 0;
  const worker = async () => {
    while (i < urls.length) {
      const e = urls[i++];
      const { r, ms } = await timed(e.path, { headers: { accept: "text/html" }, redirect: "manual" });
      if (!r) site(e.path, "status", "error", "เปิดไม่ได้");
      else if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) site(e.path, "redirect", "warn", "URL ใน Sitemap ควรเป็นปลายทางจริง");
      else if (r.status >= 400) site(e.path, "status", "error", `HTTP ${r.status}`);
      else {
        if (ms > 2000) site(e.path, "slow", "info", `${Math.round(ms)} ms`);
        issues.push(...checkHtml(e.path, await r.text(), ctx, true, preview));
      }
      onProgress(++done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));

  // redirect rules: loops, chains, dead targets, rules hidden by a live page
  const { data: rules } = await supabase.from("seo_redirects").select("from_path,to_path,status_code").eq("is_active", true);
  const map = new Map((rules ?? []).map((x) => [x.from_path as string, x]));
  const live = new Set(urls.map((u) => u.path.split("?")[0]));
  for (const x of rules ?? []) {
    if (!x.to_path) continue;
    const seen = new Set([x.from_path]);
    let to = x.to_path as string;
    let hops = 1;
    while (map.get(to)?.to_path && !seen.has(to)) { seen.add(to); to = map.get(to)!.to_path as string; hops++; }
    if (seen.has(to)) site(x.from_path, "redirect_rule", "error", "Redirect วนกลับมาที่เดิม");
    else if (hops > 1) site(x.from_path, "redirect_rule", "warn", `ต่อกัน ${hops} ทอด ควรชี้ไป ${to} ตรงๆ`);
    else if (to.startsWith("/") && !live.has(to.split("?")[0])) {
      const t = await timed(to, { redirect: "manual" });
      if (t.r && t.r.status >= 400) site(x.from_path, "redirect_rule", "error", `ปลายทาง ${to} ตอบ ${t.r.status}`);
    }
    if (live.has(x.from_path)) site(x.from_path, "redirect_rule", "warn", "มีหน้าจริงที่ URL นี้ Redirect จะไม่ทำงาน");
  }

  // content checks from the latest scan
  if (scan) {
    for (const b of scan.brokenLinks) site(b.from, "broken_link", "error", `→ ${b.to}`);
    for (const g of scan.duplicateTitles) site(g[0], "duplicate_title", "warn", g.join(", "));
    for (const g of scan.duplicateDescriptions) site(g[0], "duplicate_description", "info", g.join(", "));
    for (const p of scan.orphans) site(p, "orphan", "info", "ไม่มีหน้าอื่นลิงก์มา");
    for (const d of scan.reviewDue) site(d.path, "review_due", "warn", `กำหนด ${d.due}`);
  }

  const summary: Record<string, number> = { error: 0, warn: 0, info: 0 };
  for (const x of issues) { summary[x.level]++; summary[x.check] = (summary[x.check] ?? 0) + 1; }
  return { started_at: new Date().toISOString(), pages: urls.length, summary, issues };
}

export async function saveRun(run: MonitorRun) {
  const { error } = await supabase.from("seo_scan_runs").insert({ pages: run.pages, summary: run.summary, issues: run.issues });
  if (error) throw error;
}
export async function loadRuns(limit = 20): Promise<MonitorRun[]> {
  const { data, error } = await supabase.from("seo_scan_runs").select("id,started_at,pages,summary,issues").order("started_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as MonitorRun[];
}

// ---------------------------------------------------------------------------- IndexNow
export interface QueueRow { id: number; path: string; reason: string; queued_at: string; sent_at: string | null; status: number | null; error: string | null }
export async function loadIndexNow(): Promise<{ pending: number; recent: QueueRow[] }> {
  const [p, r] = await Promise.all([
    supabase.from("seo_indexnow_queue").select("id", { count: "exact", head: true }).is("sent_at", null),
    supabase.from("seo_indexnow_queue").select("id,path,reason,queued_at,sent_at,status,error").order("id", { ascending: false }).limit(100),
  ]);
  if (r.error) throw r.error;
  return { pending: p.count ?? 0, recent: (r.data ?? []) as QueueRow[] };
}
export async function flushIndexNow(): Promise<number> {
  const { data, error } = await supabase.rpc("seo_indexnow_flush");
  if (error) throw error;
  return data as number;
}
export async function queueAllForIndexNow(): Promise<number> {
  const urls = await listPublicUrls(publicFetch);
  const { data, error } = await supabase.rpc("seo_indexnow_queue_paths", { p_paths: urls.map((u) => u.path) });
  if (error) throw error;
  return data as number;
}

// ---------------------------------------------------------------------------- AI assistant
export interface MetaSuggestion { title: string; description: string; primary_keyword: string; keywords: string[]; notes: string }
export interface QaSuggestion { question: string; short_answer: string; detailed_answer: string; source_quote: string }
export type AiResult<T> = { ok: true; result: T } | { ok: false; notConnected?: boolean; error: string };

/** Calls one of the SEO server functions (Netlify) with the signed-in user's session. 404 = not deployed here. */
export async function serverCall<T>(fn: "seo-ai" | "seo-data", body: object): Promise<{ status: number; data: T | null }> {
  const { data: s } = await supabase.auth.getSession();
  try {
    const r = await fetch(`/.netlify/functions/${fn}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.session?.access_token ?? ""}` },
      body: JSON.stringify(body),
    });
    const ct = r.headers.get("content-type") ?? "";
    return { status: r.status, data: ct.includes("json") ? ((await r.json()) as T) : null };
  } catch {
    return { status: 0, data: null };
  }
}

export async function askAi<T>(task: "meta" | "qa", target: string, content: string, extra: { keyword?: string; count?: number } = {}): Promise<AiResult<T>> {
  const { status, data } = await serverCall<{ result?: T; error?: string }>("seo-ai", { task, target, content, ...extra });
  if (!data) return { ok: false, notConnected: true, error: status === 404 || status === 0 ? "ฟังก์ชัน AI ใช้ได้บนเว็บจริงหรือ Deploy Preview เท่านั้น" : `HTTP ${status}` };
  if (data.error === "not_connected") return { ok: false, notConnected: true, error: "ยังไม่ได้ใส่ ANTHROPIC_API_KEY ใน Netlify" };
  if (data.error) return { ok: false, error: data.error };
  return { ok: true, result: data.result as T };
}

/** The page's main public content as plain text (what the AI may use: nothing else). */
export function pageText(bodyHtml: string): string {
  const main = bodyHtml.match(/<main>([\s\S]*?)<\/main>/)?.[1] ?? bodyHtml;
  return main
    .replace(/<\/(p|h[1-6]|li|tr|div|section|article|details|summary|dt|dd|caption)>/g, "\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
