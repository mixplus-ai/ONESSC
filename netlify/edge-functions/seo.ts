// SEO & AI Visibility Center · Netlify Edge Function (runs before the SPA rewrite).
// For every public URL it serves the built index.html with the page's own <title>, meta, canonical, Open Graph,
// hreflang, JSON-LD and readable semantic HTML, so Google, Bing and AI crawlers that don't run JavaScript see
// the real content. It also serves /robots.txt, /sitemap*.xml, /llms.txt (optional), the IndexNow key file,
// and the 301/302/410 rules from the Redirect Manager.
//
// Data is read with the PUBLIC anon key only, so row-level security keeps customers, members, dealer prices,
// claims and internal documents out of everything this function can output.
// If the database can't be reached the page is served exactly as before (no SEO extras), never broken.
import { injectHtml, isPrivatePath, robotsTxt, sitemapIndexXml, urlsetXml } from "../../src/lib/seo/core.ts";
import { llmsTxt, loadSiteCtx, resolvePage, sitemapUrls, type Fetcher, type SiteCtx } from "../../src/lib/seo/resolve.ts";

// deno-lint-ignore no-explicit-any
type Ctx = { next: () => Promise<Response>; deploy?: { context?: string } } & Record<string, any>;

const env = (k: string): string => {
  // deno-lint-ignore no-explicit-any
  const g = globalThis as any;
  return g.Netlify?.env?.get?.(k) ?? g.Deno?.env?.get?.(k) ?? "";
};

function makeFetcher(): Fetcher | null {
  const base = (env("SUPABASE_URL") || env("VITE_SUPABASE_URL")).replace(/\/+$/, "");
  const key = env("SUPABASE_ANON_KEY") || env("VITE_SUPABASE_ANON_KEY");
  if (!base || !key) return null;
  return async (q: string) => {
    try {
      const r = await fetch(`${base}/rest/v1/${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(3000) });
      if (!r.ok) { console.warn("seo fetch", r.status, q.split("?")[0]); return []; }
      return await r.json();
    } catch (e) {
      console.warn("seo fetch failed", q.split("?")[0], String(e));
      return [];
    }
  };
}

// small per-isolate caches: settings and redirects change rarely
let ctxCache: { at: number; ctx: SiteCtx } | null = null;
let redirectCache: { at: number; map: Map<string, { to: string | null; code: number }> } | null = null;
const TTL = 60_000;

async function getCtx(f: Fetcher, origin: string): Promise<SiteCtx> {
  if (ctxCache && Date.now() - ctxCache.at < TTL) return ctxCache.ctx;
  const ctx = await loadSiteCtx(f, origin);
  ctxCache = { at: Date.now(), ctx };
  return ctx;
}
async function getRedirects(f: Fetcher) {
  if (redirectCache && Date.now() - redirectCache.at < TTL) return redirectCache.map;
  const rows = await f("seo_redirects?select=from_path,to_path,status_code&is_active=eq.true&limit=5000");
  const map = new Map(rows.map((r) => [String(r.from_path), { to: r.to_path as string | null, code: Number(r.status_code) }]));
  redirectCache = { at: Date.now(), map };
  return map;
}

const CDN_CACHE = "public, durable, s-maxage=300, stale-while-revalidate=604800";
function textResponse(body: string, type: string, production: boolean, status = 200) {
  const h = new Headers({ "content-type": `${type}; charset=utf-8`, "cache-control": "public, max-age=0, must-revalidate" });
  if (production) h.set("netlify-cdn-cache-control", CDN_CACHE);
  else h.set("x-robots-tag", "noindex, nofollow");
  return new Response(body, { status, headers: h });
}

export default async (req: Request, context: Ctx) => {
  if (req.method !== "GET" && req.method !== "HEAD") return;
  const url = new URL(req.url);
  const path = url.pathname;
  const production = context.deploy?.context === "production";
  const special = path === "/robots.txt" || path === "/llms.txt" || /^\/sitemap(-[a-z]+)?\.xml$/.test(path);
  const indexNowKeyFile = /^\/[a-f0-9]{32}\.txt$/.test(path);
  // static files (js, css, images, fonts…) go straight through
  if (!special && !indexNowKeyFile && /\.[a-z0-9]{1,8}$/i.test(path)) return;

  const f = makeFetcher();
  if (!f) {
    if (path === "/robots.txt") return textResponse(production ? "User-agent: *\nAllow: /\nDisallow: /app\n" : "User-agent: *\nDisallow: /\n", "text/plain", production);
    return;
  }
  const ctx = await getCtx(f, url.origin);

  if (path === "/robots.txt") return textResponse(robotsTxt(ctx.cfg, ctx.siteUrl, production), "text/plain", production);
  if (path === "/llms.txt") {
    if (!ctx.cfg.llms_enabled) return textResponse("Not found\n", "text/plain", production, 404);
    return textResponse(await llmsTxt(f, ctx), "text/markdown", production);
  }
  if (path === "/sitemap.xml") {
    const groups = ["pages", "products", "training", "portfolio"] as const;
    const lists = await Promise.all(groups.map((g) => sitemapUrls(f, ctx, g)));
    const items = groups
      .map((g, i) => ({ loc: `${ctx.siteUrl}/sitemap-${g}.xml`, lastmod: lists[i].map((u) => u.lastmod).filter(Boolean).sort().pop() as string | undefined, n: lists[i].length }))
      .filter((x) => x.n > 0);
    return textResponse(sitemapIndexXml(items), "application/xml", production);
  }
  const sm = path.match(/^\/sitemap-(pages|products|training|portfolio)\.xml$/);
  if (sm) return textResponse(urlsetXml(await sitemapUrls(f, ctx, sm[1] as "pages")), "application/xml", production);
  if (path.startsWith("/sitemap")) return textResponse("Not found\n", "text/plain", production, 404);
  if (indexNowKeyFile) {
    const key = ctx.cfg.indexnow_key;
    if (ctx.cfg.indexnow_enabled && key && path === `/${key}.txt`) return textResponse(key, "text/plain", production);
    return;
  }

  // trailing slash → canonical form
  if (path.length > 1 && path.endsWith("/")) {
    return new Response(null, { status: 301, headers: { location: path.replace(/\/+$/, "") + url.search } });
  }
  // Redirect Manager rules (exact path, with or without the query string)
  const rules = await getRedirects(f);
  const rule = rules.get(path + url.search) ?? rules.get(path);
  if (rule) {
    if (rule.code === 410) return textResponse("Gone\n", "text/plain", production, 410);
    if (rule.to) return new Response(null, { status: rule.code, headers: { location: rule.to, "cache-control": "public, max-age=300" } });
  }

  const res = await context.next();
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  // back office / sign-in pages: no SEO content, just keep them out of every index
  if (isPrivatePath(path)) {
    const h = new Headers(res.headers);
    h.set("x-robots-tag", "noindex, nofollow");
    return new Response(res.body, { status: res.status, headers: h });
  }
  const html = await res.text();
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  if (!production) headers.set("x-robots-tag", "noindex, nofollow");
  try {
    const model = await resolvePage(f, ctx, url);
    if (!model.index && production) headers.set("x-robots-tag", model.follow ? "noindex, follow" : "noindex, nofollow");
    if (production && (model.status === 200 || model.status === 404)) headers.set("netlify-cdn-cache-control", CDN_CACHE);
    headers.set("x-seo-center", "1");
    return new Response(injectHtml(html, model, ctx.siteName), { status: model.status, headers });
  } catch (e) {
    console.error("seo render failed", path, String(e));
    return new Response(html, { status: res.status, headers });
  }
};

export const config = {
  path: "/*",
  excludedPath: ["/assets/*", "/.netlify/*"],
  cache: "manual",
  onError: "bypass",
};
