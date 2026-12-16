// POST /.netlify/functions/seo-data  { source: "status" | "gsc" | "ga4" | "bing" | "psi", url?: string }
// Pulls real numbers from Google Search Console, Google Analytics 4 (Data API), Bing Webmaster Tools and
// PageSpeed Insights, and saves each pull in seo_metric_snapshots (as the caller, RLS: perm seo).
// Keys stay in Netlify environment variables (never sent to the browser):
//   GOOGLE_SERVICE_ACCOUNT_JSON  service account JSON (added as a user in Search Console and GA4)
//   GSC_SITE_URL                 e.g. sc-domain:example.com or https://www.example.com/
//   GA4_PROPERTY_ID              numeric GA4 property id
//   BING_WEBMASTER_API_KEY       Bing Webmaster Tools API key;  BING_SITE_URL  e.g. https://www.example.com/
//   PSI_API_KEY                  optional (PageSpeed works without it, with a small daily quota)
// A source without its keys answers { connected: false } and the SEO Center shows "Not Connected".
import { createSign } from "node:crypto";
import { asCaller, env, json, requirePerm } from "../lib/seo-auth.mts";

type Row = Record<string, unknown>;
const AI_SOURCES = "chatgpt|openai|perplexity|copilot|gemini|bard|claude|anthropic|you\\.com|deepseek|meta\\.ai|grok";

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

function configured() {
  return {
    gsc: !!(env("GOOGLE_SERVICE_ACCOUNT_JSON") && env("GSC_SITE_URL")),
    ga4: !!(env("GOOGLE_SERVICE_ACCOUNT_JSON") && env("GA4_PROPERTY_ID")),
    bing: !!(env("BING_WEBMASTER_API_KEY") && env("BING_SITE_URL")),
    psi: true,
    psi_key: !!env("PSI_API_KEY"),
    ai: !!env("ANTHROPIC_API_KEY"),
  };
}

// ---------------------------------------------------------------- Google service account → access token
async function googleToken(scope: string): Promise<string> {
  const sa = JSON.parse(env("GOOGLE_SERVICE_ACCOUNT_JSON") ?? "{}") as { client_email?: string; private_key?: string };
  if (!sa.client_email || !sa.private_key) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON ไม่ถูกต้อง");
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const j = (await r.json()) as { access_token?: string; error_description?: string };
  if (!j.access_token) throw new Error(`Google: ${j.error_description ?? r.status}`);
  return j.access_token;
}

async function gsc(): Promise<Row> {
  const token = await googleToken("https://www.googleapis.com/auth/webmasters.readonly");
  const site = encodeURIComponent(env("GSC_SITE_URL")!);
  const q = async (body: Row) => {
    const r = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${site}/searchAnalytics/query`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const j = (await r.json()) as { rows?: Row[]; error?: { message?: string } };
    if (!r.ok) throw new Error(`Search Console: ${j.error?.message ?? r.status}`);
    return j.rows ?? [];
  };
  // Search Console data lags ~2–3 days
  const range = { startDate: day(-30), endDate: day(-3) };
  const [total, queries, pages] = await Promise.all([
    q({ ...range }),
    q({ ...range, dimensions: ["query"], rowLimit: 25 }),
    q({ ...range, dimensions: ["page"], rowLimit: 25 }),
  ]);
  const t = (total[0] ?? {}) as Row;
  const pick = (r: Row) => ({ key: (r.keys as string[])[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position });
  return { period: range, clicks: t.clicks ?? 0, impressions: t.impressions ?? 0, ctr: t.ctr ?? 0, position: t.position ?? null, top_queries: queries.map(pick), top_pages: pages.map(pick) };
}

async function ga4(): Promise<Row> {
  const token = await googleToken("https://www.googleapis.com/auth/analytics.readonly");
  const prop = env("GA4_PROPERTY_ID")!.replace(/\D/g, "");
  const report = async (body: Row) => {
    const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ dateRanges: [{ startDate: "28daysAgo", endDate: "yesterday" }], ...body }),
    });
    const j = (await r.json()) as { rows?: { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }[]; error?: { message?: string } };
    if (!r.ok) throw new Error(`GA4: ${j.error?.message ?? r.status}`);
    return (j.rows ?? []).map((x) => ({ dim: x.dimensionValues?.map((d) => d.value) ?? [], val: x.metricValues?.map((m) => Number(m.value)) ?? [] }));
  };
  const [channels, ai] = await Promise.all([
    report({ dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }, { name: "keyEvents" }, { name: "totalUsers" }] }),
    report({
      dimensions: [{ name: "sessionSource" }], metrics: [{ name: "sessions" }, { name: "keyEvents" }],
      dimensionFilter: { filter: { fieldName: "sessionSource", stringFilter: { matchType: "PARTIAL_REGEXP", value: AI_SOURCES, caseSensitive: false } } },
      limit: 50,
    }),
  ]);
  const organic = channels.find((c) => c.dim[0] === "Organic Search");
  const all = channels.reduce((s, c) => ({ sessions: s.sessions + (c.val[0] ?? 0), events: s.events + (c.val[1] ?? 0) }), { sessions: 0, events: 0 });
  return {
    period: { startDate: day(-28), endDate: day(-1) },
    organic_sessions: organic?.val[0] ?? 0,
    organic_leads: organic?.val[1] ?? 0,
    organic_conversion_rate: organic?.val[0] ? (organic.val[1] ?? 0) / organic.val[0] : null,
    all_sessions: all.sessions,
    ai_referral_sessions: ai.reduce((s, x) => s + (x.val[0] ?? 0), 0),
    ai_sources: ai.map((x) => ({ source: x.dim[0], sessions: x.val[0], key_events: x.val[1] })),
    channels: channels.map((c) => ({ channel: c.dim[0], sessions: c.val[0], key_events: c.val[1] })),
  };
}

async function bing(): Promise<Row> {
  const base = "https://ssl.bing.com/webmaster/api.svc/json";
  const qs = `siteUrl=${encodeURIComponent(env("BING_SITE_URL")!)}&apikey=${encodeURIComponent(env("BING_WEBMASTER_API_KEY")!)}`;
  const get = async (m: string) => {
    const r = await fetch(`${base}/${m}?${qs}`);
    if (!r.ok) throw new Error(`Bing: ${r.status}`);
    return ((await r.json()) as { d?: Row[] }).d ?? [];
  };
  const [traffic, queries, crawl] = await Promise.all([get("GetRankAndTrafficStats"), get("GetQueryStats"), get("GetCrawlStats")]);
  const msDate = (v: unknown) => Number(String(v).match(/\d+/)?.[0] ?? 0);
  const since = Date.now() - 30 * 864e5;
  const recent = traffic.filter((x) => msDate(x.Date) >= since);
  const lastCrawl = [...crawl].sort((a, b) => msDate(b.Date) - msDate(a.Date))[0];
  return {
    period: { startDate: day(-30), endDate: day(0) },
    clicks: recent.reduce((s, x) => s + Number(x.Clicks ?? 0), 0),
    impressions: recent.reduce((s, x) => s + Number(x.Impressions ?? 0), 0),
    indexed_pages: lastCrawl ? Number(lastCrawl.InIndex ?? 0) : null,
    top_queries: queries.slice(0, 25).map((x) => ({ key: x.Query, clicks: x.Clicks, impressions: x.Impressions, position: x.AvgImpressionPosition })),
  };
}

async function psi(url: string): Promise<Row> {
  const key = env("PSI_API_KEY");
  const run = async (strategy: "mobile" | "desktop") => {
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=${strategy}&category=PERFORMANCE${key ? `&key=${key}` : ""}`);
    const j = (await r.json()) as Row & { error?: { message?: string } };
    if (!r.ok) throw new Error(`PageSpeed: ${j.error?.message ?? r.status}`);
    const field = ((j.loadingExperience as Row)?.metrics ?? {}) as Record<string, { percentile?: number; category?: string }>;
    const lh = (j.lighthouseResult ?? {}) as { categories?: { performance?: { score?: number } }; audits?: Record<string, { numericValue?: number }> };
    return {
      // real-user (CrUX) data when Google has enough visits for this URL; null otherwise
      field: Object.keys(field).length ? {
        lcp_ms: field.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
        inp_ms: field.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
        cls: field.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile != null ? field.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : null,
        category: (j.loadingExperience as Row)?.overall_category ?? null,
      } : null,
      lab: {
        score: lh.categories?.performance?.score != null ? Math.round(lh.categories.performance.score * 100) : null,
        lcp_ms: lh.audits?.["largest-contentful-paint"]?.numericValue ?? null,
        cls: lh.audits?.["cumulative-layout-shift"]?.numericValue ?? null,
        tbt_ms: lh.audits?.["total-blocking-time"]?.numericValue ?? null,
      },
    };
  };
  const [mobile, desktop] = await Promise.all([run("mobile"), run("desktop")]);
  return { url, mobile, desktop };
}

export default async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = await requirePerm(req, "seo");
  if (!token) return json({ error: "ต้องมีสิทธิ์ SEO" }, 403);
  let body: Row = {};
  try { body = await req.json(); } catch { /* empty */ }
  const source = String(body.source ?? "status");
  const cfg = configured();
  if (source === "status") return json({ connected: cfg });

  if (source !== "psi" && !cfg[source as "gsc" | "ga4" | "bing"]) return json({ connected: false });
  let data: Row;
  let target: string | null = null;
  try {
    if (source === "gsc") data = await gsc();
    else if (source === "ga4") data = await ga4();
    else if (source === "bing") data = await bing();
    else if (source === "psi") {
      const u = new URL(String(body.url ?? ""));
      if (!/^https?:$/.test(u.protocol)) return json({ error: "URL ไม่ถูกต้อง" }, 400);
      target = u.pathname + u.search;
      data = await psi(u.toString());
    } else return json({ error: "unknown source" }, 400);
  } catch (e) {
    return json({ connected: true, error: e instanceof Error ? e.message : String(e) }, 502);
  }
  const saved = await asCaller(token, "seo_metric_snapshots", {
    method: "POST", headers: { prefer: "return=representation" }, body: JSON.stringify({ source, target, data }),
  });
  return json({ connected: true, data, saved: saved.ok });
};
