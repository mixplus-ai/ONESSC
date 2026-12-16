// Round 4: connections to Google Search Console, GA4, Google Tag Manager, Bing Webmaster Tools, PageSpeed
// Insights and the AI assistant. Keys live in Netlify environment variables only; this page shows whether
// each one is set, pulls fresh numbers through the server and shows the last saved pull. No made-up numbers:
// anything without a connection says Not Connected / Data Unavailable.
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Badge, Button, Card, Field, Input, Loading, Select } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { loadSeoSettings, publicFetch, saveSetting } from "../../../../lib/seo/admin";
import { cwvTone, connectionStatus, fmtNum, fmtPct, latestSnapshots, pull, type Snapshot, type Source, type Status } from "../../../../lib/seo/connections";
import { listPublicUrls, type UrlEntry } from "../../../../lib/seo/resolve";
import type { SeoConfig } from "../../../../lib/seo/core";
import { errorMessage } from "../../../../lib/supabase";

const when = (d?: string) => (d ? new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "");

export function ConnectionsTab() {
  const { can } = useAuth();
  const [status, setStatus] = useState<Status | null | undefined>(undefined);
  const [snaps, setSnaps] = useState<Awaited<ReturnType<typeof latestSnapshots>> | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);
  const reload = () => latestSnapshots().then(setSnaps).catch((e) => setMsg({ tone: "red", text: errorMessage(e) }));
  useEffect(() => { connectionStatus().then(setStatus); void reload(); }, []);

  const run = async (source: Source, url?: string) => {
    setBusy(source + (url ?? "")); setMsg(null);
    const r = await pull(source, url);
    if (r.ok) { setMsg({ tone: "green", text: "ดึงข้อมูลแล้ว" }); await reload(); }
    else setMsg({ tone: r.notConnected ? "amber" : "red", text: r.notConnected ? `Not Connected: ${r.error}` : r.error ?? "ไม่สำเร็จ" });
    setBusy("");
  };
  const s = snaps?.bySource;
  const canPull = can("seo");

  return (
    <div className="space-y-5">
      {status === null && <Alert tone="amber">Data Unavailable: เครื่องนี้ไม่ได้รันผ่าน Netlify (ฟังก์ชันฝั่ง Server ใช้ได้บนเว็บจริงหรือ Deploy Preview) ข้อมูลที่เคยดึงไว้ยังแสดงด้านล่าง</Alert>}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Source title="Google Search Console" on={status?.gsc} snap={s?.gsc} busy={busy === "gsc"} onPull={canPull ? () => run("gsc") : undefined}
        setup={["GOOGLE_SERVICE_ACCOUNT_JSON (JSON ของ Service Account)", "GSC_SITE_URL เช่น sc-domain:siamsolarcell.com", "เพิ่มอีเมล Service Account เป็นผู้ใช้ (สิทธิ์อ่าน) ใน Search Console"]}>
        {s?.gsc && <>
          <Kpis items={[["Clicks", fmtNum(s.gsc.data.clicks)], ["Impressions", fmtNum(s.gsc.data.impressions)], ["CTR", fmtPct(s.gsc.data.ctr)], ["Average Position", fmtNum(s.gsc.data.position)]]} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Top title="Top Keywords" rows={s.gsc.data.top_queries} />
            <Top title="Top Pages" rows={s.gsc.data.top_pages} />
          </div>
        </>}
      </Source>

      <Source title="Google Analytics 4" on={status?.ga4} snap={s?.ga4} busy={busy === "ga4"} onPull={canPull ? () => run("ga4") : undefined}
        setup={["GOOGLE_SERVICE_ACCOUNT_JSON (ใช้ตัวเดียวกับ Search Console)", "GA4_PROPERTY_ID (ตัวเลข Property)", "เพิ่มอีเมล Service Account เป็น Viewer ใน GA4", "Measurement ID (G-…) ใส่ในช่องด้านล่าง เพื่อให้เว็บเก็บข้อมูลหลังผู้ใช้ยินยอมคุกกี้"]}>
        {s?.ga4 && <>
          <Kpis items={[["Organic Traffic (sessions)", fmtNum(s.ga4.data.organic_sessions)], ["Organic Leads (key events)", fmtNum(s.ga4.data.organic_leads)], ["Conversion Rate", fmtPct(s.ga4.data.organic_conversion_rate)], ["AI Referral Traffic", fmtNum(s.ga4.data.ai_referral_sessions)]]} />
          {(s.ga4.data.ai_sources ?? []).length > 0 && (
            <SmallTable head={["แหล่ง AI", "Sessions", "Key events"]} rows={(s.ga4.data.ai_sources as { source: string; sessions: number; key_events: number }[]).map((x) => [x.source, fmtNum(x.sessions), fmtNum(x.key_events)])} />
          )}
          <p className="text-xs text-slate-400">AI Referral = sessions ที่มาจาก ChatGPT, Perplexity, Copilot, Gemini, Claude ฯลฯ ตามชื่อแหล่งที่มาใน GA4 (ไม่ใช่จำนวนครั้งที่ AI อ้างอิงเว็บไซต์)</p>
        </>}
      </Source>

      <Source title="Bing Webmaster Tools" on={status?.bing} snap={s?.bing} busy={busy === "bing"} onPull={canPull ? () => run("bing") : undefined}
        setup={["BING_WEBMASTER_API_KEY (Settings → API access ใน Bing Webmaster)", "BING_SITE_URL เช่น https://www.siamsolarcell.com/"]}>
        {s?.bing && <>
          <Kpis items={[["Clicks (30 วัน)", fmtNum(s.bing.data.clicks)], ["Impressions (30 วัน)", fmtNum(s.bing.data.impressions)], ["Indexed Pages (Bing)", s.bing.data.indexed_pages == null ? "Data Unavailable" : fmtNum(s.bing.data.indexed_pages)]]} />
          <Top title="Top Keywords (Bing)" rows={s.bing.data.top_queries} />
        </>}
      </Source>

      <PageSpeed status={status} rows={snaps?.psi ?? []} busy={busy} onRun={canPull ? (url) => run("psi", url) : undefined} />

      <Tags />

      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold text-navy-900">ผู้ช่วย AI (Claude)</h2>
          <Conn on={status?.ai} />
        </div>
        <p className="mt-1 text-sm text-slate-500">ใช้ร่าง Title/Description และ Q&A จากเนื้อหาจริงของหน้า (ร่างเท่านั้น ต้องมีคนอนุมัติ) ตั้งค่าโดยใส่ <code>ANTHROPIC_API_KEY</code> ใน Netlify → Site configuration → Environment variables แล้ว Deploy ใหม่</p>
      </Card>

      <p className="text-xs text-slate-400">API Key ทุกตัวเก็บใน Netlify Environment Variables (ฝั่ง Server) ไม่ถูกส่งไปที่เบราว์เซอร์และไม่ได้เก็บในฐานข้อมูล ตัวเลขที่ดึงมาเก็บเป็นประวัติในระบบ เห็นได้เฉพาะผู้มีสิทธิ์ SEO ระบบไม่รับประกันอันดับการค้นหาหรือการถูก AI อ้างอิง</p>
    </div>
  );
}

function Conn({ on }: { on: boolean | undefined }) {
  return on === undefined ? <Badge>กำลังตรวจ…</Badge> : on ? <Badge tone="green">Connected</Badge> : <Badge>Not Connected</Badge>;
}

function Source({ title, on, snap, busy, onPull, setup, children }: { title: string; on: boolean | undefined; snap?: Snapshot; busy: boolean; onPull?: () => void; setup: string[]; children?: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-navy-900">{title}</h2>
        <Conn on={on} />
        {snap && <span className="text-xs text-slate-500">ดึงล่าสุด {when(snap.fetched_at)}{snap.data.period ? ` · ข้อมูล ${snap.data.period.startDate} ถึง ${snap.data.period.endDate}` : ""}</span>}
        {onPull && on && <Button className="ml-auto" variant="secondary" loading={busy} onClick={onPull}>ดึงข้อมูลล่าสุด</Button>}
      </div>
      <div className="mt-3 space-y-4">
        {snap ? children : <p className="text-sm font-medium text-slate-400">Data Unavailable</p>}
        {!on && (
          <details className="rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
            <summary className="cursor-pointer font-medium text-navy-800">วิธีเชื่อมต่อ (ตั้งค่าใน Netlify → Environment variables)</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">{setup.map((x) => <li key={x}>{x}</li>)}</ul>
          </details>
        )}
      </div>
    </Card>
  );
}

function Kpis({ items }: { items: [string, string][] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
          <p className="text-xs text-slate-500">{k}</p>
          <p className="mt-1 text-xl font-bold text-navy-900">{v}</p>
        </div>
      ))}
    </div>
  );
}

function Top({ title, rows }: { title: string; rows?: { key: string; clicks: number; impressions: number; ctr?: number; position?: number }[] }) {
  if (!rows?.length) return null;
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-slate-700">{title}</p>
      <SmallTable head={["", "Clicks", "Impr.", "Pos."]} rows={rows.slice(0, 10).map((r) => [r.key.replace(/^https?:\/\/[^/]+/, ""), fmtNum(r.clicks), fmtNum(r.impressions), fmtNum(r.position)])} />
    </div>
  );
}

function SmallTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{head.map((h, i) => <th key={i} className={i ? "px-3 py-1.5 text-right" : "px-3 py-1.5"}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={i ? "px-3 py-1.5 text-right tabular-nums" : "max-w-xs truncate px-3 py-1.5"}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function PageSpeed({ status, rows, busy, onRun }: { status: Status | null | undefined; rows: Snapshot[]; busy: string; onRun?: (url: string) => void }) {
  const [urls, setUrls] = useState<UrlEntry[]>([]);
  const [path, setPath] = useState("/");
  const [site, setSite] = useState("");
  useEffect(() => {
    listPublicUrls(publicFetch).then(setUrls);
    loadSeoSettings().then(({ cfg }) => setSite(cfg.site_url.replace(/\/+$/, "")));
  }, []);
  const ms = (v: number | null | undefined) => (v == null ? "–" : `${(v / 1000).toFixed(1)} s`);
  const cell = (metric: "lcp" | "inp" | "cls", v: number | null | undefined, text: string) => <Badge tone={cwvTone(metric, v)}>{text}</Badge>;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-navy-900">PageSpeed Insights · Core Web Vitals</h2>
        <Conn on={status === null ? false : status === undefined ? undefined : true} />
        {status && !status.psi_key && <span className="text-xs text-slate-500">ไม่มี PSI_API_KEY ใช้โควตาฟรีแบบจำกัดได้</span>}
      </div>
      {onRun && status && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Select value={path} onChange={(e) => setPath(e.target.value)} className="max-w-md flex-1">
            {urls.map((u) => <option key={u.path} value={u.path}>{u.label} ({u.path})</option>)}
          </Select>
          <Button loading={busy.startsWith("psi")} disabled={!site} onClick={() => onRun(site + path)}>วัดผลหน้านี้</Button>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">ข้อมูลผู้ใช้จริง (CrUX) แสดงเมื่อ Google มีข้อมูลผู้เข้าชมหน้านั้นมากพอ ถ้าไม่มีจะขึ้น Data Unavailable · คะแนน Lab เป็นการทดสอบจำลองของ Lighthouse · วัดจาก URL เว็บไซต์ที่ตั้งไว้ ({site || "ยังไม่ได้ตั้ง"})</p>
      {!rows.length ? <p className="mt-3 text-sm font-medium text-slate-400">Data Unavailable</p> : (
        <div className="mt-3 overflow-x-auto rounded-lg ring-1 ring-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr><th className="px-3 py-2">หน้า</th><th className="px-3 py-2">LCP (จริง)</th><th className="px-3 py-2">INP (จริง)</th><th className="px-3 py-2">CLS (จริง)</th><th className="px-3 py-2">Lab มือถือ</th><th className="px-3 py-2">Lab Desktop</th><th className="px-3 py-2">วัดเมื่อ</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const f = r.data.mobile?.field;
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono text-xs">{r.target}</td>
                    {f ? <>
                      <td className="px-3 py-2">{cell("lcp", f.lcp_ms, ms(f.lcp_ms))}</td>
                      <td className="px-3 py-2">{cell("inp", f.inp_ms, f.inp_ms == null ? "–" : `${f.inp_ms} ms`)}</td>
                      <td className="px-3 py-2">{cell("cls", f.cls, f.cls == null ? "–" : f.cls.toFixed(2))}</td>
                    </> : <td colSpan={3} className="px-3 py-2 text-xs text-slate-400">Data Unavailable (ผู้เข้าชมยังไม่พอ)</td>}
                    <td className="px-3 py-2">{r.data.mobile?.lab?.score ?? "–"}</td>
                    <td className="px-3 py-2">{r.data.desktop?.lab?.score ?? "–"}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{when(r.fetched_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Tags() {
  const { can } = useAuth();
  const [cfg, setCfg] = useState<SeoConfig | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadSeoSettings().then((s) => setCfg(s.cfg)); }, []);
  if (!cfg) return <Card className="p-5"><Loading /></Card>;
  const save = async () => {
    setBusy(true); setMsg(null);
    const ga = cfg.ga4_measurement_id.trim().toUpperCase();
    const gtm = cfg.gtm_container_id.trim().toUpperCase();
    if (ga && !/^G-[A-Z0-9]{4,20}$/.test(ga)) { setMsg({ ok: false, text: "Measurement ID ต้องขึ้นต้นด้วย G-" }); setBusy(false); return; }
    if (gtm && !/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) { setMsg({ ok: false, text: "Container ID ต้องขึ้นต้นด้วย GTM-" }); setBusy(false); return; }
    try { await saveSetting("seo_config", { ...cfg, ga4_measurement_id: ga, gtm_container_id: gtm }); setMsg({ ok: true, text: "บันทึกแล้ว ผู้เข้าชมจะเห็นตัวเลือก คุกกี้เพื่อการวิเคราะห์ ในแบนเนอร์คุกกี้ และแท็กจะโหลดหลังจากยินยอมเท่านั้น" }); }
    catch (e) { setMsg({ ok: false, text: errorMessage(e) }); }
    setBusy(false);
  };
  return (
    <Card className="p-5">
      <h2 className="font-semibold text-navy-900">แท็กบนเว็บไซต์ (GA4 / Google Tag Manager)</h2>
      <p className="mt-1 text-sm text-slate-500">ใส่เมื่อพร้อมเก็บสถิติผู้เข้าชม แท็กจะ<b>โหลดหลังผู้เข้าชมกดยินยอม “คุกกี้เพื่อการวิเคราะห์” เท่านั้น</b> (PDPA) และปิดการใช้ข้อมูลเพื่อโฆษณาไว้ ใส่อย่างใดอย่างหนึ่งก็พอ ถ้าใช้ GTM ให้ตั้ง GA4 ภายใน GTM แทน</p>
      <fieldset disabled={!can("seo")} className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="GA4 Measurement ID"><Input value={cfg.ga4_measurement_id} onChange={(e) => setCfg({ ...cfg, ga4_measurement_id: e.target.value })} placeholder="G-XXXXXXXXXX" /></Field>
        <Field label="GTM Container ID"><Input value={cfg.gtm_container_id} onChange={(e) => setCfg({ ...cfg, gtm_container_id: e.target.value })} placeholder="GTM-XXXXXXX" /></Field>
      </fieldset>
      {msg && <div className="mt-3"><Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert></div>}
      {can("seo") && <Button className="mt-3" onClick={save} loading={busy}>บันทึก</Button>}
    </Card>
  );
}
