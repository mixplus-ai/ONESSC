import { useEffect, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, Loading, PageTitle } from "../../../../components/ui";
import { LangToggle } from "../../../../components/tor/TorPieces";
import { useAuth } from "../../../../lib/auth";
import { supabase } from "../../../../lib/supabase";
import { errText, useT } from "../../../../lib/tor";
import { TorTable } from "./TorTable";
import { TorCase } from "./TorCase";
import { DocumentsTab, DuplicatesTab, LogsTab, LookupTab, ReportsTab } from "./TorTabs";
import { SettingsTab } from "./TorSettings";

const TABS: { key: string; th: string; en: string; perm: "any" | "admin" | "lookup" | "settings" }[] = [
  { key: "overview", th: "ภาพรวม", en: "Overview Dashboard", perm: "any" },
  { key: "all", th: "ทั้งหมด", en: "All Registrations", perm: "any" },
  { key: "lookup", th: "ค้นหาโครงการ", en: "Project Lookup", perm: "lookup" },
  { key: "queue", th: "คิวกลาง", en: "Registration Queue", perm: "admin" },
  { key: "duplicates", th: "ตรวจความซ้ำ", en: "Duplicate Check", perm: "admin" },
  { key: "review", th: "Admin ตรวจสอบ", en: "Admin Review", perm: "admin" },
  { key: "pending", th: "รออนุมัติ", en: "Pending Approval", perm: "any" },
  { key: "approved", th: "อนุมัติแล้ว", en: "Approved Projects", perm: "any" },
  { key: "rejected", th: "ไม่อนุมัติ", en: "Rejected Projects", perm: "any" },
  { key: "documents", th: "คำขอเอกสาร", en: "Document Requests", perm: "admin" },
  { key: "reports", th: "รายงาน", en: "Reports & Export", perm: "any" },
  { key: "logs", th: "บันทึกกิจกรรม", en: "Activity Logs", perm: "admin" },
  { key: "settings", th: "ตั้งค่า", en: "TOR Settings", perm: "settings" },
];

/** TOR back office (/app/admin/tor/:tab). Database policies enforce the same rights again. */
export default function TorAdmin() {
  const { tab = "overview" } = useParams();
  const { t, lang } = useT();
  const { can, profile } = useAuth();
  const [sp, setSp] = useSearchParams();
  const open = sp.get("id");
  const setOpen = (id: string | null) => setSp((p) => { const q = new URLSearchParams(p); if (id) q.set("id", id); else q.delete("id"); return q; }, { replace: true });
  const [tick, setTick] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!profile) return <Loading />;
  const allow = { any: can("tor.admin") || can("tor.approve"), admin: can("tor.admin"), lookup: can("tor.admin") || can("tor.approve") || can("tor.lookup"), settings: can("tor.settings") };
  const visible = TABS.filter((x) => allow[x.perm]);
  if (!visible.length) return <Alert tone="amber">คุณไม่มีสิทธิ์เข้าถึงหน้านี้ หากต้องการใช้งานกรุณาติดต่อ Admin</Alert>;
  const cur = visible.find((x) => x.key === tab);
  if (!cur) return <Navigate to={`/app/admin/tor/${visible[0].key}`} replace />;
  const changed = () => setTick((n) => n + 1);

  async function takeNext() {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("tor_take_next");
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    if (!data) { setErr(t("คิวว่าง ไม่มีรายการรอรับ", "The queue is empty")); return; }
    changed(); setOpen(data as string);
  }

  const table = (props: Partial<Parameters<typeof TorTable>[0]>) => <TorTable onOpen={setOpen} reloadKey={tick} {...props} />;
  return (
    <div className="space-y-5">
      <PageTitle title={`TOR · ${lang === "en" ? cur.en : `${cur.en} (${cur.th})`}`} subtitle={t("ลงทะเบียนโครงการ TOR · คิวกลาง FIFO → Admin ตรวจสอบ → ผู้อนุมัติ", "TOR project registration · central FIFO queue → Admin review → Approver")} actions={<LangToggle />} />
      <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1" aria-label="TOR">
        {visible.map((x) => (
          <Link key={x.key} to={`/app/admin/tor/${x.key}`} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${x.key === tab ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-navy-800"}`}>{lang === "en" ? x.en : x.th}</Link>
        ))}
      </nav>
      {err && <Alert>{err}</Alert>}
      {tab === "overview" && <Overview onOpen={setOpen} tick={tick} />}
      {tab === "all" && table({ allowDrafts: true })}
      {tab === "lookup" && <LookupTab onOpen={allow.any ? setOpen : undefined} />}
      {tab === "queue" && table({ stages: ["queue"], fifo: true, toolbar: <Button variant="sun" onClick={takeNext} loading={busy}>{t("รับงานถัดไป (FIFO)", "Take next (FIFO)")}</Button> })}
      {tab === "duplicates" && <DuplicatesTab onOpen={setOpen} tick={tick} onChanged={changed} />}
      {tab === "review" && table({ stages: ["admin_review"], mineToggle: true })}
      {tab === "pending" && table({ stages: ["pending_approval"], fifo: true })}
      {tab === "approved" && table({ stages: ["approved"] })}
      {tab === "rejected" && table({ stages: ["rejected"] })}
      {tab === "documents" && <DocumentsTab onOpen={setOpen} tick={tick} />}
      {tab === "reports" && <ReportsTab />}
      {tab === "logs" && <LogsTab onOpen={setOpen} />}
      {tab === "settings" && <SettingsTab />}
      {open && <TorCase id={open} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}

function Overview({ onOpen, tick }: { onOpen: (id: string) => void; tick: number }) {
  const { t } = useT();
  const [c, setC] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    const head = (f: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => f(base()).then((r) => r.count ?? 0);
    const base = () => supabase.from("tor_registrations").select("id", { count: "exact", head: true });
    const monthStart = new Date(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 8) + "01T00:00:00+07:00").toISOString();
    Promise.all([
      head((q) => q.eq("stage", "queue")), head((q) => q.eq("stage", "admin_review")), head((q) => q.eq("stage", "pending_approval")),
      head((q) => q.eq("stage", "approved")), head((q) => q.eq("stage", "rejected")), head((q) => q.eq("dup_flag", true).neq("stage", "draft")),
      head((q) => q.gte("submitted_at", monthStart)), head((q) => q.eq("stage", "draft")),
      supabase.from("tor_email_log").select("id", { count: "exact", head: true }).eq("status", "failed").then((r) => r.count ?? 0),
    ]).then(([queue, review, pending, approved, rejected, dups, month, drafts, mailFail]) => setC({ queue, review, pending, approved, rejected, dups, month, drafts, mailFail }));
  }, [tick]);
  if (!c) return <Loading />;
  const cards: [string, number, string, string?][] = [
    [t("รอในคิวกลาง", "In queue"), c.queue, "queue", "amber"], [t("Admin กำลังตรวจ", "Under review"), c.review, "review"],
    [t("รออนุมัติ", "Pending approval"), c.pending, "pending"], [t("อาจซ้ำ (รอตรวจ)", "Possible duplicates"), c.dups, "duplicates", "red"],
    [t("อนุมัติแล้ว", "Approved"), c.approved, "approved", "green"], [t("ไม่อนุมัติ", "Rejected"), c.rejected, "rejected"],
    [t("ส่งเดือนนี้", "Submitted this month"), c.month, "all"], [t("ฉบับร่างของลูกค้า", "Customer drafts"), c.drafts, "all"],
    [t("อีเมลส่งไม่สำเร็จ", "Failed e-mails"), c.mailFail, "logs", c.mailFail ? "red" : undefined],
  ];
  const tone: Record<string, string> = { amber: "text-amber-600", red: "text-red-600", green: "text-emerald-600" };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map(([label, n, to, tn]) => (
          <Link key={label} to={`/app/admin/tor/${to}`}><Card className="!p-4 transition hover:ring-navy-200"><p className="text-xs text-slate-500">{label}</p><p className={`mt-1 text-3xl font-bold ${tn ? tone[tn] : "text-navy-900"}`}>{n.toLocaleString()}</p></Card></Link>
        ))}
      </div>
      <h2 className="font-semibold text-navy-900">{t("คิวกลาง (เก่าสุดก่อน)", "Central queue (oldest first)")}</h2>
      <TorTable stages={["queue"]} fifo onOpen={onOpen} reloadKey={tick} />
    </div>
  );
}
