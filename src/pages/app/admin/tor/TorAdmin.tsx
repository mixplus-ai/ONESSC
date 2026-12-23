import { useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Button, Loading, PageTitle, cx } from "../../../../components/ui";
import { LangToggle } from "../../../../components/tor/TorPieces";
import { useAuth } from "../../../../lib/auth";
import { supabase } from "../../../../lib/supabase";
import { errText, useT, type TorStage } from "../../../../lib/tor";
import { TorTable } from "./TorTable";
import { TorCase } from "./TorCase";
import { DocumentsTab, LogsTab, LookupTab, ReportsTab } from "./TorTabs";
import { SettingsTab } from "./TorSettings";

type Perm = "any" | "admin" | "lookup" | "settings";
/** Big menu cards at the top (same pattern as งานบริการและเคลม). */
const MENUS: { key: string; th: string; en: string; subTh: string; subEn: string; perm: Perm }[] = [
  { key: "work", th: "งานที่ต้องทำ", en: "Work", subTh: "คิวกลาง · ตรวจสอบ · รออนุมัติ · อนุมัติ / ไม่อนุมัติ", subEn: "Queue · review · approval · results", perm: "any" },
  { key: "lookup", th: "ค้นหาโครงการ", en: "Project lookup", subTh: "ค้นจากเลขทะเบียน เลขโครงการ e-GP ชื่อโครงการ", subEn: "By registration, project, e-GP no. or name", perm: "lookup" },
  { key: "documents", th: "คำขอเอกสาร", en: "Document requests", subTh: "เอกสารที่ลูกค้าขอ · ออกเลข · แนบ PDF", subEn: "Requested documents · numbers · PDFs", perm: "admin" },
  { key: "reports", th: "รายงาน", en: "Reports", subTh: "ส่งออก Excel / CSV · บันทึกกิจกรรม", subEn: "Excel / CSV export · activity logs", perm: "any" },
  { key: "settings", th: "ตั้งค่า", en: "Settings", subTh: "อีเมล · ประเภทเอกสาร · นำเข้า SOLAR PPM", subEn: "E-mail · document types · SOLAR PPM import", perm: "settings" },
];

/** Status cards inside "งานที่ต้องทำ": new → reviewing (duplicates remarked) → decision → SPPM. */
type StatusKey = "queue" | "review" | "result" | "sppm";
const STATUS: { key: StatusKey; th: string; en: string; subTh: string; subEn: string; stages: TorStage[] }[] = [
  { key: "queue", th: "คำขอใหม่", en: "New", subTh: "ลูกค้าส่งมา · รอรับเรื่อง (FIFO)", subEn: "Sent by customers · FIFO", stages: ["queue"] },
  { key: "review", th: "กำลังตรวจสอบ", en: "Reviewing", subTh: "Admin ตรวจสอบ · รวมรายการที่อาจซ้ำ", subEn: "Admin review · incl. possible duplicates", stages: ["admin_review"] },
  { key: "result", th: "ผลการพิจารณา", en: "Decision", subTh: "รอ SSC อนุมัติ · SSC ไม่อนุมัติ (อนุมัติแล้วไปที่ส่ง SPPM)", subEn: "Waiting for SSC · rejected (approved ones move to SPPM)", stages: ["pending_approval", "approved", "rejected"] },
  { key: "sppm", th: "ส่ง SPPM อนุมัติ", en: "SPPM approval", subTh: "ตัวเลข = SPPM ยังไม่อนุมัติ · รายการที่อนุมัติแล้วยังอยู่ในลิสต์", subEn: "Number = not yet approved by SPPM · approved ones stay listed", stages: ["approved"] },
];
// old links (/app/admin/tor/queue …) still work
const OLD: Record<string, [string, StatusKey?]> = {
  overview: ["work"], all: ["work", "result"], queue: ["work", "queue"], review: ["work", "review"], duplicates: ["work", "review"],
  pending: ["work", "result"], approved: ["work", "result"], rejected: ["work", "result"], logs: ["reports"],
};

/** TOR back office (/app/admin/tor/:menu). Database policies enforce the same rights again. */
export default function TorAdmin() {
  const { tab = "work" } = useParams();
  const { t, lang } = useT();
  const { can, profile } = useAuth();
  const [sp, setSp] = useSearchParams();
  const open = sp.get("id");
  const setParam = (k: string, v: string | null) => setSp((p) => { const q = new URLSearchParams(p); if (v) q.set(k, v); else q.delete(k); return q; }, { replace: true });
  const setOpen = (id: string | null) => setParam("id", id);
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!profile) return <Loading />;
  const allow: Record<Perm, boolean> = { any: can("tor.admin") || can("tor.approve"), admin: can("tor.admin"), lookup: can("tor.admin") || can("tor.approve") || can("tor.lookup"), settings: can("tor.settings") };
  const menus = MENUS.filter((x) => allow[x.perm]);
  if (!menus.length) return <Alert tone="amber">คุณไม่มีสิทธิ์เข้าถึงหน้านี้ หากต้องการใช้งานกรุณาติดต่อ Admin</Alert>;
  if (OLD[tab]) {
    const [m, st] = OLD[tab];
    const q = new URLSearchParams(sp); if (st) q.set("s", st); if (tab === "logs") q.set("sub", "logs");
    return <Navigate to={`/app/admin/tor/${m}?${q}`} replace />;
  }
  const cur = menus.find((x) => x.key === tab);
  if (!cur) return <Navigate to={`/app/admin/tor/${menus[0].key}`} replace />;
  const changed = () => setTick((n) => n + 1);

  async function takeNext() {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("tor_take_next");
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    if (!data) { setErr(t("คิวว่าง ไม่มีรายการรอรับ", "The queue is empty")); return; }
    changed(); setOpen(data as string);
  }

  return (
    <div className="space-y-4">
      <PageTitle title={t("ลงทะเบียนขอเอกสารรับรองโครงการ", "Project certificate document requests")} subtitle={t("เลือกเมนูด้านล่าง · เริ่มจาก \"งานที่ต้องทำ\" เพื่อดูคำขอที่รอดำเนินการ", "Pick a menu below · start with \"Work\" to see what is waiting")} actions={<LangToggle />} />
      <nav className={cx("grid gap-2", menus.length >= 5 ? "sm:grid-cols-3 lg:grid-cols-5" : menus.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3")} aria-label="TOR">
        {menus.map((m) => (
          <Link key={m.key} to={`/app/admin/tor/${m.key}`}
            className={cx("rounded-2xl px-4 py-3 ring-1 transition", m.key === tab ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-navy-900 ring-slate-200 hover:ring-navy-300")}>
            <span className="block font-semibold">{lang === "en" ? m.en : m.th}</span>
            <span className={cx("mt-0.5 block truncate text-xs", m.key === tab ? "text-white/70" : "text-slate-500")}>{lang === "en" ? m.subEn : m.subTh}</span>
          </Link>
        ))}
      </nav>
      {err && <Alert>{err}</Alert>}
      {tab === "work" && <Work status={(sp.get("s") as StatusKey) || "queue"} setStatus={(s) => setParam("s", s)} admin={allow.admin} tick={tick} onOpen={setOpen} takeNext={takeNext} busy={busy} />}
      {tab === "lookup" && <LookupTab onOpen={allow.any ? setOpen : undefined} />}
      {tab === "documents" && <DocumentsTab onOpen={setOpen} tick={tick} />}
      {tab === "reports" && (
        <div className="space-y-4">
          {allow.admin && (
            <div className="flex gap-1">
              {([["", t("รายงานและส่งออก", "Reports & export")], ["logs", t("บันทึกกิจกรรม", "Activity logs")]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setParam("sub", k || null)}
                  className={cx("rounded-full px-3 py-1.5 text-xs font-semibold", (sp.get("sub") ?? "") === k ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>{label}</button>
              ))}
            </div>
          )}
          {allow.admin && sp.get("sub") === "logs" ? <LogsTab onOpen={setOpen} /> : <ReportsTab />}
        </div>
      )}
      {tab === "settings" && <SettingsTab />}
      {open && <TorCase id={open} view={tab === "work" ? sp.get("s") || "queue" : undefined} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}

function Work({ status, setStatus, admin, tick, onOpen, takeNext, busy }: {
  status: StatusKey; setStatus: (s: StatusKey) => void; admin: boolean; tick: number;
  onOpen: (id: string) => void; takeNext: () => void; busy: boolean;
}) {
  const { t, lang } = useT();
  const cur = STATUS.find((x) => x.key === status) ?? STATUS[0];
  const [n, setN] = useState<Partial<Record<StatusKey | "dups" | "pending", number>>>({});
  useEffect(() => {
    const base = () => supabase.from("tor_registrations").select("id", { count: "exact", head: true });
    const c = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
    Promise.all([
      c(base().eq("stage", "queue")), c(base().eq("stage", "admin_review")), c(base().eq("stage", "admin_review").eq("dup_flag", true)),
      c(base().in("stage", ["pending_approval", "approved", "rejected"]).is("sppm_status", null)), c(base().eq("stage", "pending_approval")), c(base().eq("sppm_status", "pending")),
    ]).then(([queue, review, dups, result, pending, sppm]) => setN({ queue, review, dups, result, pending, sppm }));
  }, [tick]);
  // small extra line under the main number
  const extra: Partial<Record<StatusKey, string | null>> = {
    review: n.dups ? t(`อาจซ้ำ ${n.dups} รายการ`, `${n.dups} possible duplicate(s)`) : null,
    result: n.pending ? t(`รออนุมัติ ${n.pending}`, `${n.pending} pending`) : null,
  };
  const hot = (k: StatusKey) => (k === "queue" && (n.queue ?? 0) > 0) || (k === "sppm" && (n.sppm ?? 0) > 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {STATUS.map((c) => (
          <button key={c.key} type="button" onClick={() => setStatus(c.key)}
            className={cx("rounded-2xl px-4 py-3 text-left ring-1 transition", c.key === cur.key ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-navy-900 ring-slate-200 hover:ring-navy-300")}>
            <span className="flex items-baseline gap-2">
              <span className={cx("text-2xl font-bold", c.key !== cur.key && hot(c.key) && "text-amber-600")}>{c.key === "sppm" ? n.sppm ?? "–" : n[c.key] ?? "–"}</span>
              {extra[c.key] && <span className={cx("rounded-full px-2 py-0.5 text-[11px] font-semibold", c.key === cur.key ? "bg-white/15 text-white" : c.key === "review" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>{extra[c.key]}</span>}
            </span>
            <span className="block text-sm font-semibold">{lang === "en" ? c.en : c.th}</span>
            <span className={cx("block truncate text-xs", c.key === cur.key ? "text-white/70" : "text-slate-500")}>{lang === "en" ? c.subEn : c.subTh}</span>
          </button>
        ))}
      </div>
      <TorTable key={cur.key} onOpen={onOpen} reloadKey={tick} stages={cur.stages} fifo={cur.key === "queue"}
        mineToggle={cur.key === "review"} sppm={cur.key === "sppm"} noSppm={cur.key === "result"} statusFirst={cur.key === "result" || cur.key === "sppm"}
        toolbar={cur.key === "queue" && admin ? <Button variant="sun" onClick={takeNext} loading={busy}>{t("รับงานถัดไป (FIFO)", "Take next (FIFO)")}</Button> : undefined} />
    </div>
  );
}
