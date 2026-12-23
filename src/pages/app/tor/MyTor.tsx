import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, ButtonLink, Card, Empty, Loading, PageTitle } from "../../../components/ui";
import { LangToggle, StatusBadge, TorProgress } from "../../../components/tor/TorPieces";
import { useAuth } from "../../../lib/auth";
import { useRows } from "../../../lib/content";
import { supabase } from "../../../lib/supabase";
import { canWithdraw, errText, fmtBkk, fmtKwp, useT, withdrawTor, type TorRegistration } from "../../../lib/tor";
import { PlusIcon, TrashIcon } from "../../../components/icons";

/** Customer portal: my TOR project registrations, newest first. */
export default function MyTor() {
  const { t, lang } = useT();
  const { profile } = useAuth();
  const linked = profile?.company_status === "approved" && !!profile.company_id;
  const [hidden, setHidden] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function remove(r: TorRegistration) {
    if (!confirm(r.status === "draft" ? t("ลบฉบับร่างนี้?", "Delete this draft?") : t(`ลบคำขอ ${r.reg_no}? เมื่อลบแล้วกู้คืนไม่ได้`, `Delete ${r.reg_no}? This cannot be undone.`))) return;
    setBusy(r.id); setErr(null);
    try { await withdrawTor(r.id); setHidden((h) => [...h, r.id]); } catch (x) { setErr(errText(x)); }
    setBusy(null);
  }
  const { rows: allRows, loading } = useRows<TorRegistration>(
    () => supabase.from("tor_registrations").select("*").eq("user_id", profile?.id ?? "").order("created_at", { ascending: false }),
    [profile?.id],
  );
  const rows = allRows.filter((r) => !hidden.includes(r.id));
  // latest update the customer may see (public history only, by RLS)
  const [last, setLast] = useState<Record<string, { action: string; created_at: string }>>({});
  const ids = allRows.filter((r) => r.status !== "draft").map((r) => r.id).join(",");
  useEffect(() => {
    if (!ids) return;
    supabase.from("tor_events").select("registration_id, action, created_at").in("registration_id", ids.split(",")).order("created_at", { ascending: false })
      .then(({ data }) => {
        const m: Record<string, { action: string; created_at: string }> = {};
        for (const e of (data ?? []) as { registration_id: string; action: string; created_at: string }[]) m[e.registration_id] ??= e;
        setLast(m);
      });
  }, [ids]);
  return (
    <div className="space-y-6">
      <PageTitle
        title={t("ลงทะเบียนขอเอกสารรับรองโครงการ", "Project certificate document requests")}
        subtitle={t("ลงทะเบียนโครงการภาครัฐ (TOR / e-GP) เพื่อขอเอกสารประกอบการยื่นซอง และติดตามผลการพิจารณา", "Register government projects (TOR / e-GP), request supporting documents and track the result")}
        actions={<><LangToggle />{linked && <ButtonLink to="/app/tor/new" variant="sun"><PlusIcon className="h-4 w-4" />{t("ลงทะเบียนโครงการใหม่", "New registration")}</ButtonLink>}</>}
      />
      {!linked && (
        <Alert tone="amber">
          {profile?.company_status === "pending"
            ? t("บัญชีของคุณรอทีมงานอนุมัติการผูกบริษัท เมื่ออนุมัติแล้วจึงลงทะเบียนโครงการได้", "Your company link is waiting for approval. You can register projects once it is approved.")
            : t("ก่อนลงทะเบียนโครงการ กรุณาผูกบัญชีกับบริษัท (เลขผู้เสียภาษี) ในหน้าข้อมูลส่วนตัว", "Before registering a project, link your account to your company (tax ID) on your profile page.")}{" "}
          <Link to="/app/profile" className="font-semibold underline">{t("ไปที่ข้อมูลส่วนตัว", "Go to profile")}</Link>
        </Alert>
      )}
      {err && <Alert>{err}</Alert>}
      {loading ? <Loading /> : !rows.length ? (
        <Empty>{t("ยังไม่มีการลงทะเบียนโครงการ", "No registrations yet")}</Empty>
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => (
            <Link key={r.id} to={r.status === "draft" ? `/app/tor/${r.id}/edit` : `/app/tor/${r.id}`}>
              <Card className="!p-4 transition hover:ring-navy-200">
                <div className="grid items-start gap-3 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto]">
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-slate-500">{r.reg_no ?? t("ฉบับร่าง (ยังไม่ส่ง)", "Draft (not submitted)")}</p>
                    <p className="mt-0.5 font-semibold text-navy-900">{r.project_name || t("(ยังไม่ระบุชื่อโครงการ)", "(no project name yet)")}</p>
                    <p className="mt-0.5 text-sm text-slate-500">{[r.agency, r.province].filter(Boolean).join(" · ") || "-"} · {fmtKwp(r.total_kwp)}</p>
                    {r.sales_name && <p className="mt-0.5 text-sm text-slate-600">{t("เซลล์ที่ดูแล", "Sales")}: <span className="font-medium text-navy-900">{r.sales_name}</span></p>}
                  </div>
                  <TorProgress r={r} last={last[r.id]} />
                  <div className="md:text-right">
                    <StatusBadge status={r.status} />
                    <p className="mt-1 text-xs text-slate-500">{r.submitted_at ? `${t("ส่งเมื่อ", "Submitted")} ${fmtBkk(r.submitted_at, lang)}` : `${t("แก้ไขล่าสุด", "Updated")} ${fmtBkk(r.updated_at, lang)}`}</p>
                  </div>
                </div>
                {canWithdraw(r) && (
                  <div className="mt-2 flex justify-end">
                    <Button variant="ghost" className="!py-1 text-xs text-red-600" loading={busy === r.id}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); remove(r); }}>
                      <TrashIcon className="h-3.5 w-3.5" />{r.status === "draft" ? t("ลบฉบับร่าง", "Delete draft") : t("ลบคำขอ", "Delete request")}
                    </Button>
                  </div>
                )}
                {r.status === "rejected" && r.decision_reason && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t("เหตุผล", "Reason")}: {r.decision_reason}</p>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
