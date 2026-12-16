// Round 3: Technical SEO monitor (live checks of what the site really serves, saved for the whole team)
// and IndexNow (search engines are told about published / edited / removed pages automatically).
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Loading, Select } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { loadSeoSettings, scanSite, type ScanResult } from "../../../../lib/seo/admin";
import { CHECK_LABEL, edgeAvailable, flushIndexNow, liveCheck, loadIndexNow, loadRuns, queueAllForIndexNow, saveRun, type Level, type MonitorRun, type QueueRow } from "../../../../lib/seo/monitor";
import { errorMessage } from "../../../../lib/supabase";

const LEVEL: Record<Level, { label: string; tone: "red" | "amber" | "slate" }> = {
  error: { label: "ต้องแก้", tone: "red" },
  warn: { label: "ควรแก้", tone: "amber" },
  info: { label: "แนะนำ", tone: "slate" },
};
const when = (d: string) => new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });

export function TechnicalTab({ scan, setScan }: { scan: ScanResult | null; setScan: (s: ScanResult) => void }) {
  return (
    <div className="space-y-5">
      <Monitor scan={scan} setScan={setScan} />
      <IndexNow />
    </div>
  );
}

function Monitor({ scan, setScan }: { scan: ScanResult | null; setScan: (s: ScanResult) => void }) {
  const { can } = useAuth();
  const [runs, setRuns] = useState<MonitorRun[] | null>(null);
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState<string>("");
  const [err, setErr] = useState("");
  const [edge, setEdge] = useState<boolean | null>(null);
  const [level, setLevel] = useState<"" | Level>("");
  const [check, setCheck] = useState("");
  useEffect(() => {
    loadRuns().then(setRuns).catch((e) => { setErr(errorMessage(e)); setRuns([]); });
    edgeAvailable().then(setEdge);
  }, []);

  const run = async () => {
    setErr("");
    try {
      setBusy("ตรวจเนื้อหาทุกหน้า…");
      const s = await scanSite((d, t) => setBusy(`ตรวจเนื้อหา ${d}/${t}`));
      setScan(s);
      const r = await liveCheck(s, (d, t) => setBusy(`ตรวจหน้าเว็บจริง ${d}/${t}`));
      setBusy("บันทึกผล…");
      await saveRun(r);
      setRuns(await loadRuns());
      setPick(0);
    } catch (e) { setErr(errorMessage(e)); }
    setBusy("");
  };

  const cur = runs?.[pick];
  const prev = runs?.[pick + 1];
  const issues = useMemo(() => (cur?.issues ?? []).filter((x) => (!level || x.level === level) && (!check || x.check === check)), [cur, level, check]);
  const checks = useMemo(() => [...new Set((cur?.issues ?? []).map((x) => x.check))], [cur]);
  const delta = (k: string) => (cur && prev ? (cur.summary[k] ?? 0) - (prev.summary[k] ?? 0) : 0);

  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-navy-900">ตรวจ Technical SEO</h2>
          <p className="text-sm text-slate-500">เปิดทุก URL ใน Sitemap จากเว็บจริง ตรวจสถานะ HTTP, Redirect, Canonical, noindex, Title, Description, H1, Alt, JSON-LD, robots.txt, Sitemap, กฎ Redirect และลิงก์ภายใน ผลบันทึกไว้ให้ทั้งทีมดู</p>
        </div>
        {can("seo") && <Button onClick={run} loading={!!busy} disabled={edge === false}>{busy || "ตรวจตอนนี้"}</Button>}
      </div>
      {edge === false && <div className="p-4"><Alert tone="amber">Data Unavailable: เครื่องนี้ไม่ได้รันผ่าน Netlify Edge (เช่น เปิดจากเครื่องนักพัฒนา) ตรวจได้บนเว็บจริงหรือ Deploy Preview เท่านั้น</Alert></div>}
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {!runs ? <Loading /> : !runs.length ? <div className="p-6"><Empty>ยังไม่เคยตรวจ กด ตรวจตอนนี้</Empty></div> : cur && (
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">ผลการตรวจ</span>
            <Select value={String(pick)} onChange={(e) => setPick(Number(e.target.value))} className="w-auto">
              {runs.map((r, k) => <option key={r.id ?? k} value={k}>{when(r.started_at)} · {r.pages} หน้า</option>)}
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["error", "warn", "info"] as Level[]).map((l) => (
              <button key={l} type="button" onClick={() => setLevel(level === l ? "" : l)}
                className={`rounded-xl p-4 text-left ring-1 ${level === l ? "ring-2 ring-navy-600" : "ring-slate-200"} bg-white`}>
                <p className="text-xs text-slate-500">{LEVEL[l].label}</p>
                <p className={`text-2xl font-bold ${l === "error" ? "text-red-600" : l === "warn" ? "text-amber-600" : "text-slate-700"}`}>{cur.summary[l] ?? 0}</p>
                {prev && <p className="text-xs text-slate-400">{delta(l) === 0 ? "เท่ากับครั้งก่อน" : delta(l) > 0 ? `เพิ่มขึ้น ${delta(l)} จากครั้งก่อน` : `ลดลง ${-delta(l)} จากครั้งก่อน`}</p>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setCheck("")} className={`rounded-full px-3 py-1 text-xs ${!check ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-600"}`}>ทุกหัวข้อ</button>
            {checks.map((c) => (
              <button key={c} type="button" onClick={() => setCheck(check === c ? "" : c)} className={`rounded-full px-3 py-1 text-xs ${check === c ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-600"}`}>
                {CHECK_LABEL[c] ?? c} ({cur.summary[c] ?? 0})
              </button>
            ))}
          </div>
          {!issues.length ? <Empty>ไม่พบปัญหาในหัวข้อนี้</Empty> : (
            <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-2">ระดับ</th><th className="px-3 py-2">หัวข้อ</th><th className="px-3 py-2">หน้า</th><th className="px-3 py-2">รายละเอียด</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {issues.slice(0, 500).map((x, k) => (
                    <tr key={k}>
                      <td className="px-3 py-2"><Badge tone={LEVEL[x.level].tone}>{LEVEL[x.level].label}</Badge></td>
                      <td className="px-3 py-2 whitespace-nowrap">{CHECK_LABEL[x.check] ?? x.check}</td>
                      <td className="px-3 py-2 font-mono text-xs"><a href={x.path} target="_blank" rel="noreferrer" className="hover:underline">{x.path}</a></td>
                      <td className="px-3 py-2 text-slate-600">{x.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-400">Core Web Vitals (LCP, INP, CLS) จะมาจาก PageSpeed Insights ในรอบถัดไป ตอนนี้แสดงเฉพาะเวลาตอบของเซิร์ฟเวอร์ที่ช้ากว่า 2 วินาที{scan ? "" : " · ยังไม่มีผลตรวจเนื้อหาในเครื่องนี้"}</p>
        </div>
      )}
    </Card>
  );
}

function IndexNow() {
  const { can } = useAuth();
  const [state, setState] = useState<{ pending: number; recent: QueueRow[] } | null>(null);
  const [cfg, setCfg] = useState<{ enabled: boolean; site: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const load = () => {
    loadIndexNow().then(setState).catch((e) => setMsg({ tone: "red", text: errorMessage(e) }));
    loadSeoSettings().then(({ cfg }) => setCfg({ enabled: cfg.indexnow_enabled, site: cfg.site_url }));
  };
  useEffect(load, []);
  const act = async (label: string, fn: () => Promise<string>) => {
    setBusy(label); setMsg(null);
    try { setMsg({ tone: "green", text: await fn() }); load(); } catch (e) { setMsg({ tone: "red", text: errorMessage(e) }); }
    setBusy("");
  };
  const sentOk = (r: QueueRow) => r.status != null && r.status >= 200 && r.status < 300;
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-navy-900">IndexNow (Bing, Copilot, Yandex, Naver, Seznam)</h2>
          <p className="text-sm text-slate-500">ทุกครั้งที่เผยแพร่ แก้ หรือซ่อนสินค้า แพ็กเกจ หลักสูตร ผลงาน หน้าเว็บ Q&A หรือ SEO รายหน้า ระบบจะเข้าคิวและส่งให้ IndexNow ทุก 10 นาทีจากเซิร์ฟเวอร์ Google ไม่ใช้ IndexNow (ใช้ Sitemap แทน)</p>
        </div>
        {can("seo") && cfg?.enabled && (
          <div className="flex gap-2">
            <Button variant="secondary" loading={busy === "all"} onClick={() => act("all", async () => `เข้าคิว ${await queueAllForIndexNow()} หน้า`)}>ส่งทุกหน้า</Button>
            <Button loading={busy === "flush"} onClick={() => act("flush", async () => `ส่งแล้ว ${await flushIndexNow()} URL`)}>ส่งตอนนี้</Button>
          </div>
        )}
      </div>
      <div className="space-y-3 p-4">
        {cfg && !cfg.enabled && <Alert tone="amber">IndexNow ปิดอยู่ เปิดได้ที่แท็บ Robots, Sitemap และ AI Crawler · ควรเปิดเมื่อเว็บใช้โดเมนจริงแล้ว ({cfg.site || "ยังไม่ได้ตั้ง URL เว็บไซต์"})</Alert>}
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {!state ? <Loading /> : (
          <>
            <p className="text-sm text-slate-600">รอส่ง <b>{state.pending}</b> URL</p>
            {!state.recent.length ? <Empty>ยังไม่มีรายการ</Empty> : (
              <div className="max-h-80 overflow-auto rounded-xl ring-1 ring-slate-200">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-2">URL</th><th className="px-3 py-2">เหตุผล</th><th className="px-3 py-2">เข้าคิว</th><th className="px-3 py-2">ผล</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.recent.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-1.5 font-mono text-xs">{r.path}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-500">{r.reason}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-500">{when(r.queued_at)}</td>
                        <td className="px-3 py-1.5">
                          {!r.sent_at ? (r.error ? <Badge tone="red">{r.error}</Badge> : <Badge>รอส่ง</Badge>)
                            : sentOk(r) ? <Badge tone="green">ส่งแล้ว ({r.status})</Badge>
                            : r.status ? <Badge tone="red">{r.status}{r.error ? ` ${r.error}` : ""}</Badge>
                            : <Badge tone="amber">ส่งแล้ว รอผล</Badge>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
