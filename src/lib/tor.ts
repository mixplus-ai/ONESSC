// TOR Project Registration: shared types, Thai/English labels, Bangkok dates, files and kWp helpers.
// Workflow rules live in the database (migration 20261221000074): tor_submit, tor_take_next, tor_forward, tor_decide …
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export type TorStatus = "draft" | "in_progress" | "approved" | "rejected";
export type TorStage = "draft" | "queue" | "admin_review" | "pending_approval" | "approved" | "rejected";

export interface TorRegistration {
  id: string;
  reg_no: string | null;
  status: TorStatus;
  stage: TorStage;
  user_id: string | null;
  company_id: string | null;
  client_token: string | null;
  applicant_name: string | null;
  applicant_email: string | null;
  applicant_phone: string | null;
  applicant_position: string | null;
  company_name: string | null;
  company_tax_id: string | null;
  sales_member_id: string | null;
  sales_name: string | null;
  project_id?: string | null;
  sppm_status: TorSppm | null;
  sppm_sent_at: string | null;
  sppm_decided_at: string | null;
  sppm_note: string | null;
  sppm_by: string | null;
  project_name: string | null;
  project_no: string | null;
  egp_no: string | null;
  tor_no: string | null;
  agency: string | null;
  province: string | null;
  district: string | null;
  subdistrict: string | null;
  project_size_kwp: number | null;
  details: string | null;
  total_kwp: number;
  doc_note: string | null;
  submitted_at: string | null;
  queue_seq: number | null;
  dup_flag: boolean;
  reviewer_id: string | null;
  review_started_at: string | null;
  review_note: string | null;
  forwarded_by: string | null;
  forwarded_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  source: "portal" | "solar_ppm";
  legacy_reg_id: string | null;
  legacy_created_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TorItem {
  id?: string;
  registration_id?: string;
  variant_id: string | null;
  sku: string | null;
  product_name: string;
  brand: string | null;
  category: string | null;
  qty: number;
  watt_per_unit: number;
  kwp?: number;
  sort?: number;
}

export interface TorDocType {
  id: string;
  code: string;
  name_th: string;
  name_en: string | null;
  is_other: boolean;
  number_prefix: string | null;
  template_html: string | null;
  is_active: boolean;
  sort: number;
}

export interface TorDocRequest {
  id: string;
  registration_id: string;
  doc_type_id: string;
  other_text: string | null;
  status: "requested" | "issued" | "cancelled";
  doc_no: string | null;
  issued_at: string | null;
  issued_by: string | null;
  file_path: string | null;
  content_html: string | null;
  doc_fields: TorDocFields | null;
  verify_token?: string;
  library_id?: string | null;   // picked from the document library (tor_library)
  created_at: string;
}
/** Public page the QR on MAF / warranty letters opens. */
export const torVerifyUrl = (token: string) => `${window.location.origin}/verify/doc/${token}`;

export interface TorFile {
  id: string;
  registration_id: string;
  kind: "attachment" | "issued" | "internal";
  path: string;
  file_name: string;
  size: number | null;
  mime: string | null;
  uploaded_by: string | null;
  created_at: string;
}

export interface TorEvent {
  id: number;
  registration_id: string;
  action: string;
  from_stage: string | null;
  to_stage: string | null;
  note: string | null;
  public_note: boolean;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  actor_id: string | null;
  created_at: string;
}

export interface TorDuplicate {
  id: string;
  registration_id: string;
  match_id: string;
  kind: "project_no" | "egp_no" | "name";
  score: number;
  status: "open" | "duplicate" | "not_duplicate";
  note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface TorSettings {
  id: 1;
  email_enabled: boolean;
  email_from: string | null;
  email_from_name: string | null;
  admin_emails: string[];
  sim_threshold: number;
  require_files: boolean;
  form_notice: string | null;
  letter?: TorLetter;
}

// ---------------------------------------------------------------------------
// Language (TH / EN) — remembered per browser, shared by every TOR page
// ---------------------------------------------------------------------------
export type Lang = "th" | "en";
const LANG_KEY = "torLang";
const listeners = new Set<() => void>();
const readLang = (): Lang => {
  try { return localStorage.getItem(LANG_KEY) === "en" ? "en" : "th"; } catch { return "th"; }
};
let lang: Lang = readLang();
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(LANG_KEY, l); } catch { /* private mode */ }
  listeners.forEach((f) => f());
}
/** t("ไทย", "English") picks the text for the chosen language. */
export function useT() {
  const l = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => lang);
  const t = (th: string, en: string) => (l === "en" ? en : th);
  return { t, lang: l };
}

export const STATUS_LABEL: Record<TorStatus, [string, string]> = {
  draft: ["ฉบับร่าง", "Draft"],
  in_progress: ["กำลังดำเนินการ", "In Progress"],
  approved: ["อนุมัติ", "Approved"],
  rejected: ["ไม่อนุมัติ", "Rejected"],
};
export const STATUS_TONE: Record<TorStatus, "slate" | "amber" | "green" | "red"> = {
  draft: "slate", in_progress: "amber", approved: "green", rejected: "red",
};
export const STAGE_LABEL: Record<TorStage, [string, string]> = {
  draft: ["ฉบับร่าง", "Draft"],
  queue: ["รอในคิวกลาง", "In queue"],
  admin_review: ["Admin กำลังตรวจสอบ", "Admin review"],
  pending_approval: ["รออนุมัติ", "Pending approval"],
  approved: ["อนุมัติ", "Approved"],
  rejected: ["ไม่อนุมัติ", "Rejected"],
};
export const STAGE_TONE: Record<TorStage, "slate" | "amber" | "green" | "red" | "navy"> = {
  draft: "slate", queue: "amber", admin_review: "navy", pending_approval: "navy", approved: "green", rejected: "red",
};
/** MAF and the warranty letter are written by us (edit the template, then print / sign);
 *  every other requested document is simply uploaded (datasheet, certificates, letters…). */
/** Letter look (TOR Settings): image paths in tor-files/letter/… */
export interface TorLetter { logo_path?: string; header_path?: string; footer_path?: string; watermark_path?: string; signature_path?: string; stamp_path?: string }
export const LETTER_SLOTS: { key: keyof TorLetter; th: string; en: string; hintTh: string }[] = [
  { key: "header_path", th: "หัวกระดาษ", en: "Letterhead", hintTh: "แถบบนสุด: โลโก้ + ชื่อบริษัท ที่อยู่ เบอร์โทร (ภาพกว้างเต็มหน้า)" },
  { key: "watermark_path", th: "ลายน้ำ", en: "Watermark", hintTh: "ภาพจาง ๆ กลางหน้า" },
  { key: "footer_path", th: "แถบท้ายกระดาษ", en: "Footer", hintTh: "แถบล่างซ้าย" },
  { key: "logo_path", th: "โลโก้เล็ก", en: "Small logo", hintTh: "แทนคำ [[โลโก้]] ในประโยค \"ภายใต้เครื่องหมายการค้า\"" },
  { key: "signature_path", th: "ลายเซ็นผู้มีอำนาจ", en: "Signature", hintTh: "PNG พื้นใส · พิมพ์เฉพาะเมื่อ SPPM อนุมัติแล้ว" },
  { key: "stamp_path", th: "ตราประทับบริษัท", en: "Company stamp", hintTh: "PNG พื้นใส · มุมล่างซ้าย · พิมพ์เฉพาะเมื่อ SPPM อนุมัติแล้ว" },
];
export async function signedTorUrl(path?: string | null) {
  if (!path) return null;
  const { data } = await supabase.storage.from("tor-files").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
export interface TorDocFields { title?: string; no?: string; date?: string }
/** The number printed on the letter: Admin's own number (e.g. SPPM-CD-6508-2845) wins over the system number. */
/** MAF / warranty letters start with this number until the Approver fills in the real SPPM number. */
export const SPPM_NO_PLACEHOLDER = "SPPM-CD-XXXX-XXXX";
export const docNoOf = (q: { doc_no: string | null; doc_fields?: TorDocFields | null }) => q.doc_fields?.no?.trim() || q.doc_no;
export const EDIT_DOC_CODES = ["MAF", "WARRANTY"];
export const isEditDoc = (type?: { code: string } | null) => !!type && EDIT_DOC_CODES.includes(type.code);

export type TorSppm = "pending" | "approved" | "rejected";
export const SPPM_LABEL: Record<TorSppm, [string, string, "amber" | "green" | "red"]> = {
  pending: ["SPPM ยังไม่อนุมัติ", "SPPM not approved yet", "amber"],
  approved: ["SPPM อนุมัติแล้ว", "SPPM approved", "green"],
  rejected: ["SPPM ไม่อนุมัติ", "SPPM rejected", "red"],
};

export const ACTION_LABEL: Record<string, [string, string]> = {
  created: ["สร้างฉบับร่าง", "Draft created"],
  submitted: ["ส่งลงทะเบียน", "Submitted"],
  taken: ["Admin รับเรื่อง", "Taken by Admin"],
  released: ["คืนเข้าคิว", "Returned to queue"],
  forwarded: ["ส่งต่อผู้อนุมัติ", "Forwarded to approver"],
  sent_back: ["ผู้อนุมัติส่งกลับให้ตรวจเพิ่ม", "Sent back for review"],
  approved: ["อนุมัติ", "Approved"],
  rejected: ["ไม่อนุมัติ", "Rejected"],
  edited: ["แก้ไขข้อมูล", "Edited"],
  dup_checked: ["ตรวจพบรายการที่อาจซ้ำ", "Possible duplicate found"],
  dup_resolved: ["ตรวจความซ้ำแล้ว", "Duplicate reviewed"],
  doc_issued: ["ออกเอกสาร", "Document issued"],
  doc_reverted: ["ย้อนกลับเอกสารเป็นรอออก", "Document taken back"],
  doc_cancelled: ["ยกเลิกเอกสาร", "Document cancelled"],
  doc_reopened: ["เปิดคำขอเอกสารใหม่", "Document reopened"],
  doc_fields: ["แก้เลขที่/วันที่เอกสาร", "Document no./date changed"],
  reopened: ["ย้อนกลับผลการพิจารณาเพื่อแก้ไข", "Decision undone for correction"],
  sppm_pending: ["ส่ง SPPM อนุมัติ / รอผล", "Waiting for SPPM"],
  sppm_approved: ["SPPM อนุมัติ", "SPPM approved"],
  sppm_rejected: ["SPPM ไม่อนุมัติ", "SPPM rejected"],
  imported: ["นำเข้าจากระบบเดิม", "Imported"],
};
export const DUP_KIND_LABEL: Record<TorDuplicate["kind"], [string, string]> = {
  project_no: ["เลขโครงการตรงกัน", "Same project no."],
  egp_no: ["เลข e-GP ตรงกัน", "Same e-GP no."],
  name: ["ชื่อโครงการคล้ายกัน", "Similar project name"],
};
export const FIELD_LABEL: Record<string, [string, string]> = {
  project_name: ["ชื่อโครงการ", "Project name"],
  project_no: ["เลขโครงการ", "Project no."],
  egp_no: ["เลข e-GP", "e-GP no."],
  tor_no: ["เลข TOR", "TOR no."],
  agency: ["หน่วยงาน", "Agency"],
  province: ["จังหวัด", "Province"],
  district: ["อำเภอ / เขต", "District"],
  subdistrict: ["ตำบล / แขวง", "Sub-district"],
  project_size_kwp: ["ขนาดโครงการ (kWp)", "Project size (kWp)"],
  details: ["รายละเอียดเพิ่มเติม", "Details"],
  doc_note: ["หมายเหตุเอกสาร", "Document note"],
  review_note: ["บันทึกการตรวจ", "Review note"],
  applicant_phone: ["เบอร์โทร", "Phone"],
  applicant_position: ["ตำแหน่ง", "Position"],
  sales_name: ["เซลล์ที่ดูแล", "Sales in charge"],
};

// ---------------------------------------------------------------------------
// Dates: always Asia/Bangkok
// ---------------------------------------------------------------------------
const TZ = "Asia/Bangkok";
export function fmtBkk(iso: string | null | undefined, l: Lang = "th", withTime = true) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString(l === "en" ? "en-GB" : "th-TH", {
    timeZone: TZ, day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}
/** yyyy-mm-dd of a moment in Bangkok (for date filters). */
export const bkkDate = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
/** Bangkok midnight of a yyyy-mm-dd as an ISO instant. */
export const bkkStartIso = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`).toISOString();
export const bkkEndIso = (ymd: string) => new Date(`${ymd}T23:59:59.999+07:00`).toISOString();

export const fmtKwp = (n: number | null | undefined) =>
  n == null ? "-" : `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 })} kWp`;

// ---------------------------------------------------------------------------
// Product Master → item; panel wattage from the name / SKU / specs ("620W", "LR7-72HVH-615M")
// ---------------------------------------------------------------------------
export interface PickVariant {
  id: string;
  product_id?: string;
  sku: string;
  name: string;
  specs: { label: string; value: string }[] | null;
  product: { name: string; specs: { label: string; value: string }[] | null; brand: { name: string } | null; category: { name: string } | null } | null;
}

export function isPanel(v: PickVariant) {
  const s = `${v.product?.category?.name ?? ""} ${v.product?.name ?? ""}`.toLowerCase();
  return /แผง|panel|module|โมดูล|pv/.test(s);
}

export function guessWatt(v: PickVariant): number {
  if (!isPanel(v)) return 0;
  const specs = [...(v.specs ?? []), ...(v.product?.specs ?? [])];
  for (const sp of specs) {
    if (/(power|กำลัง|pmax|watt)/i.test(sp.label)) {
      const m = String(sp.value).match(/(\d{3,4}(?:\.\d+)?)/);
      if (m) return Number(m[1]);
    }
  }
  const text = `${v.name} ${v.sku} ${v.product?.name ?? ""}`;
  const m = text.match(/(\d{3,4})\s*(?:W|Wp)\b/i) ?? text.match(/-(\d{3})(?:[A-Z]|$|-)/);
  return m ? Number(m[1]) : 0;
}

export async function loadPickVariants(): Promise<PickVariant[]> {
  const { data } = await supabase
    .from("product_variants")
    .select("id, product_id, sku, name, specs, product:products(name, specs, brand:brands(name), category:product_categories(name))")
    .eq("is_active", true)
    .order("sku")
    .limit(5000);
  return ((data ?? []) as unknown as PickVariant[]).filter((v) => v.product);
}

export const variantLabel = (v: PickVariant) => [v.product?.name, v.name].filter(Boolean).join(" · ");

// ---------------------------------------------------------------------------
// Files (private bucket tor-files/<registration_id>/…)
// ---------------------------------------------------------------------------
export const MAX_FILE_MB = 20;
// Storage keys must be plain ASCII (Thai letters give "Invalid key"); the real file name is kept in tor_files.file_name
const safe = (n: string) => {
  const dot = n.lastIndexOf(".");
  const ext = dot > 0 ? n.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toLowerCase() : "";
  const base = (dot > 0 ? n.slice(0, dot) : n).normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").replace(/^[_.-]+|[_.-]+$/g, "").slice(0, 60) || "file";
  return ext ? `${base}.${ext}` : base;
};

export async function uploadTorFile(regId: string, file: File, kind: TorFile["kind"] = "attachment") {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`ไฟล์ ${file.name} ใหญ่เกิน ${MAX_FILE_MB} MB`);
  const path = `${regId}/${crypto.randomUUID()}-${safe(file.name)}`;
  const up = await supabase.storage.from("tor-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  const { data, error } = await supabase
    .from("tor_files")
    .insert({ registration_id: regId, kind, path, file_name: file.name, size: file.size, mime: file.type || null })
    .select()
    .single();
  if (error) {
    await supabase.storage.from("tor-files").remove([path]);
    throw error;
  }
  return data as TorFile;
}

export async function openTorFile(path: string, downloadName?: string) {
  const { data, error } = await supabase.storage.from("tor-files").createSignedUrl(path, 600, downloadName ? { download: downloadName } : undefined);
  if (error || !data) { alert("เปิดไฟล์ไม่ได้: " + (error?.message ?? "")); return; }
  window.open(data.signedUrl, "_blank", "noopener");
}

export async function removeTorFile(f: TorFile) {
  const { error } = await supabase.from("tor_files").delete().eq("id", f.id);
  if (error) throw error;
  await supabase.storage.from("tor-files").remove([f.path]);
}

/** The customer may delete a draft, or a submitted request that no Admin has taken from the queue yet. */
export const canWithdraw = (r: Pick<TorRegistration, "status" | "stage">) => r.status === "draft" || (r.status === "in_progress" && r.stage === "queue");

/** Delete my request: remove its files from storage first, then the row (the server checks the rules again). */
export async function withdrawTor(id: string) {
  const { data } = await supabase.from("tor_files").select("path").eq("registration_id", id);
  const paths = ((data ?? []) as { path: string }[]).map((f) => f.path);
  if (paths.length) await supabase.storage.from("tor-files").remove(paths);
  const { error } = await supabase.rpc("tor_withdraw", { p_id: id });
  if (error) throw error;
}

export const fmtSize = (n: number | null) => (n == null ? "" : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Postgres errors from the tor_* functions are already in Thai: show them as they are. */
export const errText = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: string }).message) : String(e));

/** id → display name for history / reviewer columns (tor_people: Admin & Approver only). */
export async function loadNames(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean) as string[])];
  const m = new Map<string, string>();
  if (!uniq.length) return m;
  const { data } = await supabase.rpc("tor_people", { p_ids: uniq });
  for (const p of (data ?? []) as { id: string; name: string }[]) m.set(p.id, p.name);
  return m;
}

// ---------------------------------------------------------------------------
// Text similarity (same as SQL tor_norm + tor_similarity: Dice of character bigrams, Thai-safe)
// ---------------------------------------------------------------------------
export const torNorm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9\u0E01-\u0E59]/g, "");
function bigrams(x: string) {
  const g = new Set<string>();
  for (let i = 0; i < x.length - 1; i++) g.add(x.slice(i, i + 2));
  return g;
}
export function torSimilarity(a: string | null | undefined, b: string | null | undefined) {
  const x = torNorm(a), y = torNorm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bx = bigrams(x), by = bigrams(y);
  let common = 0;
  for (const g of bx) if (by.has(g)) common++;
  return Math.round((2 * common / (bx.size + by.size)) * 10000) / 10000;
}

/** "ลงทะเบียนโครงการ" — internal project register (Sales / TOR staff). */
export interface TorProject {
  id: string;
  project_name: string;
  province: string | null;
  district: string | null;
  details: string | null;
  note: string | null;
  coord_company: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  sales_member_id: string | null;
  company_id: string | null;
  doc_type_ids: string[];
  other_docs: string[];
  created_by: string | null;
  created_name: string | null;
  created_at: string;
  updated_at: string;
}

/** A customer's own registered project (tor_my_projects RPC — safe columns only). */
export interface TorMyProject {
  id: string; project_name: string; province: string | null; district: string | null; details: string | null;
  sales_member_id: string | null; doc_type_ids: string[]; other_docs: string[]; created_at: string;
}

// ---------------------------------------------------------------------------
// Document library (tor_library, files in tor-files/library/…): staff upload once, customers pick from the list
// ---------------------------------------------------------------------------
export interface TorLibItem {
  id: string;
  doc_type_id: string;
  title: string;
  brand_id: string | null;
  product_id: string | null;
  path: string;
  file_name: string;
  size: number | null;
  mime: string | null;
  is_active: boolean;
  sort: number;
  created_at: string;
  brand?: { name: string } | null;
  product?: { name: string } | null;
}

export async function loadLibrary(all = false): Promise<TorLibItem[]> {
  let q = supabase.from("tor_library").select("*, brand:brands(name), product:products(name)").order("sort").order("title");
  if (!all) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) return [];   // table not created yet (SQL 96 not run): behave as an empty library
  return (data ?? []) as TorLibItem[];
}

export async function uploadLibraryFile(file: File, row: { doc_type_id: string; title: string; brand_id?: string | null; product_id?: string | null }) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`ไฟล์ ${file.name} ใหญ่เกิน ${MAX_FILE_MB} MB`);
  const path = `library/${crypto.randomUUID()}-${safe(file.name)}`;
  const up = await supabase.storage.from("tor-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  const { data, error } = await supabase.from("tor_library")
    .insert({ ...row, title: row.title.trim(), path, file_name: file.name, size: file.size, mime: file.type || null })
    .select("*, brand:brands(name), product:products(name)").single();
  if (error) {
    await supabase.storage.from("tor-files").remove([path]);
    throw error.code === "23505" ? new Error(`มีเอกสารชื่อ "${row.title}" ในประเภทนี้อยู่แล้ว`) : error;
  }
  return data as TorLibItem;
}

/** Delete from the library. A file already sent to customers stays (the item is only hidden), so their downloads keep working. */
export async function removeLibraryItem(it: TorLibItem): Promise<"deleted" | "hidden"> {
  const { count } = await supabase.from("tor_doc_requests").select("id", { count: "exact", head: true }).eq("file_path", it.path);
  const { count: onProjects } = await supabase.from("tor_project_files").select("id", { count: "exact", head: true }).eq("path", it.path);
  if ((count ?? 0) > 0 || (onProjects ?? 0) > 0) {
    const { error } = await supabase.from("tor_library").update({ is_active: false }).eq("id", it.id);
    if (error) throw error;
    return "hidden";
  }
  const { error } = await supabase.from("tor_library").delete().eq("id", it.id);
  if (error) throw error;
  await supabase.storage.from("tor-files").remove([it.path]);
  return "deleted";
}

// ---------------------------------------------------------------------------
// Files the reviewer (TOR Admin) attaches to a project's document items (tor_project_files):
// a library file (library/…) or an upload (project/<id>/…). The customer downloads them from the project register.
// ---------------------------------------------------------------------------
export interface TorProjectFile { id: string; project_id: string; doc_type_id: string | null; label: string | null; library_id: string | null; path: string; file_name: string; size: number | null; created_at: string }
export type TorProjectItem = { doc_type_id: string | null; label: string | null };

export async function loadProjectFiles(): Promise<TorProjectFile[]> {
  const { data, error } = await supabase.from("tor_project_files").select("*").order("created_at");
  if (error) return [];   // SQL 97 not run yet
  return (data ?? []) as TorProjectFile[];
}

export async function attachProjectFile(projectId: string, item: TorProjectItem, src: { file: File } | { lib: TorLibItem }) {
  if ("lib" in src) {
    const ext = (src.lib.path.match(/\.[a-z0-9]{1,5}$/i) ?? [""])[0];
    const { error } = await supabase.from("tor_project_files").insert({ project_id: projectId, ...item, library_id: src.lib.id, path: src.lib.path, file_name: `${src.lib.title}${ext}`, size: src.lib.size, mime: src.lib.mime });
    if (error) throw error.code === "23505" ? new Error("แนบไฟล์นี้ในโครงการนี้แล้ว") : error;
    return;
  }
  const file = src.file;
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`ไฟล์ ${file.name} ใหญ่เกิน ${MAX_FILE_MB} MB`);
  const path = `project/${projectId}/${crypto.randomUUID()}-${safe(file.name)}`;
  const up = await supabase.storage.from("tor-files").upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  const { error } = await supabase.from("tor_project_files").insert({ project_id: projectId, ...item, path, file_name: file.name, size: file.size, mime: file.type || null });
  if (error) { await supabase.storage.from("tor-files").remove([path]); throw error; }
}

/** Take a file off a project item. Library files stay in the library; only uploads are deleted from storage. */
export async function removeProjectFile(f: TorProjectFile) {
  const { error } = await supabase.from("tor_project_files").delete().eq("id", f.id);
  if (error) throw error;
  if (f.path.startsWith("project/")) await supabase.storage.from("tor-files").remove([f.path]);
}

/**
 * Library documents that fit the products of a request: same product first, then same brand, then general ones
 * (no brand, no product). Items for other brands / products are left out.
 */
export function libraryMatches(lib: TorLibItem[], items: { product_id?: string | null; brand?: string | null }[]): { item: TorLibItem; why: "product" | "brand" | "general" }[] {
  const products = new Set(items.map((i) => i.product_id).filter(Boolean) as string[]);
  const brands = new Set(items.map((i) => (i.brand ?? "").trim().toLowerCase()).filter(Boolean));
  const rank = { product: 0, brand: 1, general: 2 } as const;
  const out: { item: TorLibItem; why: "product" | "brand" | "general" }[] = [];
  for (const it of lib) {
    if (it.product_id) { if (products.has(it.product_id)) out.push({ item: it, why: "product" }); continue; }
    if (it.brand_id) { if (brands.has((it.brand?.name ?? "").trim().toLowerCase())) out.push({ item: it, why: "brand" }); continue; }
    out.push({ item: it, why: "general" });
  }
  return out.sort((a, b) => rank[a.why] - rank[b.why] || a.item.sort - b.item.sort || a.item.title.localeCompare(b.item.title, "th"));
}
