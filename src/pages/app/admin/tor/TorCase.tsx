import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Field, Input, Loading, Modal, Select, Textarea } from "../../../../components/ui";
import { DistrictSelect, DocList, FileList, InfoGrid, ItemsTable, Section, StageBadge, StatusBadge, Timeline } from "../../../../components/tor/TorPieces";
import { useAuth } from "../../../../lib/auth";
import { PROVINCES } from "../../../../lib/provinces";
import { supabase } from "../../../../lib/supabase";
import { esc, openPrintDoc, preparePrintWindow, table } from "../../../../lib/printdoc";
import {
  DUP_KIND_LABEL, SPPM_LABEL, bkkDate, errText, isEditDoc, signedTorUrl, type TorDocFields, type TorLetter, fmtBkk, fmtKwp, loadNames, uploadTorFile, useT,
  type TorDocRequest, type TorDocType, type TorDuplicate, type TorEvent, type TorFile, type TorItem, type TorRegistration,
  SPPM_NO_PLACEHOLDER, torVerifyUrl,
} from "../../../../lib/tor";
import { qrDataUrl } from "../../../../lib/training";

interface Data {
  r: TorRegistration; items: TorItem[]; reqs: TorDocRequest[]; types: TorDocType[]; files: TorFile[]; events: TorEvent[];
  dups: (TorDuplicate & { match?: Pick<TorRegistration, "id" | "reg_no" | "project_name" | "project_no" | "egp_no" | "agency" | "province" | "status" | "company_name" | "submitted_at" | "legacy_reg_id"> })[];
  names: Map<string, string>;
}

export async function loadCase(id: string): Promise<Data | null> {
  const [r, it, rq, ty, fl, ev, du] = await Promise.all([
    supabase.from("tor_registrations").select("*").eq("id", id).maybeSingle(),
    supabase.from("tor_registration_items").select("*").eq("registration_id", id).order("sort"),
    supabase.from("tor_doc_requests").select("*").eq("registration_id", id),
    supabase.from("tor_doc_types").select("*").order("sort"),
    supabase.from("tor_files").select("*").eq("registration_id", id).order("created_at"),
    supabase.from("tor_events").select("*").eq("registration_id", id).order("created_at"),
    supabase.from("tor_duplicates").select("*").eq("registration_id", id).order("score", { ascending: false }),
  ]);
  if (!r.data) return null;
  const dups = (du.data ?? []) as Data["dups"];
  if (dups.length) {
    const { data: m } = await supabase.from("tor_registrations")
      .select("id, reg_no, project_name, project_no, egp_no, agency, province, status, company_name, submitted_at, legacy_reg_id").in("id", dups.map((d) => d.match_id));
    const by = new Map(((m ?? []) as NonNullable<Data["dups"][number]["match"]>[]).map((x) => [x.id, x]));
    dups.forEach((d) => { d.match = by.get(d.match_id); });
  }
  const events = (ev.data ?? []) as TorEvent[];
  const reg = r.data as TorRegistration;
  const names = await loadNames([...events.map((e) => e.actor_id), reg.reviewer_id, reg.forwarded_by, reg.decided_by, reg.sppm_by]);
  return { r: reg, items: (it.data ?? []) as TorItem[], reqs: (rq.data ?? []) as TorDocRequest[], types: (ty.data ?? []) as TorDocType[], files: (fl.data ?? []) as TorFile[], events, dups, names };
}

/** Back-office view of one registration with the actions the signed-in role may take at this stage. */
/** view = the status card it was opened from: "sppm" shows the SPPM result box, otherwise the SSC decision box. */
export function TorCase({ id, view, onClose, onChanged }: { id: string; view?: string; onClose: () => void; onChanged: () => void }) {
  const { t, lang } = useT();
  const { profile, can, isAdmin } = useAuth();
  const [cur, setCur] = useState(id);
  const [d, setD] = useState<Data | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState<Partial<TorRegistration> | null>(null);
  const [issue, setIssue] = useState<TorDocRequest | null>(null);
  const [decide, setDecide] = useState<"approved" | "rejected" | "back" | "reopen" | "sppm_approved" | "sppm_rejected" | null>(null);

  const reload = () => loadCase(cur).then(setD);
  useEffect(() => { setD(undefined); setEdit(null); setErr(null); reload(); }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps

  const admin = can("tor.admin");
  // Admin can change which documents a submitted request asks for (until the decision; issued ones too, with a warning)
  const canDocs = admin && !!d && d.r.stage !== "draft" && d.r.stage !== "queue" && d.r.status !== "rejected";
  async function removeDoc(q: TorDocRequest) {
    const ty = d?.types.find((x) => x.id === q.doc_type_id);
    const msg = q.status === "issued"
      ? t(`เอกสาร "${ty?.name_th ?? ""}" ออกแล้ว (${q.doc_no ?? "-"}) ยืนยันลบออกจากคำขอ? ลูกค้าจะดาวน์โหลดไม่ได้อีก`, `"${ty?.name_en ?? ty?.name_th ?? ""}" was issued (${q.doc_no ?? "-"}). Remove it? The customer will no longer see it.`)
      : t(`ลบ "${ty?.name_th ?? ""}" ออกจากเอกสารที่ขอ?`, `Remove "${ty?.name_en ?? ty?.name_th ?? ""}" from the request?`);
    if (!confirm(msg)) return;
    const { error } = await supabase.from("tor_doc_requests").delete().eq("id", q.id);
    if (error) setErr(errText(error)); else { await reload(); onChanged(); }
  }
  async function editDocText(q: TorDocRequest) {
    const v = prompt(t("รายละเอียดเอกสาร \"อื่น ๆ\"", "Describe the \"Other\" document"), q.other_text ?? "");
    if (v == null || !v.trim()) return;
    const { error } = await supabase.from("tor_doc_requests").update({ other_text: v.trim() }).eq("id", q.id);
    if (error) setErr(errText(error)); else reload();
  }
  const approver = can("tor.approve");
  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) { setErr(errText(error)); return false; }
    setNote(""); setDecide(null);
    await reload(); onChanged();
    return true;
  }
  async function saveEdit() {
    if (!edit) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.from("tor_registrations").update(edit).eq("id", cur);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setEdit(null); await reload(); onChanged();
  }

  if (d === undefined) return <Modal open onClose={onClose} title="TOR" wide><Loading /></Modal>;
  if (d === null) return <Modal open onClose={onClose} title="TOR"><Alert>{t("ไม่พบรายการ", "Not found")}</Alert></Modal>;
  const r = d.r;
  const mineReview = r.reviewer_id === profile?.id || isAdmin;
  const openDups = d.dups.filter((x) => x.status === "open");
  const canEdit = admin && (r.stage === "queue" || r.stage === "admin_review");
  const showSppm = view === "sppm";

  const footer = (
    <>
      {admin && r.stage === "queue" && <Button onClick={() => run("tor_take", { p_id: r.id })} loading={busy}>{t("รับเรื่องเข้าตรวจสอบ", "Take for review")}</Button>}
      {admin && r.stage === "admin_review" && mineReview && <>
        <Button variant="secondary" onClick={() => run("tor_release", { p_id: r.id, p_note: note || null })} disabled={busy}>{t("คืนเข้าคิว", "Return to queue")}</Button>
        <Button variant="sun" onClick={() => run("tor_forward", { p_id: r.id, p_note: note || null })} loading={busy} disabled={openDups.length > 0}>{t("ส่งต่อผู้อนุมัติ", "Forward to approver")}</Button>
      </>}
      {approver && r.stage === "pending_approval" && <>
        <Button variant="secondary" onClick={() => setDecide("back")} disabled={busy}>{t("ส่งกลับให้ตรวจเพิ่ม", "Send back")}</Button>
      </>}
      {approver && (r.status === "approved" || r.status === "rejected") && r.source === "portal" &&
        <Button variant="secondary" onClick={() => setDecide("reopen")} disabled={busy}>{t("ย้อนกลับผลการพิจารณา", "Undo decision")}</Button>}
      <Button variant="ghost" onClick={onClose}>{t("ปิด", "Close")}</Button>
    </>
  );

  return (
    <Modal open onClose={onClose} title={`${r.reg_no ?? t("ฉบับร่าง", "Draft")} · ${r.project_name ?? ""}`} wide footer={footer}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StageBadge stage={r.stage} /><StatusBadge status={r.status} />
          {r.dup_flag && <Badge tone="red">{t("อาจซ้ำ", "Possible duplicate")} {openDups.length}</Badge>}
          {r.source === "solar_ppm" && <Badge>SOLAR PPM {r.legacy_reg_id}</Badge>}
          <span className="text-xs text-slate-500">{t("ส่งเมื่อ", "Submitted")} {fmtBkk(r.legacy_created_at ?? r.submitted_at, lang)}{r.reviewer_id ? ` · ${t("ผู้ตรวจ", "Reviewer")}: ${d.names.get(r.reviewer_id) ?? "-"}` : ""}</span>
        </div>
        {err && <Alert>{err}</Alert>}
        {(admin && r.stage === "admin_review" && mineReview) && (
          <Field label={t("บันทึกถึงผู้อนุมัติ (ไม่บังคับ)", "Note to the approver (optional)")}><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        )}
        {!showSppm && ["pending_approval", "approved", "rejected"].includes(r.stage) && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
            <span className="text-sm font-semibold text-navy-900">SSC</span>
            {r.stage === "pending_approval" ? <Badge tone="amber">{t("รอ SSC อนุมัติ", "Waiting for SSC")}</Badge>
              : r.status === "approved" ? <Badge tone="green">{t("SSC อนุมัติ", "SSC approved")}</Badge>
              : <Badge tone="red">{t("SSC ไม่อนุมัติ", "SSC rejected")}</Badge>}
            <span className="text-xs text-slate-500">
              {r.decided_at && `${t("พิจารณาเมื่อ", "Decided")} ${fmtBkk(r.decided_at, lang)}${r.decided_by ? ` (${d.names.get(r.decided_by) ?? "-"})` : ""}`}
              {r.status === "approved" && r.sppm_status && ` · ${t("ส่งต่อ SPPM แล้ว", "Sent to SPPM")}: ${SPPM_LABEL[r.sppm_status][lang === "en" ? 1 : 0]}`}
            </span>
            {approver && r.stage === "pending_approval" && (
              <span className="ml-auto flex flex-wrap gap-2">
                <Button variant="danger" className="!px-3 !py-1.5 text-xs" onClick={() => setDecide("rejected")} disabled={busy}>{t("SSC ไม่อนุมัติ", "SSC reject")}</Button>
                <Button className="!px-3 !py-1.5 text-xs" onClick={() => setDecide("approved")} disabled={busy}>{t("SSC อนุมัติ", "SSC approve")}</Button>
              </span>
            )}
          </div>
        )}
        {showSppm && r.status === "approved" && r.sppm_status && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
            <span className="text-sm font-semibold text-navy-900">SPPM</span>
            <Badge tone={SPPM_LABEL[r.sppm_status][2]}>{SPPM_LABEL[r.sppm_status][lang === "en" ? 1 : 0]}</Badge>
            <span className="text-xs text-slate-500">
              {t("ส่งเมื่อ", "Sent")} {fmtBkk(r.sppm_sent_at, lang)}
              {r.sppm_decided_at && ` · ${t("ผล", "Result")} ${fmtBkk(r.sppm_decided_at, lang)}${r.sppm_by ? ` (${d.names.get(r.sppm_by) ?? "-"})` : ""}`}
              {r.sppm_note && ` · ${r.sppm_note}`}
            </span>
            {(admin || approver) && (
              <span className="ml-auto flex flex-wrap gap-2">
                {r.sppm_status === "pending" ? <>
                  <Button variant="danger" className="!px-3 !py-1.5 text-xs" onClick={() => setDecide("sppm_rejected")} disabled={busy}>{t("SPPM ไม่อนุมัติ", "SPPM rejected")}</Button>
                  <Button className="!px-3 !py-1.5 text-xs" onClick={() => setDecide("sppm_approved")} disabled={busy}>{t("SPPM อนุมัติ", "SPPM approved")}</Button>
                </> : <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => run("tor_sppm_set", { p_id: r.id, p_status: "pending", p_note: null })} loading={busy}>{t("ย้อนกลับเป็นรอผล SPPM", "Back to waiting")}</Button>}
              </span>
            )}
          </div>
        )}
        {admin && r.stage === "admin_review" && openDups.length > 0 && <Alert tone="amber">{t("ต้องตรวจรายการที่อาจซ้ำด้านล่างให้ครบก่อนส่งต่อ (ระบบไม่ปฏิเสธอัตโนมัติ)", "Check the possible duplicates below before forwarding (nothing is rejected automatically)")}</Alert>}

        {d.dups.length > 0 && (
          <Section title={`Duplicate Check (${openDups.length} ${t("รอตรวจ", "open")})`}>
            <ul className="divide-y divide-slate-100 text-sm">
              {d.dups.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Badge tone={x.kind === "name" ? "amber" : "red"}>{DUP_KIND_LABEL[x.kind][lang === "en" ? 1 : 0]} {x.kind === "name" ? `${Math.round(x.score * 100)}%` : ""}</Badge>
                  <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => setCur(x.match_id)}>
                    <span className="font-mono text-xs">{x.match?.reg_no ?? "?"}</span> · <span className="font-medium">{x.match?.project_name}</span>
                    <span className="block text-xs text-slate-500">{[x.match?.project_no, x.match?.egp_no, x.match?.agency, x.match?.province, x.match?.company_name].filter(Boolean).join(" · ")}</span>
                  </button>
                  {x.status === "open" && admin ? <>
                    <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={() => run("tor_resolve_duplicate", { p_dup: x.id, p_status: "not_duplicate", p_note: null })}>{t("ไม่ซ้ำ", "Not duplicate")}</Button>
                    <Button variant="danger" className="!px-2.5 !py-1 text-xs" onClick={() => run("tor_resolve_duplicate", { p_dup: x.id, p_status: "duplicate", p_note: null })}>{t("ซ้ำจริง", "Duplicate")}</Button>
                  </> : <Badge tone={x.status === "duplicate" ? "red" : x.status === "open" ? "amber" : "green"}>{x.status === "duplicate" ? t("ซ้ำจริง", "Duplicate") : x.status === "open" ? t("รอตรวจ", "Open") : t("ไม่ซ้ำ", "Not duplicate")}</Badge>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={t("ผู้สมัครและบริษัท", "Applicant & company")}>
          <InfoGrid rows={[[t("ชื่อ", "Name"), r.applicant_name], [t("อีเมล", "E-mail"), r.applicant_email], [t("โทร", "Phone"), r.applicant_phone], [t("ตำแหน่ง", "Position"), r.applicant_position], [t("บริษัท", "Company"), r.company_name], [t("เลขผู้เสียภาษี", "Tax ID"), r.company_tax_id], [t("เซลล์ที่ดูแล", "Sales in charge"), r.sales_name]]} />
          {canEdit && <SalesChange r={r} onSaved={async () => { await reload(); onChanged(); }} onError={setErr} />}
        </Section>

        <Section title={t("โครงการ", "Project")} actions={canEdit && !edit ? <Button variant="secondary" className="!py-1.5 text-xs" onClick={() => setEdit({ project_name: r.project_name, project_no: r.project_no, egp_no: r.egp_no, tor_no: r.tor_no, agency: r.agency, province: r.province, district: r.district, subdistrict: r.subdistrict, project_size_kwp: r.project_size_kwp, details: r.details, review_note: r.review_note })}>{t("แก้ไข", "Edit")}</Button> : undefined}>
          {edit ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {(["project_name", "project_no", "egp_no", "tor_no", "agency"] as const).map((k) => (
                <Field key={k} label={k}><Input value={(edit[k] as string) ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>
              ))}
              <Field label="province"><Select value={edit.province ?? ""} onChange={(e) => setEdit({ ...edit, province: e.target.value, district: "", subdistrict: "" })}>{PROVINCES.map((p) => <option key={p}>{p}</option>)}</Select></Field>
              <Field label="district"><DistrictSelect province={edit.province} value={edit.district} onChange={(v) => setEdit({ ...edit, district: v })} /></Field>
              <Field label="project_size_kwp"><Input type="number" value={edit.project_size_kwp ?? ""} onChange={(e) => setEdit({ ...edit, project_size_kwp: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
              <div className="sm:col-span-2"><Field label="details"><Textarea rows={2} value={edit.details ?? ""} onChange={(e) => setEdit({ ...edit, details: e.target.value })} /></Field></div>
              <div className="sm:col-span-2"><Field label={t("บันทึกการตรวจ (ภายใน)", "Review note (internal)")}><Textarea rows={2} value={edit.review_note ?? ""} onChange={(e) => setEdit({ ...edit, review_note: e.target.value })} /></Field></div>
              <div className="flex gap-2 sm:col-span-2"><Button onClick={saveEdit} loading={busy}>{t("บันทึก (เก็บประวัติการแก้ไข)", "Save (change is logged)")}</Button><Button variant="ghost" onClick={() => setEdit(null)}>{t("ยกเลิก", "Cancel")}</Button></div>
            </div>
          ) : (
            <InfoGrid rows={[
              [t("หน่วยงาน", "Agency"), r.agency], [t("เลขโครงการ", "Project no."), r.project_no], [t("เลข e-GP", "e-GP no."), r.egp_no], [t("เลข TOR", "TOR no."), r.tor_no],
              [t("ที่ตั้ง", "Location"), [r.subdistrict, r.district, r.province].filter(Boolean).join(" · ")], [t("ขนาดโครงการ", "Project size"), r.project_size_kwp != null ? fmtKwp(r.project_size_kwp) : null],
              [t("รายละเอียด", "Details"), r.details], [t("บันทึกการตรวจ", "Review note"), r.review_note],
              ...(r.decision_reason ? [[t("เหตุผลการพิจารณา", "Decision reason"), r.decision_reason] as [string, string]] : []),
            ]} />
          )}
        </Section>

        <Section title={`${t("สินค้า", "Products")} · ${fmtKwp(r.total_kwp)}`}><ItemsTable items={d.items} /></Section>
        <div className={r.stage === "queue" ? "grid gap-4" : "grid gap-4 md:grid-cols-2"}>
          {/* requested documents are handled from "กำลังตรวจสอบ" onwards, not while the request is new */}
          {r.stage !== "queue" && <Section title={t("เอกสารที่ขอ", "Requested documents")}>
            <DocList reqs={d.reqs} types={d.types} admin={admin} onIssue={setIssue} onFields={approver ? setIssue : undefined}
              onRemove={canDocs ? removeDoc : undefined} onEditText={canDocs ? editDocText : undefined} />
            {canDocs && <AddDoc data={d} onAdded={async () => { await reload(); onChanged(); }} onError={setErr} />}
            {r.doc_note && <p className="mt-2 text-xs text-slate-600">{r.doc_note}</p>}
          </Section>}
          <Section title={t("ไฟล์แนบ", "Files")} actions={admin ? (
            <label className="cursor-pointer text-xs font-semibold text-navy-700 hover:underline">+ {t("ไฟล์ภายใน", "Internal file")}
              <input type="file" multiple className="sr-only" onChange={async (e) => { const l = e.target.files; e.target.value = ""; if (!l) return; try { for (const f of Array.from(l)) await uploadTorFile(r.id, f, "internal"); reload(); } catch (x) { setErr(errText(x)); } }} />
            </label>) : undefined}>
            <FileList files={d.files} />
          </Section>
        </div>
        <Section title={t("ประวัติและ Audit Trail", "History & audit trail")}><Timeline events={d.events} names={d.names} /></Section>
      </div>

      {decide && (
        <Modal open onClose={() => setDecide(null)} title={decide === "approved" ? t("ยืนยัน SSC อนุมัติ (แล้วส่งต่อ SPPM)", "SSC approve (then to SPPM)") : decide === "rejected" ? t("SSC ไม่อนุมัติ", "SSC reject") : decide === "reopen" ? t("ย้อนกลับผลการพิจารณา", "Undo decision") : decide === "sppm_approved" ? t("บันทึกผล: SPPM อนุมัติ", "SPPM approved") : decide === "sppm_rejected" ? t("บันทึกผล: SPPM ไม่อนุมัติ", "SPPM rejected") : t("ส่งกลับให้ Admin ตรวจเพิ่ม", "Send back to Admin")}
          footer={<><Button variant="ghost" onClick={() => setDecide(null)}>{t("ยกเลิก", "Cancel")}</Button>
            <Button variant={decide === "rejected" || decide === "sppm_rejected" ? "danger" : "primary"} loading={busy}
              onClick={() => decide === "sppm_approved" || decide === "sppm_rejected" ? run("tor_sppm_set", { p_id: r.id, p_status: decide.slice(5), p_note: note || null }) : decide === "back" ? run("tor_send_back", { p_id: r.id, p_note: note }) : decide === "reopen" ? run("tor_reopen", { p_id: r.id, p_note: note }) : run("tor_decide", { p_id: r.id, p_decision: decide, p_reason: note || null })}>
              {t("ยืนยัน", "Confirm")}</Button></>}>
          <Field label={decide === "sppm_approved" ? t("หมายเหตุ / เลขอ้างอิงจาก SPPM (ไม่บังคับ)", "Note / SPPM reference (optional)") : decide === "sppm_rejected" ? t("เหตุผลที่ SPPM ไม่อนุมัติ (ภายใน)", "Reason (internal)") : decide === "approved" ? t("หมายเหตุถึงลูกค้า (ไม่บังคับ)", "Note to the customer (optional)") : decide === "rejected" ? t("เหตุผลที่ไม่อนุมัติ (ส่งให้ลูกค้าทางอีเมล)", "Reason (e-mailed to the customer)") : decide === "reopen" ? t("เหตุผลที่ย้อนกลับ (ลูกค้าเห็นในประวัติ) · รายการจะกลับไปที่ Admin ตรวจสอบ เพื่อแก้ไขแล้วส่งอนุมัติใหม่", "Reason (shown in history) · goes back to Admin review") : t("สิ่งที่ต้องตรวจเพิ่ม", "What to check")} required={decide !== "approved" && decide !== "sppm_approved"}>
            <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {err && <div className="mt-3"><Alert>{err}</Alert></div>}
        </Modal>
      )}
      {issue && <IssueDoc req={issue} data={d} fieldsOnly={!admin} seeSign={approver} onClose={() => setIssue(null)} onDone={() => { setIssue(null); reload(); onChanged(); }} />}
    </Modal>
  );
}

/** Fill a document type's template with the registration's data. */
/** Thai long date, e.g. 17 ธันวาคม 2569 (input YYYY-MM-DD). */
export function thaiDate(iso: string) {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00+07:00`).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long", year: "numeric" });
}
export function fillTemplate(tpl: string, r: TorRegistration, items: TorItem[], docNo: string | null, extra: { company_address?: string; doc_date?: string } = {}) {
  const panels = [...new Map(items.filter((i) => Number(i.watt_per_unit) > 0).map((i) => [`${i.sku ?? i.product_name}|${i.watt_per_unit}`, `${i.sku ?? i.product_name} ขนาด ${Number(i.watt_per_unit).toLocaleString()} วัตต์`])).values()];
  const itemsTable = table([["#", "c"], ["สินค้า / Product"], ["SKU", "m"], ["จำนวน / Qty", "r"], ["kWp", "r"]],
    items.map((i, n) => [n + 1, i.product_name, i.sku ?? "-", Number(i.qty).toLocaleString(), Number(i.kwp ?? 0).toLocaleString("en-US", { maximumFractionDigits: 3 })]),
    { foot: ["", "รวม / Total", "", "", Number(r.total_kwp).toLocaleString("en-US", { maximumFractionDigits: 3 })] });
  const vals: Record<string, string> = {
    reg_no: r.reg_no ?? "", project_name: r.project_name ?? "", project_no: r.project_no ?? "-", egp_no: r.egp_no ?? "-", tor_no: r.tor_no ?? "-",
    agency: r.agency ?? "", province: r.province ?? "", district: r.district ?? "", subdistrict: r.subdistrict ?? "", company_name: r.company_name ?? "",
    tax_id: r.company_tax_id ?? "", applicant_name: r.applicant_name ?? "", sales_name: r.sales_name ?? "", total_kwp: Number(r.total_kwp).toLocaleString("en-US", { maximumFractionDigits: 3 }), doc_no: docNo ?? "",
    doc_date: thaiDate(extra.doc_date ?? ""), company_address: extra.company_address ?? "", project_ref: r.egp_no || r.project_no || "-",
    product_list: panels.join(" / ") || items.map((i) => i.product_name).join(" / "),
  };
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => (k === "items_table" ? itemsTable : esc(vals[k] ?? "")));
}

/** Wording saved before the stamp token existed: put the stamp next to the signature. */
const withStampToken = (html: string) => /\[\[\s*ตราประทับ/.test(html) ? html : html.replace(/\[\[\s*ลายเซ็น\s*\]\]/, "[[ตราประทับ]][[ลายเซ็น]]");

/** Titles printed on the SOLAR PPM originals. */
const LETTER_TITLE: Record<string, string> = { MAF: "หนังสือแต่งตั้งตัวแทนจำหน่าย", WARRANTY: "หนังสือรับประกันผลิตภัณฑ์และรับรองคุณสมบัติ" };

/** Classes the MAF / warranty templates use; shared by the print page and the editor box. */
const LETTER_CSS = `.c{text-align:center}.ind{text-indent:13mm}.gap{margin-top:5mm}.gap2{margin-top:9mm}
.sign{position:relative;text-align:center;margin-top:14mm}.sign-r{margin-left:40%;margin-top:4mm}.sign p{margin:0 0 3.4mm}
.sigline{height:17mm;display:flex;align-items:flex-end;justify-content:center;margin-bottom:1mm}.sigline img{max-height:19mm;max-width:105mm;object-fit:contain}
.stamp{position:absolute;width:44mm;left:-8mm;top:4mm}.sign-r .stamp{left:-45mm;top:12mm}.brand{height:6mm;vertical-align:middle;margin-left:24mm}`;

/** Print a letter in the A4 layout of the SOLAR PPM originals: letterhead, double frame, watermark band,
 *  title, number + date on the right, body, signature over the names, stamp at the left, footer bar. */
async function printLetter(w: Window | null, o: { title: string; no: string; date: string; body: string; draft: boolean; signed: boolean; fileName: string; approverView?: boolean; verifyUrl?: string }) {
  if (!w || w.closed) return;
  const qr = o.verifyUrl ? await qrDataUrl(o.verifyUrl, 300, "#1b2a6b") : null;
  const { data: st } = await supabase.from("tor_settings").select("letter").eq("id", 1).maybeSingle();
  const L = ((st as { letter?: TorLetter } | null)?.letter ?? {}) as TorLetter;
  const [header, footer, watermark, logo, signature, stamp] = await Promise.all([
    signedTorUrl(L.header_path), signedTorUrl(L.footer_path), signedTorUrl(L.watermark_path), signedTorUrl(L.logo_path),
    o.signed ? signedTorUrl(L.signature_path) : null, o.signed ? signedTorUrl(L.stamp_path) : null,
  ]);
  const body = withStampToken(o.body)
    .replace(/\[\[\s*ตราประทับ\s*\]\]/g, stamp ? `<img class="stamp" src="${stamp}" alt="">` : "")
    .replace(/\[\[\s*ลายเซ็น\s*\]\]/g, `<div class="sigline">${signature ? `<img src="${signature}" alt="">` : ""}</div>`)
    .replace(/\[\[\s*โลโก้\s*\]\]/g, logo ? `<img class="brand" src="${logo}" alt="SOLAR PPM">` : "SOLAR PPM");
  w.document.open();
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(o.fileName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#e5e7eb}
body{font-family:Sarabun,"TH Sarabun New",sans-serif;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:210mm;height:297mm;margin:0 auto;background:#fff;position:relative;overflow:hidden}
.head{position:absolute;left:9mm;width:189mm;top:2.5mm}.head img{width:100%;display:block}
.frame{position:absolute;left:7mm;right:7mm;top:21.8mm;bottom:11mm;border:3.5px double #1b2a6b}
.wm{position:absolute;left:0;right:0;top:98mm;opacity:.07}.wm img{width:100%;display:block}
.gold{position:absolute;left:21mm;right:13mm;top:117mm;height:1px;background:linear-gradient(90deg,#c9c9c9,#d4a017 15%,#d4a017 70%,#c9c9c9)}
.foot{position:absolute;left:0;right:0;bottom:0}.foot img{width:100%;display:block}
.content{position:absolute;left:25mm;right:25mm;top:29.5mm;bottom:16mm;font-size:13.6px;line-height:1.84}
h1{text-align:center;font-size:23px;font-weight:600;margin:0 0 2mm;color:#111827;line-height:1.4}
.meta{text-align:right;margin-bottom:0}.meta div{margin:0 0 3.6mm}
.body p{margin:0 0 3.5mm}.body table{border-collapse:collapse;width:100%;font-size:13px}.body td,.body th{border:1px solid #999;padding:2px 5px}
${LETTER_CSS}
.qr{position:absolute;right:12mm;bottom:15mm;width:24mm;text-align:center;font-size:7.5px;line-height:1.25;color:#1b2a6b}.qr img{width:22mm;height:22mm;display:block;margin:0 auto 0.6mm}
.draft{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:150px;font-weight:600;color:rgba(220,38,38,.10);transform:rotate(-28deg);pointer-events:none}
.bar{position:sticky;top:0;z-index:5;background:#0f2a5c;color:#fff;padding:8px 12px;font:13px sans-serif}.bar button{margin-left:8px}
@media print{html,body{background:#fff}.bar{display:none}.sheet{margin:0}}</style></head><body>
<div class="bar">${o.draft ? "ฉบับร่าง · " : ""}${o.approverView ? "ตัวอย่างสำหรับผู้อนุมัติ (แสดงลายเซ็น/ตราประทับ) · " : o.signed ? "" : "ยังไม่ใส่ลายเซ็น/ตราประทับ (รอ SPPM อนุมัติ) · "}กด Ctrl+P → ขนาด A4, ระยะขอบ "ไม่มี", เปิด "กราฟิกพื้นหลัง" แล้วบันทึกเป็น PDF <button onclick="print()">พิมพ์ / บันทึก PDF</button></div>
<div class="sheet">
  ${watermark ? `<div class="wm"><img src="${watermark}" alt=""></div><div class="gold"></div>` : ""}
  <div class="head">${header ? `<img src="${header}" alt="">` : ""}</div>
  <div class="frame"></div>
  <div class="content"><h1>${esc(o.title)}</h1>
    <div class="meta">${o.no ? `<div>${esc(o.no)}</div>` : ""}${o.date ? `<div>วันที่ ${esc(thaiDate(o.date))}</div>` : ""}</div>
    <div class="body">${body}</div></div>
  ${footer ? `<div class="foot"><img src="${footer}" alt=""></div>` : ""}
  ${qr ? `<div class="qr"><img src="${qr}" alt="QR"><div>สแกนตรวจสอบเอกสาร</div></div>` : ""}
  ${o.draft ? '<div class="draft">ร่าง</div>' : ""}
</div></body></html>`);
  w.document.close();
}

/** Admin writes / uploads and issues the document. fieldsOnly = Approver: only the letter no. + date (MAF / warranty). */
function IssueDoc({ req, data, onClose, onDone, fieldsOnly, seeSign }: { req: TorDocRequest; data: Data; onClose: () => void; onDone: () => void; fieldsOnly?: boolean; seeSign?: boolean }) {
  const { t, lang } = useT();
  const type = data.types.find((x) => x.id === req.doc_type_id);
  const edit = isEditDoc(type);   // MAF / warranty: we write it; everything else is uploaded
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const title = type ? (lang === "en" && type.name_en ? type.name_en : type.name_th) : "";
  const [f, setF] = useState<Required<TorDocFields>>({
    title: req.doc_fields?.title ?? LETTER_TITLE[type?.code ?? ""] ?? (type?.name_th ?? "").replace(/\s*\([^)]*\)\s*$/, ""),
    no: req.doc_fields?.no ?? (edit ? SPPM_NO_PLACEHOLDER : req.doc_no ?? ""),
    date: req.doc_fields?.date ?? bkkDate(),
  });
  const [address, setAddress] = useState("");
  useEffect(() => {
    if (!data.r.company_id) return;
    supabase.from("companies").select("address").eq("id", data.r.company_id).maybeSingle()
      .then(({ data: c }) => setAddress(((c as { address: string | null } | null)?.address ?? "").replace(/\s+/g, " ").trim()));
  }, [data.r.company_id]);
  const fromTemplate = () => type?.template_html ? fillTemplate(type.template_html, data.r, data.items, f.no || req.doc_no, { company_address: address, doc_date: f.date }) : `<p>${esc(req.other_text ?? title)}</p>`;
  // Approver: read-only view with the signature + stamp images; the date in the text follows the date field
  const startDate = useRef(f.date);
  const [sig, setSig] = useState<{ signature: string | null; stamp: string | null } | null>(null);
  useEffect(() => {
    if (!fieldsOnly || !edit) return;
    (async () => {
      const { data: st } = await supabase.from("tor_settings").select("letter").eq("id", 1).maybeSingle();
      const L = ((st as { letter?: TorLetter } | null)?.letter ?? {}) as TorLetter;
      const [signature, stamp] = await Promise.all([signedTorUrl(L.signature_path), signedTorUrl(L.stamp_path)]);
      setSig({ signature, stamp });
    })();
  }, [fieldsOnly, edit]);
  const withDate = (html: string) => {
    const a = thaiDate(startDate.current), b = thaiDate(f.date);
    return a && b && a !== b ? html.split(a).join(b) : html;
  };
  useEffect(() => {
    if (!fieldsOnly || !edit || !box.current) return;
    box.current.innerHTML = withStampToken(withDate(req.content_html ?? fromTemplate()))
      .replace(/\[\[\s*ตราประทับ\s*\]\]/g, sig?.stamp ? `<img class="stamp" src="${sig.stamp}" alt="">` : "")
      .replace(/\[\[\s*ลายเซ็น\s*\]\]/g, `<div class="sigline">${sig?.signature ? `<img src="${sig.signature}" alt="">` : ""}</div>`)
      .replace(/\[\[\s*โลโก้\s*\]\]/g, "SOLAR PPM");
  }, [fieldsOnly, edit, sig, address, f.date]); // eslint-disable-line react-hooks/exhaustive-deps
  // first open: the saved wording, else the template (once the company address is loaded)
  const filled = useRef(false);
  useEffect(() => {
    if (fieldsOnly || !edit || !box.current || filled.current) return;
    if (req.content_html) { box.current.innerHTML = req.content_html; filled.current = true; return; }
    box.current.innerHTML = fromTemplate();
    if (address || !data.r.company_id) filled.current = true;
  }, [edit, address]); // eslint-disable-line react-hooks/exhaustive-deps

  // the letter body repeats the date ("ตั้งแต่วันที่ …"): keep it in step with the date field
  function swapDate(from: string, to: string) {
    if (!box.current || !from || !to || from === to) return;
    const a = thaiDate(from), b = thaiDate(to);
    if (a && b && box.current.innerHTML.includes(a)) box.current.innerHTML = box.current.innerHTML.split(a).join(b);
  }
  async function saveFields() {
    if (!f.no.trim() || !f.date) { setErr(t("กรุณาระบุเลขที่และวันที่เอกสาร", "Enter the document no. and date")); return false; }
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("tor_doc_set_fields", { p_req: req.id, p_no: f.no.trim(), p_date: f.date, p_content: req.content_html != null ? withDate(req.content_html) : null });
    setBusy(false);
    if (error) { setErr(errText(error)); return false; }
    setSaved(t("บันทึกแล้ว", "Saved"));
    return true;
  }
  async function saveText() {
    if (fieldsOnly) return (await saveFields()) ? box.current?.innerHTML ?? null : null;
    if (!box.current) return null;
    const html = box.current.innerHTML;
    const { error } = await supabase.from("tor_doc_requests").update({ content_html: html, doc_fields: { title: f.title.trim(), no: f.no.trim(), date: f.date } }).eq("id", req.id);
    if (error) { setErr(errText(error)); return null; }
    setSaved(t("บันทึกแล้ว", "Saved"));
    return html;
  }
  async function print() {
    if (!type) return;
    if (edit) {
      const w = preparePrintWindow();
      await saveText();
      await printLetter(w, { title: f.title || title, no: f.no, date: f.date, body: fieldsOnly ? withDate(req.content_html ?? fromTemplate()) : box.current?.innerHTML ?? fromTemplate(), draft: req.status !== "issued", signed: !!seeSign || data.r.sppm_status === "approved", approverView: !!seeSign && data.r.sppm_status !== "approved", verifyUrl: req.verify_token ? torVerifyUrl(req.verify_token) : undefined, fileName: `${f.no || type.code}-${data.r.reg_no}` });
      return;
    }
    const w = preparePrintWindow();
    await openPrintDoc({ title: type.name_th, titleEn: type.name_en ?? undefined, docNo: req.doc_no ?? t("(ออกเลขเมื่อยืนยัน)", "(numbered on issue)"), date: new Date().toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "long" }),
      extra: [["อ้างอิง / Ref.", data.r.reg_no]], watermark: req.status === "issued" ? null : "ร่าง", body: fromTemplate(), signatures: ["ผู้มีอำนาจลงนาม / Authorized signature"], fileName: `${req.doc_no ?? type.code}-${data.r.reg_no}` }, w);
  }
  async function confirm() {
    if (!edit && !file && !req.file_path) { setErr(t("กรุณาเลือกไฟล์เอกสารที่จะอัปโหลด", "Choose the file to upload")); return; }
    setBusy(true); setErr(null);
    try {
      if (edit) await saveText();
      let path: string | null = null;
      if (file) path = (await uploadTorFile(data.r.id, file, "issued")).path;
      const { error } = await supabase.rpc("tor_issue_doc", { p_req: req.id, p_file_path: path });
      if (error) throw error;
      onDone();
    } catch (x) { setErr(errText(x)); }
    setBusy(false);
  }
  async function setStatus(status: "requested" | "cancelled") {
    const ask = status === "cancelled"
      ? t("ยกเลิกเอกสารนี้? ลูกค้าจะไม่เห็นเอกสารนี้อีก (ระบุเหตุผลได้ ลูกค้าจะเห็นในประวัติ)", "Cancel this document? The customer will no longer see it. (Optional reason, shown to the customer.)")
      : req.status === "issued"
        ? t("ย้อนกลับเป็น \"รอออกเอกสาร\"? ไฟล์ที่แนบจะถูกเอาออก เลขเอกสารเดิมจะใช้ต่อเมื่อออกใหม่ (ระบุเหตุผลได้)", "Take back to \"Requested\"? The attached file is removed; the number is kept for re-issue. (Optional reason.)")
        : t("เปิดคำขอเอกสารนี้ใหม่?", "Reopen this document request?");
    const note = prompt(ask, "");
    if (note === null) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc("tor_doc_set_status", { p_req: req.id, p_status: status, p_note: note || null });
    setBusy(false);
    if (error) setErr(errText(error)); else onDone();
  }
  const issueLabel = req.status === "issued" ? t("บันทึก", "Save") : edit ? t("ยืนยันออกเอกสาร (ออกเลขที่)", "Issue (assign number)") : t("อัปโหลดและส่งให้ลูกค้า", "Upload & issue");
  return (
    <Modal open onClose={onClose} wide={edit} title={`${fieldsOnly ? t("แก้เลขที่ / วันที่เอกสาร", "Document no. / date") : edit ? t("แก้ไขและออกเอกสาร", "Edit & issue") : t("อัปโหลดเอกสาร", "Upload document")}: ${title}`}
      footer={fieldsOnly ? <>
        <Button variant="ghost" onClick={onClose}>{t("ปิด", "Close")}</Button>
        <Button onClick={async () => { if (await saveFields()) onDone(); }} loading={busy}>{t("บันทึกเลขที่และวันที่", "Save no. & date")}</Button>
      </> : <>
        {req.status === "issued" && <Button variant="ghost" onClick={() => setStatus("requested")} disabled={busy}>{t("ย้อนกลับเป็นรอออก", "Take back")}</Button>}
        {req.status !== "cancelled" && <Button variant="ghost" className="text-red-600" onClick={() => setStatus("cancelled")} disabled={busy}>{t("ยกเลิกเอกสาร", "Cancel document")}</Button>}
        {req.status === "cancelled" && <Button variant="secondary" onClick={() => setStatus("requested")} disabled={busy}>{t("เปิดคำขอใหม่", "Reopen")}</Button>}
        <Button variant="ghost" onClick={onClose}>{t("ปิด", "Close")}</Button>
        {req.status !== "cancelled" && <Button onClick={confirm} loading={busy}>{issueLabel}</Button>}
      </>}>
      <div className="space-y-4 text-sm">
        {req.status === "cancelled" && <Alert>{t("เอกสารนี้ถูกยกเลิกแล้ว กด \"เปิดคำขอใหม่\" เพื่อออกเอกสารอีกครั้ง", "This document was cancelled. Reopen it to issue again.")}</Alert>}
        {req.other_text && <p>{t("ลูกค้าระบุ", "Customer asked for")}: <b>{req.other_text}</b></p>}
        {!edit && <p>{t("เลขเอกสาร", "Document no.")}: <b className="font-mono">{req.doc_no ?? (type?.number_prefix ? `${type.number_prefix}-YYYY-NNNN (${t("ออกอัตโนมัติ", "auto")})` : t("ไม่มีเลข", "none"))}</b></p>}
        {edit ? (
          <>
            <div className="grid gap-3 sm:grid-cols-[2fr_1.4fr_1fr]">
              <Field label={t("หัวเรื่องเอกสาร", "Title")}><Input value={f.title} disabled={fieldsOnly} onChange={(e) => { setF({ ...f, title: e.target.value }); setSaved(null); }} /></Field>
              <Field label={t("เลขที่เอกสาร", "Document no.")} hint={req.doc_no && f.no !== req.doc_no ? t(`เลขในระบบ ${req.doc_no}`, `System no. ${req.doc_no}`) : f.no.includes("XXXX") ? t("ผู้อนุมัติจะแก้เป็นเลขจริง เช่น SPPM-CD-6508-2845", "Approver fills in the real no., e.g. SPPM-CD-6508-2845") : t("เช่น SPPM-CD-6508-2845", "e.g. SPPM-CD-6508-2845")}>
                <Input className="font-mono" value={f.no} onChange={(e) => { setF({ ...f, no: e.target.value }); setSaved(null); }} placeholder={SPPM_NO_PLACEHOLDER} />
              </Field>
              <Field label={t("วันที่เอกสาร", "Date")} hint={thaiDate(f.date)}><Input type="date" value={f.date} onChange={(e) => { if (!fieldsOnly) swapDate(f.date, e.target.value); setF({ ...f, date: e.target.value }); setSaved(null); }} /></Field>
            </div>
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="font-semibold text-navy-900">{fieldsOnly ? t("เนื้อหาเอกสาร", "Content") : t("แก้ไขเนื้อหา", "Edit the content")}</span>
                <span className="text-xs text-slate-500">{fieldsOnly ? t("ผู้อนุมัติแก้ได้เฉพาะเลขที่และวันที่ (วันที่ในเนื้อหาเปลี่ยนตามให้)", "Approver changes only the no. and date (the date in the text follows)") : t("คลิกในกรอบแล้วพิมพ์แก้ได้เลย", "Click inside the box to edit")}</span>
                {!fieldsOnly && <span className="ml-auto flex gap-2">
                  <Button variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => { if (box.current && confirmReset()) box.current.innerHTML = fromTemplate(); }}>{t("ดึงจากแม่แบบใหม่", "Reset from template")}</Button>
                  <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={saveText}>{t("บันทึก", "Save")}</Button>
                </span>}
              </div>
              <style>{LETTER_CSS.replace(/(^|\})\s*\./g, "$1 .tor-letter .")}</style>
              <div ref={box} contentEditable={!fieldsOnly} suppressContentEditableWarning onInput={() => setSaved(null)}
                className="tor-letter max-h-[55vh] min-h-[12rem] overflow-y-auto rounded-xl bg-white px-10 py-5 text-[15px] leading-relaxed ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-navy-500 [&_p]:mb-2 [&_table]:w-full [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_th]:border [&_th]:border-slate-200 [&_th]:px-2" />
              {!fieldsOnly && <p className="mt-1 text-xs text-slate-500">{t("[[ลายเซ็น]] [[ตราประทับ]] [[โลโก้]] = ตำแหน่งรูปจากหน้าตั้งค่า (ลายเซ็น/ตราประทับขึ้นเมื่อ SPPM อนุมัติแล้ว)", "[[ลายเซ็น]] [[ตราประทับ]] [[โลโก้]] mark where the Settings images go")}</p>}
              {saved && <p className="mt-1 text-xs text-emerald-700">{saved}</p>}
            </div>
            <Button variant="secondary" onClick={print}>{t("ดูตัวอย่าง / พิมพ์เป็น PDF", "Preview / print PDF")}</Button>
            {!fieldsOnly && <Field label={t("แนบไฟล์ PDF ที่ลงนามแล้ว (ลูกค้าดาวน์โหลดได้)", "Signed PDF (customer can download)")}><FilePick accept=".pdf,image/*" file={file} onPick={setFile} /></Field>}
          </>
        ) : (
          <Field label={t("เลือกไฟล์เอกสาร (PDF / รูป / Word / Excel) · ลูกค้าดาวน์โหลดได้เมื่อโครงการอนุมัติ", "Choose the file (PDF / image / Word / Excel) · customer downloads it once approved")} required={!req.file_path}>
            <FilePick accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.zip" file={file} onPick={(f) => { setFile(f); setErr(null); }} />
            {req.file_path && !file && <span className="mt-1 block text-xs text-slate-500">{t("มีไฟล์แนบอยู่แล้ว เลือกไฟล์ใหม่เพื่อแทนที่", "A file is attached; choose another to replace it")}</span>}
          </Field>
        )}
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  );
  function confirmReset() { return window.confirm(t("แทนเนื้อหาที่แก้ไว้ด้วยแม่แบบ? (ใช้เลขที่และวันที่ที่กรอกไว้)", "Replace the edited content with the template? (uses the number and date above)")); }
}

/** Admin: change the sales in charge (logged in the history as an edit). */
function SalesChange({ r, onSaved, onError }: { r: TorRegistration; onSaved: () => void; onError: (m: string) => void }) {
  const { t } = useT();
  const [list, setList] = useState<{ id: string; full_name: string; department: string }[]>([]);
  const [val, setVal] = useState(r.sales_member_id ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from("team_members").select("id, full_name, department").order("sort").order("full_name")
      .then(({ data }) => setList((data ?? []) as typeof list));
  }, []);
  useEffect(() => setVal(r.sales_member_id ?? ""), [r.sales_member_id]);
  async function save() {
    setBusy(true);
    const { error } = await supabase.from("tor_registrations").update({ sales_member_id: val || null }).eq("id", r.id);
    setBusy(false);
    if (error) onError(errText(error)); else onSaved();
  }
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <div className="min-w-[14rem] flex-1">
        <Select value={val} onChange={(e) => setVal(e.target.value)} aria-label={t("เปลี่ยนเซลล์ที่ดูแล", "Change sales")}>
          <option value="">{t("— ไม่ระบุ —", "— None —")}</option>
          {list.filter((m) => m.department === "sales" || m.id === r.sales_member_id).map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </Select>
      </div>
      <Button variant="secondary" className="!py-2 text-xs" onClick={save} loading={busy} disabled={val === (r.sales_member_id ?? "")}>{t("เปลี่ยนเซลล์", "Change sales")}</Button>
    </div>
  );
}

/** Admin: add a document type to a submitted request. */
function AddDoc({ data, onAdded, onError }: { data: Data; onAdded: () => void; onError: (m: string) => void }) {
  const { t, lang } = useT();
  const have = new Set(data.reqs.map((q) => q.doc_type_id));
  const options = data.types.filter((x) => x.is_active && !have.has(x.id));
  const [pick, setPick] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const ty = options.find((x) => x.id === pick);
  if (!options.length) return null;
  async function add() {
    if (!ty) return;
    if (ty.is_other && !other.trim()) { onError(t("กรุณาระบุรายละเอียดเอกสาร \"อื่น ๆ\"", "Describe the \"Other\" document")); return; }
    setBusy(true);
    const { error } = await supabase.from("tor_doc_requests").insert({ registration_id: data.r.id, doc_type_id: ty.id, other_text: ty.is_other ? other.trim() : null });
    setBusy(false);
    if (error) onError(errText(error)); else { setPick(""); setOther(""); onAdded(); }
  }
  return (
    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select className="!w-auto min-w-[12rem] flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t("เพิ่มเอกสาร", "Add document")}>
          <option value="">{t("+ เพิ่มเอกสารที่ขอ", "+ Add a document")}</option>
          {options.map((x) => <option key={x.id} value={x.id}>{lang === "en" && x.name_en ? x.name_en : x.name_th}</option>)}
        </Select>
        <Button variant="secondary" className="!py-2 text-xs" onClick={add} loading={busy} disabled={!pick}>{t("เพิ่ม", "Add")}</Button>
      </div>
      {ty?.is_other && <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder={t("ระบุเอกสารที่ต้องการ", "Which document?")} maxLength={300} />}
    </div>
  );
}

/** Big "choose file" button (also takes a dropped file) instead of the browser's plain file input. */
function FilePick({ accept, file, onPick }: { accept: string; file: File | null; onPick: (f: File | null) => void }) {
  const { t } = useT();
  const [over, setOver] = useState(false);
  return (
    <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) onPick(f); }}
      className={`mt-1 flex cursor-pointer flex-wrap items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition ${over ? "border-navy-500 bg-navy-50" : "border-slate-300 bg-slate-50 hover:border-navy-400"}`}>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      <span className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white shadow-sm">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {file ? t("เปลี่ยนไฟล์", "Change file") : t("เลือกไฟล์", "Choose file")}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm text-slate-600">{file ? <b className="text-navy-900">{file.name}</b> : t("หรือลากไฟล์มาวางตรงนี้", "or drop a file here")}</span>
      {file && <button type="button" className="text-xs text-red-600 hover:underline" onClick={(e) => { e.preventDefault(); onPick(null); }}>{t("เอาออก", "Remove")}</button>}
    </label>
  );
}
