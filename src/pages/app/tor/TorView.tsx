import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, ButtonLink, Loading, PageTitle } from "../../../components/ui";
import { TrashIcon } from "../../../components/icons";
import { Stepper } from "../../../components/Stepper";
import { DocList, FileList, InfoGrid, ItemsTable, LangToggle, Section, StatusBadge, Timeline } from "../../../components/tor/TorPieces";
import { supabase } from "../../../lib/supabase";
import { canWithdraw, errText, fmtBkk, fmtKwp, useT, withdrawTor, type TorDocRequest, type TorDocType, type TorEvent, type TorFile, type TorItem, type TorRegistration } from "../../../lib/tor";

/** Customer portal: one registration — status, history, issued documents. */
export default function TorView() {
  const { id } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [d, setD] = useState<{ r: TorRegistration | null; items: TorItem[]; reqs: TorDocRequest[]; types: TorDocType[]; files: TorFile[]; events: TorEvent[] } | null>(null);
  useEffect(() => {
    Promise.all([
      supabase.from("tor_registrations").select("*").eq("id", id!).maybeSingle(),
      supabase.from("tor_registration_items").select("*").eq("registration_id", id!).order("sort"),
      supabase.from("tor_doc_requests").select("*").eq("registration_id", id!),
      supabase.from("tor_doc_types").select("*"),
      supabase.from("tor_files").select("*").eq("registration_id", id!).order("created_at"),
      supabase.from("tor_events").select("*").eq("registration_id", id!).order("created_at"),
    ]).then(([r, it, rq, ty, fl, ev]) => setD({
      r: r.data as TorRegistration | null, items: (it.data ?? []) as TorItem[], reqs: (rq.data ?? []) as TorDocRequest[],
      types: (ty.data ?? []) as TorDocType[], files: (fl.data ?? []) as TorFile[], events: (ev.data ?? []) as TorEvent[],
    }));
  }, [id]);
  if (!d) return <Loading />;
  const r = d.r;
  if (!r) return <Alert>{t("ไม่พบรายการนี้", "Registration not found")}</Alert>;
  const steps = [t("ส่งลงทะเบียน", "Submitted"), t("กำลังดำเนินการ", "In Progress"), r.status === "rejected" ? t("ไม่อนุมัติ", "Rejected") : t("อนุมัติ", "Approved")];
  const current = r.status === "draft" ? 0 : r.status === "in_progress" ? 1 : 2;
  async function remove() {
    if (!r || !confirm(t("ลบคำขอนี้? เมื่อลบแล้วกู้คืนไม่ได้", "Delete this request? This cannot be undone."))) return;
    setBusy(true); setErr(null);
    try { await withdrawTor(r.id); nav("/app/tor"); } catch (x) { setErr(errText(x)); setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageTitle
        title={r.project_name || "TOR Project Registration"}
        subtitle={<span className="font-mono">{r.reg_no ?? t("ฉบับร่าง", "Draft")}</span>}
        actions={<><LangToggle />{r.status === "draft" && <ButtonLink to={`/app/tor/${r.id}/edit`}>{t("แก้ไขต่อ", "Continue editing")}</ButtonLink>}<ButtonLink to="/app/tor" variant="secondary">{t("รายการของฉัน", "My registrations")}</ButtonLink>
          {canWithdraw(r) && <Button variant="ghost" className="text-red-600" onClick={remove} loading={busy}><TrashIcon className="h-4 w-4" />{t("ลบคำขอ", "Delete request")}</Button>}</>}
      />
      {err && <Alert>{err}</Alert>}
      {r.status === "in_progress" && !canWithdraw(r) && <p className="text-xs text-slate-500">{t("เจ้าหน้าที่รับเรื่องแล้ว หากต้องการยกเลิกคำขอ กรุณาติดต่อเซลล์ที่ดูแล", "Our team has started on this request. To cancel it, contact your sales.")}</p>}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge status={r.status} />
          <span className="text-xs text-slate-500">{t("ส่งเมื่อ", "Submitted")} {fmtBkk(r.submitted_at, lang)}{r.decided_at ? ` · ${t("พิจารณาเมื่อ", "Decided")} ${fmtBkk(r.decided_at, lang)}` : ""}</span>
        </div>
        <Stepper steps={steps} current={current} />
        {r.status === "rejected" && r.decision_reason && <div className="mt-4"><Alert>{t("เหตุผลที่ไม่อนุมัติ", "Reason")}: {r.decision_reason}</Alert></div>}
        {r.status === "approved" && <div className="mt-4"><Alert tone="green">{t("โครงการได้รับการอนุมัติแล้ว ดาวน์โหลดเอกสารที่ออกให้ได้ด้านล่างเมื่อพร้อม", "Approved. Issued documents appear below when ready.")}</Alert></div>}
      </div>
      <Section title={t("ข้อมูลโครงการ", "Project")}>
        <InfoGrid rows={[
          [t("หน่วยงาน", "Agency"), r.agency], [t("เลขโครงการ", "Project no."), r.project_no], [t("เลข e-GP", "e-GP no."), r.egp_no], [t("เลข TOR", "TOR no."), r.tor_no],
          [t("ที่ตั้ง", "Location"), [r.subdistrict, r.district, r.province].filter(Boolean).join(" · ")], [t("ขนาดโครงการ", "Project size"), r.project_size_kwp != null ? fmtKwp(r.project_size_kwp) : null],
          [t("บริษัท", "Company"), r.company_name], [t("ผู้สมัคร", "Applicant"), r.applicant_name], [t("เซลล์ที่ดูแล", "Sales in charge"), r.sales_name], [t("รายละเอียด", "Details"), r.details],
        ]} />
      </Section>
      <Section title={`${t("สินค้า", "Products")} · ${fmtKwp(r.total_kwp)}`}><ItemsTable items={d.items} /></Section>
      <div className="grid gap-5 md:grid-cols-2">
        <Section title={t("เอกสารที่ขอ", "Requested documents")}><DocList reqs={d.reqs} types={d.types} /></Section>
        <Section title={t("ไฟล์", "Files")}><FileList files={d.files} /></Section>
      </div>
      <Section title={t("ประวัติ", "History")}><Timeline events={d.events} /></Section>
    </div>
  );
}
