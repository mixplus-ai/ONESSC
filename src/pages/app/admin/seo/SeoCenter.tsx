// SEO & AI Visibility Center (rounds 1–3): overview + site scan, per-page SEO, company entity, Q&A (AEO),
// experts & references (GEO), redirects, robots / AI crawlers / sitemap / llms.txt.
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Gate } from "../../../../components/AppLayout";
import { Alert, Badge, Button, Card, PageTitle, cx } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { cachedScan, scanSite, type ScanResult } from "../../../../lib/seo/admin";
import { loadRuns, type MonitorRun } from "../../../../lib/seo/monitor";
import { PagesTab } from "./PagesTab";
import { EntityTab } from "./EntityTab";
import { CrawlersTab } from "./CrawlersTab";
import { RedirectsTab } from "./RedirectsTab";
import { QaTab } from "./QaTab";
import { LibraryTab } from "./LibraryTab";
import { TechnicalTab } from "./TechnicalTab";
import { ConnectionsTab } from "./ConnectionsTab";
import { fmtNum, fmtPct, latestSnapshots, type Snapshot, type Source } from "../../../../lib/seo/connections";

type Tab = "overview" | "pages" | "technical" | "connections" | "entity" | "qa" | "library" | "redirects" | "crawlers";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "ภาพรวม" },
  { key: "pages", label: "SEO รายหน้า" },
  { key: "technical", label: "ตรวจเทคนิคและ IndexNow" },
  { key: "connections", label: "การเชื่อมต่อและสถิติ" },
  { key: "entity", label: "ข้อมูลบริษัท (Entity)" },
  { key: "qa", label: "คำถาม-คำตอบ (AEO)" },
  { key: "library", label: "ผู้เชี่ยวชาญและแหล่งอ้างอิง" },
  { key: "redirects", label: "Redirect" },
  { key: "crawlers", label: "Robots, Sitemap และ AI Crawler" },
];

export default function SeoCenter() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "overview";
  const [scan, setScan] = useState<ScanResult | null>(() => cachedScan());
  return (
    <Gate allow={can("seo") || can("seo.publish")}>
      <PageTitle
        title="SEO & AI Visibility Center"
        subtitle="จัดการ SEO, GEO และ AEO ของเว็บไซต์จากข้อมูลจริงในระบบ คะแนนในหน้านี้เป็นการประเมินภายในระบบ ไม่ใช่คะแนนจาก Google หรือแพลตฟอร์ม AI และไม่รับประกันอันดับหรือการถูกอ้างอิง"
      />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setParams({ tab: t.key }, { replace: true })}
            className={cx("rounded-full px-4 py-2 text-sm font-medium", tab === t.key ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-navy-800")}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview scan={scan} setScan={setScan} goto={(t) => setParams({ tab: t }, { replace: true })} />}
      {tab === "pages" && <PagesTab scan={scan} />}
      {tab === "technical" && <TechnicalTab scan={scan} setScan={setScan} />}
      {tab === "connections" && <ConnectionsTab />}
      {tab === "entity" && <EntityTab />}
      {tab === "qa" && <QaTab />}
      {tab === "library" && <LibraryTab />}
      {tab === "redirects" && <RedirectsTab />}
      {tab === "crawlers" && <CrawlersTab />}
    </Gate>
  );
}

// ---------------------------------------------------------------------------
type Snaps = Partial<Record<Source, Snapshot>>;
const CONNECTIONS: { name: string; source: Source | null; data: string }[] = [
  { name: "Google Search Console", source: "gsc", data: "Impressions, Clicks, CTR, Average Position, Top Keywords" },
  { name: "Google Analytics 4", source: "ga4", data: "Organic Traffic, AI Referral Traffic, Organic Leads, Conversion Rate (แท็กโหลดหลังผู้ใช้ยินยอมคุกกี้เท่านั้น)" },
  { name: "Bing Webmaster Tools", source: "bing", data: "Indexed Pages, Clicks, Impressions จาก Bing" },
  { name: "PageSpeed Insights", source: "psi", data: "Core Web Vitals (LCP, INP, CLS) รายหน้า" },
  { name: "AI Citations / Brand Mentions", source: null, data: "ยังไม่มี API ทางการจาก Google หรือแพลตฟอร์ม AI ที่ให้ข้อมูลนี้ จึงแสดงเป็น Data Unavailable" },
];
// value or null (= Data Unavailable). Every number comes from a saved pull, never estimated.
const METRICS: { label: string; get: (s: Snaps) => string | null }[] = [
  { label: "Indexed Pages (Bing)", get: (s) => (s.bing?.data.indexed_pages != null ? fmtNum(s.bing.data.indexed_pages) : null) },
  { label: "Organic Traffic", get: (s) => (s.ga4 ? fmtNum(s.ga4.data.organic_sessions) : null) },
  { label: "Impressions (Google)", get: (s) => (s.gsc ? fmtNum(s.gsc.data.impressions) : null) },
  { label: "Clicks (Google)", get: (s) => (s.gsc ? fmtNum(s.gsc.data.clicks) : null) },
  { label: "CTR", get: (s) => (s.gsc ? fmtPct(s.gsc.data.ctr) : null) },
  { label: "Average Position", get: (s) => (s.gsc?.data.position != null ? fmtNum(s.gsc.data.position) : null) },
  { label: "Top Keyword", get: (s) => s.gsc?.data.top_queries?.[0]?.key ?? null },
  { label: "AI Referral Traffic", get: (s) => (s.ga4 ? fmtNum(s.ga4.data.ai_referral_sessions) : null) },
  { label: "AI Citations", get: () => null },
  { label: "Brand Mentions", get: () => null },
  { label: "Organic Leads", get: (s) => (s.ga4 ? fmtNum(s.ga4.data.organic_leads) : null) },
  { label: "Conversion Rate", get: (s) => (s.ga4 ? fmtPct(s.ga4.data.organic_conversion_rate) : null) },
];

const tone = (n: number) => (n >= 80 ? "green" : n >= 60 ? "amber" : "red") as "green" | "amber" | "red";

function Overview({ scan, setScan, goto }: { scan: ScanResult | null; setScan: (s: ScanResult) => void; goto: (t: Tab) => void }) {
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState("");
  const [last, setLast] = useState<MonitorRun | null | undefined>(undefined);
  const [snaps, setSnaps] = useState<Snaps>({});
  useEffect(() => {
    loadRuns(1).then((r) => setLast(r[0] ?? null)).catch(() => setLast(null));
    latestSnapshots().then((x) => setSnaps({ ...x.bySource, ...(x.psi[0] ? { psi: x.psi[0] } : {}) })).catch(() => undefined);
  }, []);
  const run = async () => {
    setErr("");
    setBusy({ done: 0, total: 0 });
    try {
      setScan(await scanSite((done, total) => setBusy({ done, total })));
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    }
    setBusy(null);
  };
  const rows = scan?.rows ?? [];
  const indexed = rows.filter((r) => r.index && r.status === 200);
  const avg = (k: "seo" | "ai") => (indexed.length ? Math.round(indexed.reduce((s, r) => s + r[k], 0) / indexed.length) : 0);
  const count = (fn: (r: (typeof rows)[number]) => boolean) => rows.filter(fn).length;
  const alerts = scan
    ? [
        { n: count((r) => r.problems.some((p) => p.startsWith("Meta Description"))), label: "หน้าที่ Meta Description ไม่เหมาะสม" },
        { n: count((r) => r.problems.some((p) => p.startsWith("SEO Title"))), label: "หน้าที่ SEO Title ไม่เหมาะสม" },
        { n: count((r) => r.missingAlt > 0), label: "หน้าที่มีรูปไม่มี Alt Text" },
        { n: count((r) => r.ldErrors > 0), label: "หน้าที่ Structured Data ผิดพลาด" },
        { n: scan.duplicateTitles.length, label: "กลุ่ม Title ซ้ำกัน" },
        { n: scan.duplicateDescriptions.length, label: "กลุ่ม Description ซ้ำกัน" },
        { n: scan.brokenLinks.length, label: "ลิงก์ภายในที่เสีย" },
        { n: scan.orphans.length, label: "หน้าที่ไม่มีลิงก์จากหน้าอื่น (Orphan)" },
        { n: scan.reviewDue.length, label: "หน้าที่ถึงกำหนดทบทวนข้อมูล" },
        { n: count((r) => r.status !== 200), label: "หน้าที่ HTTP Status ไม่ใช่ 200" },
      ]
    : [];
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="font-semibold text-navy-900">สแกนทั้งเว็บไซต์</h2>
            <p className="text-sm text-slate-500">
              อ่านทุกหน้าสาธารณะแบบเดียวกับ Crawler (ไม่ล็อกอิน) แล้วตรวจ Metadata, Structured Data, ลิงก์ภายใน, เนื้อหาซ้ำ และความพร้อมให้ AI อ้างอิง
              {scan && <> · สแกนล่าสุด {new Date(scan.at).toLocaleString("th-TH")} ({rows.length} หน้า)</>}
            </p>
          </div>
          <Button className="ml-auto" onClick={run} loading={!!busy}>
            {busy ? `กำลังสแกน ${busy.done}/${busy.total || "…"}` : scan ? "สแกนใหม่" : "เริ่มสแกน"}
          </Button>
        </div>
        {err && <div className="mt-3"><Alert>{err}</Alert></div>}
      </Card>

      {last !== undefined && (
        <Card className="flex flex-wrap items-center gap-3 p-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-navy-900">ตรวจ Technical SEO ล่าสุด</h2>
            <p className="text-sm text-slate-500">{last ? `${new Date(last.started_at).toLocaleString("th-TH")} · ${last.pages} หน้า` : "ยังไม่เคยตรวจจากเว็บจริง"}</p>
          </div>
          {last && (["error", "warn", "info"] as const).map((l) => (
            <Badge key={l} tone={l === "error" ? (last.summary.error ? "red" : "green") : l === "warn" ? "amber" : "slate"}>
              {l === "error" ? "ต้องแก้" : l === "warn" ? "ควรแก้" : "แนะนำ"} {last.summary[l] ?? 0}
            </Badge>
          ))}
          <Button variant="secondary" onClick={() => goto("technical")}>ดูรายละเอียด</Button>
        </Card>
      )}

      {scan && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="SEO Health Score" value={`${avg("seo")}`} sub="เฉลี่ยหน้าที่เปิด Index (ประเมินภายในระบบ)" tone={tone(avg("seo"))} />
          <Stat label="AI Citation Readiness" value={`${avg("ai")}`} sub="ความพร้อมให้ AI อ้างอิง (ประเมินภายในระบบ)" tone={tone(avg("ai"))} />
          <Stat label="หน้าที่เปิดให้ Index" value={`${indexed.length}`} sub={`จากทั้งหมด ${rows.length} หน้าในระบบ (ยังไม่ใช่จำนวนที่ Google Index จริง)`} />
          <Stat label="หน้าที่คะแนน SEO ต่ำกว่า 60" value={`${count((r) => r.index && r.seo < 60)}`} sub="แก้ได้ที่แท็บ SEO รายหน้า" tone={count((r) => r.index && r.seo < 60) ? "amber" : "green"} />
        </div>
      )}

      {scan && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-navy-900">การแจ้งเตือน</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {alerts.map((a) => (
              <li key={a.label} className="flex items-center gap-2 text-sm">
                <Badge tone={a.n ? "amber" : "green"}>{a.n}</Badge>
                <span className={a.n ? "text-slate-800" : "text-slate-400"}>{a.label}</span>
              </li>
            ))}
          </ul>
          {(scan.brokenLinks.length > 0 || scan.duplicateTitles.length > 0 || scan.reviewDue.length > 0) && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-medium text-navy-700">ดูรายละเอียด</summary>
              <div className="mt-2 space-y-3 text-slate-700">
                {scan.brokenLinks.length > 0 && <div><b>ลิงก์เสีย</b><ul className="list-disc pl-5">{scan.brokenLinks.slice(0, 50).map((b, i) => <li key={i}>{b.from} → {b.to}</li>)}</ul></div>}
                {scan.duplicateTitles.length > 0 && <div><b>Title ซ้ำ</b><ul className="list-disc pl-5">{scan.duplicateTitles.map((g, i) => <li key={i}>{g.join(", ")}</li>)}</ul></div>}
                {scan.duplicateDescriptions.length > 0 && <div><b>Description ซ้ำ</b><ul className="list-disc pl-5">{scan.duplicateDescriptions.map((g, i) => <li key={i}>{g.join(", ")}</li>)}</ul></div>}
                {scan.orphans.length > 0 && <div><b>Orphan</b><ul className="list-disc pl-5">{scan.orphans.map((p) => <li key={p}>{p}</li>)}</ul></div>}
                {scan.reviewDue.length > 0 && <div><b>ถึงกำหนดทบทวน</b><ul className="list-disc pl-5">{scan.reviewDue.map((p) => <li key={p.path}>{p.path} (กำหนด {p.due})</li>)}</ul></div>}
              </div>
            </details>
          )}
          <Button variant="secondary" className="mt-4" onClick={() => goto("pages")}>ไปแก้ SEO รายหน้า</Button>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="font-semibold text-navy-900">ข้อมูลจาก Search Engine และ Analytics</h2>
        <p className="mb-3 text-sm text-slate-500">ตัวเลขทุกตัวมาจากบริการภายนอกที่เชื่อมต่อไว้ (ข้อมูลที่ดึงล่าสุด ช่วง 28–30 วัน) ระบบไม่สร้างตัวเลขจำลองขึ้นเอง ตั้งค่าและดึงข้อมูลได้ที่แท็บ การเชื่อมต่อและสถิติ</p>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {METRICS.map((m) => {
            const v = m.get(snaps);
            return (
              <div key={m.label} className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="text-xs text-slate-500">{m.label}</p>
                <p className={cx("mt-1 truncate font-semibold", v == null ? "text-sm text-slate-400" : "text-lg text-navy-900")}>{v ?? "Data Unavailable"}</p>
              </div>
            );
          })}
        </div>
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {CONNECTIONS.map((c) => (
            <li key={c.name} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-medium text-slate-800">{c.name}</span>
              {c.source && snaps[c.source] ? <Badge tone="green">มีข้อมูล · {new Date(snaps[c.source]!.fetched_at).toLocaleDateString("th-TH")}</Badge> : <Badge tone="slate">{c.source ? "Not Connected" : "Data Unavailable"}</Badge>}
              <span className="w-full text-xs text-slate-500 sm:ml-auto sm:w-auto">{c.data}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Stat({ label, value, sub, tone: t }: { label: string; value: string; sub: string; tone?: "green" | "amber" | "red" }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cx("mt-1 text-3xl font-bold", t === "green" ? "text-emerald-600" : t === "amber" ? "text-amber-600" : t === "red" ? "text-red-600" : "text-navy-900")}>{value}</p>
      <p className="mt-1 text-xs text-slate-500">{sub}</p>
    </Card>
  );
}
