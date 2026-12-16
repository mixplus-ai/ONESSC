// Round 4: Search Console, GA4, Bing Webmaster Tools and PageSpeed Insights. The browser never holds a key:
// it asks the seo-data server function, which pulls the numbers and saves a snapshot row.
import { supabase } from "../supabase";
import { serverCall } from "./monitor";

export type Source = "gsc" | "ga4" | "bing" | "psi";
export interface Status { gsc: boolean; ga4: boolean; bing: boolean; psi: boolean; psi_key: boolean; ai: boolean }
export interface Snapshot { id: string; source: Source; target: string | null; data: Record<string, any>; fetched_at: string } // eslint-disable-line @typescript-eslint/no-explicit-any

/** null = server functions not reachable (e.g. local dev server) */
export async function connectionStatus(): Promise<Status | null> {
  const { data } = await serverCall<{ connected?: Status }>("seo-data", { source: "status" });
  return data?.connected ?? null;
}

export async function pull(source: Source, url?: string): Promise<{ ok: boolean; notConnected?: boolean; error?: string }> {
  const { status, data } = await serverCall<{ connected?: boolean; error?: string }>("seo-data", { source, url });
  if (!data) return { ok: false, notConnected: true, error: status === 404 || status === 0 ? "ใช้ได้บนเว็บจริงหรือ Deploy Preview เท่านั้น" : `HTTP ${status}` };
  if (data.connected === false) return { ok: false, notConnected: true, error: "ยังไม่ได้ตั้งค่า" };
  if (data.error) return { ok: false, error: data.error };
  return { ok: true };
}

/** Latest snapshot per source (and per page for PageSpeed). */
export async function latestSnapshots(): Promise<{ bySource: Partial<Record<Source, Snapshot>>; psi: Snapshot[] }> {
  const { data, error } = await supabase.from("seo_metric_snapshots").select("id,source,target,data,fetched_at").order("fetched_at", { ascending: false }).limit(300);
  if (error) throw error;
  const bySource: Partial<Record<Source, Snapshot>> = {};
  const psi = new Map<string, Snapshot>();
  for (const s of (data ?? []) as Snapshot[]) {
    if (s.source === "psi") { if (s.target && !psi.has(s.target)) psi.set(s.target, s); }
    else bySource[s.source] ??= s;
  }
  return { bySource, psi: [...psi.values()] };
}

export const fmtNum = (n: unknown) => (typeof n === "number" ? n.toLocaleString("th-TH", { maximumFractionDigits: 1 }) : "–");
export const fmtPct = (n: unknown) => (typeof n === "number" ? `${(n * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%` : "–");

/** Core Web Vitals thresholds (good / needs improvement / poor) */
export function cwvTone(metric: "lcp" | "inp" | "cls", v: number | null | undefined): "green" | "amber" | "red" | "slate" {
  if (v == null) return "slate";
  const [good, poor] = metric === "lcp" ? [2500, 4000] : metric === "inp" ? [200, 500] : [0.1, 0.25];
  return v <= good ? "green" : v <= poor ? "amber" : "red";
}
