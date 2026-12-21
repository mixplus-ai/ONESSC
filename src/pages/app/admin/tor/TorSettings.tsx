import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Loading, Modal, Textarea } from "../../../../components/ui";
import { supabase } from "../../../../lib/supabase";
import { exportXlsx } from "../../../../lib/reports";
import { LETTER_SLOTS, errText, signedTorUrl, useT, type TorDocType, type TorLetter, type TorSettings } from "../../../../lib/tor";

const IMPORT_COLS = ["legacy_reg_id", "created_at", "project_name", "project_no", "egp_no", "tor_no", "agency", "province", "district", "subdistrict",
  "project_size_kwp", "total_kwp", "company_tax_id", "company_name", "applicant_name", "applicant_email", "applicant_phone", "sales_name", "status", "decision_reason", "details"];
const PLACEHOLDERS = "{{reg_no}} {{project_name}} {{project_no}} {{egp_no}} {{tor_no}} {{agency}} {{province}} {{district}} {{subdistrict}} {{company_name}} {{tax_id}} {{applicant_name}} {{sales_name}} {{total_kwp}} {{doc_no}} {{doc_date}} {{company_address}} {{project_ref}} {{product_list}} {{items_table}}";

/** TOR Settings: e-mail + duplicate threshold, document types / templates / numbering, SOLAR PPM import. */
export function SettingsTab() {
  const { t } = useT();
  const [s, setS] = useState<TorSettings | null>(null);
  const [emails, setEmails] = useState("");
  const [types, setTypes] = useState<TorDocType[] | null>(null);
  const [edit, setEdit] = useState<Partial<TorDocType> | null>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => Promise.all([
    supabase.from("tor_settings").select("*").eq("id", 1).single(),
    supabase.from("tor_doc_types").select("*").order("sort"),
  ]).then(([a, b]) => { setS(a.data as TorSettings); setEmails(((a.data as TorSettings | null)?.admin_emails ?? []).join(", ")); setTypes((b.data ?? []) as TorDocType[]); });
  useEffect(() => { load(); }, []);

  async function save() {
    if (!s) return;
    setBusy(true); setMsg(null);
    const list = emails.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    const bad = list.filter((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (bad.length) { setBusy(false); setMsg({ tone: "red", text: `${t("อีเมลไม่ถูกต้อง", "Invalid e-mail")}: ${bad.join(", ")}` }); return; }
    const { error } = await supabase.from("tor_settings").update({
      email_enabled: s.email_enabled, email_from: s.email_from || null, email_from_name: s.email_from_name || null, admin_emails: list,
      sim_threshold: Number(s.sim_threshold), require_files: s.require_files, form_notice: s.form_notice || null,
    }).eq("id", 1);
    setBusy(false);
    setMsg(error ? { tone: "red", text: errText(error) } : { tone: "green", text: t("บันทึกแล้ว", "Saved") });
  }
  async function saveType() {
    if (!edit) return;
    setBusy(true);
    const body = { code: (edit.code ?? "").toUpperCase().trim(), name_th: edit.name_th?.trim(), name_en: edit.name_en || null, is_other: !!edit.is_other,
      number_prefix: edit.number_prefix ? edit.number_prefix.toUpperCase().trim() : null, template_html: edit.template_html || null, is_active: edit.is_active ?? true, sort: Number(edit.sort ?? 0) };
    const { error } = edit.id ? await supabase.from("tor_doc_types").update(body).eq("id", edit.id) : await supabase.from("tor_doc_types").insert(body);
    setBusy(false);
    if (error) { setMsg({ tone: "red", text: errText(error) }); return; }
    setEdit(null); load();
  }

  if (!s || !types) return <Loading />;
  return (
    <div className="space-y-5">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Card>
        <h2 className="mb-4 font-semibold text-navy-900">{t("อีเมลและการตรวจซ้ำ", "E-mail and duplicate check")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={s.email_enabled} onChange={(e) => setS({ ...s, email_enabled: e.target.checked })} />{t("เปิดส่งอีเมลอัตโนมัติ (ยืนยันการลงทะเบียน, แจ้ง Admin, แจ้งผล)", "Send e-mails automatically (confirmation, Admin alert, result)")}</label>
          <Field label={t("อีเมลผู้ส่ง", "Sender e-mail")} hint={t("เว้นว่าง = ใช้อีเมลผู้ส่งของงานเคลม/อบรม", "Blank = use the claims / training sender")}><Input value={s.email_from ?? ""} onChange={(e) => setS({ ...s, email_from: e.target.value })} /></Field>
          <Field label={t("ชื่อผู้ส่ง", "Sender name")}><Input value={s.email_from_name ?? ""} onChange={(e) => setS({ ...s, email_from_name: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label={t("อีเมล Admin ส่วนกลาง (รับแจ้งเตือนทุกคำขอใหม่)", "Central Admin inbox (alerted on every new request)")} hint={t("คั่นด้วย , ได้หลายอีเมล", "Separate several with commas")}><Input value={emails} onChange={(e) => setEmails(e.target.value)} /></Field></div>
          <Field label={t("เกณฑ์ความคล้ายชื่อโครงการ", "Name similarity threshold")} hint={t("0.90 = 90% ขึ้นไปจึงเตือนว่าอาจซ้ำ", "0.90 = warn from 90%")}><Input type="number" min={0.5} max={1} step={0.01} value={s.sim_threshold} onChange={(e) => setS({ ...s, sim_threshold: Number(e.target.value) })} /></Field>
          <label className="flex items-center gap-2 self-end pb-3 text-sm"><input type="checkbox" checked={s.require_files} onChange={(e) => setS({ ...s, require_files: e.target.checked })} />{t("บังคับแนบไฟล์อย่างน้อย 1 ไฟล์", "Require at least one attachment")}</label>
          <div className="sm:col-span-2"><Field label={t("ข้อความแจ้งลูกค้าบนแบบฟอร์ม", "Notice shown on the form")}><Textarea rows={2} value={s.form_notice ?? ""} onChange={(e) => setS({ ...s, form_notice: e.target.value })} /></Field></div>
        </div>
        <Button className="mt-4" onClick={save} loading={busy}>{t("บันทึก", "Save")}</Button>
      </Card>

      <LetterCard letter={s.letter ?? {}} onSaved={(letter) => setS({ ...s, letter })} onMsg={setMsg} />

      <Card>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-navy-900">{t("ประเภทเอกสาร แม่แบบ และเลขเอกสาร", "Document types, templates and numbering")}</h2>
          <Button variant="secondary" onClick={() => setEdit({ is_active: true, sort: (types.at(-1)?.sort ?? 0) + 10 })}>+ {t("เพิ่มประเภท", "Add type")}</Button></div>
        <ul className="divide-y divide-slate-100 text-sm">
          {types.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-24 font-mono text-xs">{d.code}</span>
              <span className="min-w-0 flex-1"><span className="font-medium">{d.name_th}</span>{d.name_en && <span className="block text-xs text-slate-500">{d.name_en}</span>}</span>
              {d.number_prefix && <Badge tone="navy">{d.number_prefix}-YYYY-NNNN</Badge>}
              {d.template_html && <Badge>{t("มีแม่แบบ", "Template")}</Badge>}
              {d.is_other && <Badge tone="amber">Other</Badge>}
              {!d.is_active && <Badge tone="red">{t("ปิดใช้", "Inactive")}</Badge>}
              <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => setEdit(d)}>{t("แก้ไข", "Edit")}</button>
            </li>
          ))}
        </ul>
      </Card>

      <LegacyImport />

      {edit && (
        <Modal open wide onClose={() => setEdit(null)} title={edit.id ? t("แก้ไขประเภทเอกสาร", "Edit document type") : t("เพิ่มประเภทเอกสาร", "Add document type")}
          footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t("ยกเลิก", "Cancel")}</Button><Button onClick={saveType} loading={busy}>{t("บันทึก", "Save")}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("รหัส (A-Z 0-9 _)", "Code (A-Z 0-9 _)")} required><Input value={edit.code ?? ""} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></Field>
            <Field label={t("คำนำหน้าเลขเอกสาร", "Number prefix")} hint={t("เว้นว่าง = ไม่ออกเลข", "Blank = no number")}><Input value={edit.number_prefix ?? ""} onChange={(e) => setEdit({ ...edit, number_prefix: e.target.value })} /></Field>
            <Field label={t("ชื่อภาษาไทย", "Thai name")} required><Input value={edit.name_th ?? ""} onChange={(e) => setEdit({ ...edit, name_th: e.target.value })} /></Field>
            <Field label={t("ชื่อภาษาอังกฤษ", "English name")}><Input value={edit.name_en ?? ""} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} /></Field>
            <Field label={t("ลำดับ", "Sort")}><Input type="number" value={edit.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) })} /></Field>
            <div className="flex items-end gap-4 pb-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!edit.is_other} onChange={(e) => setEdit({ ...edit, is_other: e.target.checked })} />Other ({t("ให้ลูกค้าระบุ", "customer describes")})</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.is_active ?? true} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />{t("เปิดใช้", "Active")}</label>
            </div>
            <div className="sm:col-span-2"><Field label={t("แม่แบบ (HTML) พิมพ์บนหัวจดหมายบริษัท", "Template (HTML), printed on the company letterhead")} hint={PLACEHOLDERS}><Textarea rows={8} className="font-mono text-xs" value={edit.template_html ?? ""} onChange={(e) => setEdit({ ...edit, template_html: e.target.value })} /></Field></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function LegacyImport() {
  const { t } = useT();
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  async function pick(f: File | undefined) {
    if (!f) return;
    setMsg(null);
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheets = await readXlsxFile(f);
    const data = (sheets[0]?.data ?? []) as unknown[][];
    const head = (data[0] ?? []).map((h) => String(h ?? "").trim().toLowerCase());
    if (!head.includes("legacy_reg_id")) { setMsg({ tone: "red", text: t("ไม่พบคอลัมน์ legacy_reg_id ในแถวแรก", "Column legacy_reg_id is missing from the first row") }); return; }
    const out = data.slice(1).map((r) => Object.fromEntries(head.map((h, i) => {
      const v = r[i];
      return [h, v instanceof Date ? v.toISOString() : v == null ? null : String(v).trim()];
    }))).filter((r) => r.legacy_reg_id);
    setRows(out);
  }
  async function run() {
    if (!rows) return;
    setBusy(true); setMsg(null);
    let ins = 0, upd = 0;
    try {
      for (let i = 0; i < rows.length; i += 200) {
        const { data, error } = await supabase.rpc("tor_import_legacy", { p_rows: rows.slice(i, i + 200) });
        if (error) throw error;
        ins += (data as { inserted: number }).inserted; upd += (data as { updated: number }).updated;
      }
      setMsg({ tone: "green", text: t(`นำเข้าใหม่ ${ins} · อัปเดต ${upd} รายการ`, `${ins} imported · ${upd} updated`) });
      setRows(null);
    } catch (x) { setMsg({ tone: "red", text: errText(x) }); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="font-semibold text-navy-900">{t("นำเข้าข้อมูลจากระบบ SOLAR PPM เดิม", "Import from the old SOLAR PPM system")}</h2>
      <p className="mt-1 text-sm text-slate-500">{t("เก็บ Legacy Registration ID และวันที่สร้างเดิม · ออกเลข TOR-ปีเดิม-XXXXXX ให้ · นำเข้าซ้ำได้ (อัปเดตตาม legacy_reg_id) · ไม่ส่งอีเมล", "Keeps the legacy Registration ID and original created date · assigns TOR-<original year>-XXXXXX · re-importing updates by legacy_reg_id · sends no e-mail")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => exportXlsx("tor_import_template.xlsx", [{ name: "import", header: IMPORT_COLS, body: [["PPM-0001", "2025-03-01 10:00", "โครงการติดตั้งโซลาร์เซลล์ …", "P-68/001", "68019000001", "", "อบต.ตัวอย่าง", "ขอนแก่น", "", "", "100", "100", "0105566188272", "บริษัทตัวอย่าง จำกัด", "", "", "", "approved", "", ""]], numeric: IMPORT_COLS.map(() => false) }])}>{t("ดาวน์โหลดไฟล์ตัวอย่าง", "Download template")}</Button>
        <label className="inline-flex cursor-pointer items-center rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-navy-800 ring-1 ring-slate-300 hover:bg-slate-50">
          {t("เลือกไฟล์ Excel", "Choose Excel file")}<input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {rows && <Button onClick={run} loading={busy}>{t(`นำเข้า ${rows.length} รายการ`, `Import ${rows.length} rows`)}</Button>}
      </div>
      <p className="mt-2 text-xs text-slate-500">status: approved / rejected / in_progress · created_at: {t("วันเวลาเดิม (เวลาไทย)", "original date-time (Bangkok)")}</p>
      {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
    </Card>
  );
}

/** Letterhead, watermark, footer, signature and stamp for the MAF / warranty letters (SOLAR PPM layout). */
function LetterCard({ letter, onSaved, onMsg }: { letter: TorLetter; onSaved: (l: TorLetter) => void; onMsg: (m: { tone: "green" | "red"; text: string }) => void }) {
  const { t } = useT();
  const [urls, setUrls] = useState<Partial<Record<keyof TorLetter, string | null>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    Promise.all(LETTER_SLOTS.map(async (x) => [x.key, await signedTorUrl(letter[x.key])] as const)).then((l) => setUrls(Object.fromEntries(l)));
  }, [letter]);
  async function put(key: keyof TorLetter, file: File | null) {
    setBusy(key);
    try {
      let path: string | undefined;
      if (file) {
        if (!/^image\//.test(file.type)) throw new Error(t("ต้องเป็นไฟล์รูปภาพ (PNG/JPG)", "Images only (PNG/JPG)"));
        path = `letter/${key.replace("_path", "")}-${Date.now()}.${(file.name.split(".").pop() ?? "png").toLowerCase()}`;
        const up = await supabase.storage.from("tor-files").upload(path, file, { contentType: file.type });
        if (up.error) throw up.error;
      }
      const old = letter[key];
      const next = { ...letter, [key]: path };
      if (!path) delete next[key];
      const { error } = await supabase.from("tor_settings").update({ letter: next }).eq("id", 1);
      if (error) throw error;
      if (old) await supabase.storage.from("tor-files").remove([old]);
      onSaved(next);
      onMsg({ tone: "green", text: t("บันทึกแล้ว", "Saved") });
    } catch (x) { onMsg({ tone: "red", text: errText(x) }); }
    setBusy(null);
  }
  return (
    <Card>
      <h2 className="font-semibold text-navy-900">{t("หัวกระดาษ ลายเซ็น และตราประทับ (MAF / หนังสือรับประกัน)", "Letterhead, signature and stamp (MAF / warranty)")}</h2>
      <p className="mb-4 mt-1 text-xs text-slate-500">{t("ใช้กับแบบพิมพ์ \"แก้ไขและออกเอกสาร\" · ลายเซ็นและตราประทับจะพิมพ์ลงเอกสารเฉพาะเมื่อ SPPM อนุมัติแล้ว ก่อนหน้านั้นเป็นฉบับร่าง", "Used by \"Edit & issue\" letters · signature and stamp print only after SPPM approved")}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {LETTER_SLOTS.map((x) => (
          <div key={x.key} className="rounded-xl p-3 ring-1 ring-slate-200">
            <div className="text-sm font-semibold">{t(x.th, x.en)}</div>
            <div className="mb-2 text-xs text-slate-500">{x.hintTh}</div>
            <div className="mb-2 flex h-20 items-center justify-center rounded-lg bg-slate-50 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
              {urls[x.key] ? <img src={urls[x.key]!} alt="" className="max-h-20 max-w-full object-contain" /> : <span className="text-xs text-slate-400">{t("ยังไม่มีรูป", "No image")}</span>}
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer text-xs font-semibold text-navy-700 hover:underline">{busy === x.key ? t("กำลังอัปโหลด…", "Uploading…") : letter[x.key] ? t("เปลี่ยนรูป", "Replace") : t("อัปโหลดรูป", "Upload")}
                <input type="file" accept="image/*" className="sr-only" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; if (f) put(x.key, f); }} />
              </label>
              {letter[x.key] && <button type="button" className="text-xs text-red-600 hover:underline" disabled={!!busy} onClick={() => put(x.key, null)}>{t("ลบ", "Remove")}</button>}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
