import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, ButtonLink, Loading, PageTitle } from "../../../components/ui";
import { DownloadIcon, TrashIcon } from "../../../components/icons";
import { Stepper } from "../../../components/Stepper";
import { InfoGrid, ItemsTable, LangToggle, Section, StatusBadge, Timeline } from "../../../components/tor/TorPieces";
import { supabase } from "../../../lib/supabase";
import { preparePrintWindow } from "../../../lib/printdoc";
import { LETTER_TITLE, printLetter } from "../../../lib/torLetter";
import { downloadTorFileForProject } from "../../../lib/torStamp";
import { canWithdraw, docNoOf, isEditDoc, torVerifyUrl, errText, openTorFile, fmtBkk, fmtKwp, useT, withdrawTor, type TorDocRequest, type TorDocType, type TorEvent, type TorFile, type TorItem, type TorRegistration } from "../../../lib/tor";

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
  // every document except the MAF / warranty letters gets the project name across the page (owner, 24 Dec)
  const stamped = (path: string, fileName?: string) =>
    downloadTorFileForProject(path, r.project_name ?? "", fileName ?? d?.files.find((f) => f.path === path)?.file_name);

  async function printSaved(q: TorDocRequest, code: string) {
    const w = preparePrintWindow();
    await printLetter(w, {
      title: q.doc_fields?.title || LETTER_TITLE[code] || "", no: docNoOf(q) ?? "", date: q.doc_fields?.date ?? (q.issued_at ?? "").slice(0, 10),
      body: q.content_html ?? "", draft: false, signed: r?.sppm_status === "approved", fileName: `${docNoOf(q) ?? code}-${d?.r?.reg_no ?? ""}`,
      verifyUrl: q.verify_token ? torVerifyUrl(q.verify_token) : undefined,
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageTitle
        title={r.project_name || "ลงทะเบียนขอเอกสารรับรองโครงการ"}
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
        {r.status === "approved" && <div className="mt-4"><Alert tone="green">{t("โครงการได้รับการอนุมัติแล้ว ดาวน์โหลดเอกสารที่ออกให้ได้ด้านล่างเมื่อพร้อม (หนังสือแต่งตั้งตัวแทนจำหน่ายและหนังสือรับประกันขึ้นเมื่อ SPPM อนุมัติ)", "Approved. Issued documents appear below when ready (dealer appointment and warranty letters after SPPM approval).")}</Alert></div>}
      </div>
      <Section title={t("ข้อมูลโครงการ", "Project")}>
        <InfoGrid rows={[
          [t("หน่วยงาน", "Agency"), r.agency], [t("เลขโครงการ", "Project no."), r.project_no], [t("เลข e-GP", "e-GP no."), r.egp_no], [t("เลข TOR", "TOR no."), r.tor_no],
          [t("ที่ตั้ง", "Location"), [r.subdistrict, r.district, r.province].filter(Boolean).join(" · ")], [t("ขนาดโครงการ", "Project size"), r.project_size_kwp != null ? fmtKwp(r.project_size_kwp) : null],
          [t("บริษัท", "Company"), r.company_name], [t("ผู้สมัคร", "Applicant"), r.applicant_name], [t("เซลล์ที่ดูแล", "Sales in charge"), r.sales_name], [t("รายละเอียด", "Details"), r.details],
        ]} />
      </Section>
      <Section title={`${t("สินค้า", "Products")} · ${fmtKwp(r.total_kwp)}`}><ItemsTable items={d.items} /></Section>
      {(r.status === "approved" || r.status === "in_progress") && (
        <Section title={t("เอกสารสำหรับดาวน์โหลด", "Documents to download")}>
          {r.status === "in_progress" && (
            <div className="mb-2 flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-amber-900">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-sun-500" />
              <span>
                <span className="block font-semibold">{r.stage === "queue" ? t("รอการตรวจสอบการลงทะเบียน", "Waiting for registration review") : t("กำลังตรวจสอบโครงการ", "Reviewing the project")}</span>
                <span className="block text-sm text-amber-800">{t("เอกสารที่เจ้าหน้าที่อัปโหลดแล้วดาวน์โหลดได้ทันที ส่วนหนังสือแต่งตั้งตัวแทนจำหน่ายและหนังสือรับประกันจะขึ้นเมื่อ SPPM อนุมัติ", "Uploaded documents can be downloaded right away; the dealer appointment and warranty letters appear once SPPM approves.")}</span>
              </span>
            </div>
          )}
          <ul className="divide-y divide-slate-100 text-sm">
            {d.reqs.filter((q) => q.status !== "cancelled").map((q) => {
              const ty = d.types.find((x) => x.id === q.doc_type_id);
              const name = ty ? (lang === "en" && ty.name_en ? ty.name_en : ty.name_th) : "-";
              // MAF / warranty letters only after SPPM approved; every other document as soon as staff uploaded it
              const letter = isEditDoc(ty);
              const waitSppm = letter && r.sppm_status !== "approved";
              // a letter issued without a signed PDF attached is printed from the saved wording
              const fromText = letter && !q.file_path && !!q.content_html;
              const ready = q.status === "issued" && (!!q.file_path || fromText) && !waitSppm;
              return (
                <li key={q.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-navy-900">{name}</span>
                    {q.other_text && <span className="block text-xs text-slate-500">{q.other_text}</span>}
                    {ready && docNoOf(q) && <span className="block font-mono text-xs text-slate-500">{docNoOf(q)}</span>}
                  </span>
                  {ready
                    ? <Button variant="sun" className="!py-1.5 text-sm" onClick={() => fromText ? printSaved(q, ty?.code ?? "") : letter ? openTorFile(q.file_path!) : stamped(q.file_path!, q.library_id && q.other_text ? `${q.other_text}${(q.file_path!.match(/\.[a-z0-9]{1,5}$/i) ?? [""])[0]}` : undefined)}><DownloadIcon className="h-4 w-4" />{t("ดาวน์โหลด", "Download")}</Button>
                    : <span className="text-xs text-slate-500">{waitSppm ? t("รอ SPPM อนุมัติ", "Waiting for SPPM approval") : t("กำลังจัดเตรียมเอกสาร", "Being prepared")}</span>}
                </li>
              );
            })}
            {d.files.filter((f) => f.kind === "issued" && !d.reqs.some((q) => q.file_path === f.path)).map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1 font-medium text-navy-900">{f.file_name}</span>
                <Button variant="sun" className="!py-1.5 text-sm" onClick={() => stamped(f.path, f.file_name)}><DownloadIcon className="h-4 w-4" />{t("ดาวน์โหลด", "Download")}</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t("ประวัติ", "History")}><Timeline events={d.events} /></Section>
    </div>
  );
}
