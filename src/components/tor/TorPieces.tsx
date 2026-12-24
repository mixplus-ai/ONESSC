import type { ReactNode } from "react";
import { Badge, Select, cx } from "../ui";
import { DISTRICTS } from "../../lib/districts";
import { TrashIcon } from "../icons";
import { downloadTorFileForProject } from "../../lib/torStamp";
import {
  ACTION_LABEL, FIELD_LABEL, docNoOf, isEditDoc, STAGE_LABEL, STAGE_TONE, STATUS_LABEL, STATUS_TONE, fmtBkk, fmtKwp, fmtSize, openTorFile, setLang, useT, type TorRegistration,
  type TorDocRequest, type TorDocType, type TorEvent, type TorFile, type TorItem, type TorStage, type TorStatus,
} from "../../lib/tor";

export function LangToggle() {
  const { lang } = useT();
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label="ภาษา / Language">
      {(["th", "en"] as const).map((l) => (
        <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l}
          className={cx("rounded-md px-2.5 py-1", lang === l ? "bg-white text-navy-900 shadow-sm" : "text-slate-500 hover:text-navy-800")}>
          {l === "th" ? "ไทย" : "EN"}
        </button>
      ))}
    </div>
  );
}

export function StatusBadge({ status }: { status: TorStatus }) {
  const { lang } = useT();
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status][lang === "en" ? 1 : 0]}</Badge>;
}
export function StageBadge({ stage }: { stage: TorStage }) {
  const { lang } = useT();
  return <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage][lang === "en" ? 1 : 0]}</Badge>;
}

export function InfoGrid({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-slate-500">{k}</dt>
          <dd className="break-words font-medium text-slate-900">{v === null || v === undefined || v === "" ? "-" : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ItemsTable({ items }: { items: TorItem[] }) {
  const { t } = useT();
  const total = items.reduce((s, i) => s + Number(i.kwp ?? (i.qty * i.watt_per_unit) / 1000), 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <thead className="text-left text-xs text-slate-500">
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-2">#</th><th className="py-2 pr-2">{t("สินค้า", "Product")}</th><th className="py-2 pr-2">SKU</th>
            <th className="py-2 pr-2 text-right">{t("จำนวน", "Qty")}</th><th className="py-2 pr-2 text-right">W/{t("หน่วย", "unit")}</th><th className="py-2 text-right">kWp</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            <tr key={i.id ?? n} className="border-b border-slate-100">
              <td className="py-2 pr-2 text-slate-400">{n + 1}</td>
              <td className="py-2 pr-2"><span className="font-medium">{i.product_name}</span>{i.brand && <span className="block text-xs text-slate-500">{i.brand}</span>}</td>
              <td className="py-2 pr-2 font-mono text-xs">{i.sku ?? "-"}</td>
              <td className="py-2 pr-2 text-right">{Number(i.qty).toLocaleString()}</td>
              <td className="py-2 pr-2 text-right">{Number(i.watt_per_unit) ? Number(i.watt_per_unit).toLocaleString() : "-"}</td>
              <td className="py-2 text-right">{Number(i.kwp ?? (i.qty * i.watt_per_unit) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={5} className="py-2 pr-2 text-right font-semibold">{t("กำลังติดตั้งรวม", "Total installed capacity")}</td><td className="py-2 text-right font-bold text-navy-900">{fmtKwp(total)}</td></tr></tfoot>
      </table>
    </div>
  );
}

// library picks are named after the library title, as the customer sees them
const libName = (r: TorDocRequest) => r.library_id && r.other_text ? `${r.other_text}${(r.file_path?.match(/\.[a-z0-9]{1,5}$/i) ?? [""])[0]}` : undefined;

export function DocList({ reqs, types, admin, onIssue, onRemove, onEditText, onFields, project, onLetter }: { reqs: TorDocRequest[]; types: TorDocType[]; admin?: boolean; onFields?: (r: TorDocRequest) => void; onIssue?: (r: TorDocRequest) => void; onRemove?: (r: TorDocRequest) => void; onEditText?: (r: TorDocRequest) => void;
  /** staff view: preview / download each file as the customer gets it (project name across the page) */
  project?: string; onLetter?: (r: TorDocRequest) => void }) {
  const { t, lang } = useT();
  const byId = new Map(types.map((d) => [d.id, d]));
  if (!reqs.length) return <p className="text-sm text-slate-500">-</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {reqs.map((r) => {
        const d = byId.get(r.doc_type_id);
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{d ? (lang === "en" && d.name_en ? d.name_en : d.name_th) : "?"}</span>
              {r.other_text && <span className="block text-xs text-slate-500">{r.other_text}{r.library_id && <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">{t("จากคลัง", "library")}</span>}</span>}
            </span>
            {r.status === "issued" ? <Badge tone="green">{t("ออกแล้ว", "Issued")}{docNoOf(r) ? ` · ${docNoOf(r)}` : ""}</Badge> : <Badge tone={r.status === "cancelled" ? "red" : "amber"}>{r.status === "cancelled" ? t("ยกเลิก", "Cancelled") : t("รอออกเอกสาร", "Requested")}</Badge>}
            {r.file_path && (project != null && !isEditDoc(d) ? <>
              <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" title={t("ดูแบบที่ลูกค้าได้รับ (มีชื่อโครงการพาด)", "See it as the customer gets it (project name stamped)")} onClick={() => downloadTorFileForProject(r.file_path!, project, libName(r), true)}>{t("ดูตัวอย่าง", "Preview")}</button>
              <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => downloadTorFileForProject(r.file_path!, project, libName(r))}>{t("ดาวน์โหลด", "Download")}</button>
            </> : <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => openTorFile(r.file_path!)}>{project != null ? t("ดูตัวอย่าง / ดาวน์โหลด", "Preview / download") : t("ดาวน์โหลด", "Download")}</button>)}
            {!r.file_path && onLetter && isEditDoc(d) && r.status === "issued" && <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" title={t("เปิดหนังสือแบบที่ลูกค้าได้รับ สั่งพิมพ์หรือบันทึกเป็น PDF ได้", "Open the letter as the customer gets it; print or save as PDF")} onClick={() => onLetter(r)}>{t("ดูตัวอย่าง / ดาวน์โหลด", "Preview / download")}</button>}
            {admin && onIssue && <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => onIssue(r)}>{r.status !== "requested" ? t("จัดการ", "Manage") : isEditDoc(d) ? t("แก้ไขและออกเอกสาร", "Edit & issue") : t("อัปโหลดเอกสาร", "Upload")}</button>}
            {!admin && onFields && isEditDoc(d) && r.status !== "cancelled" && <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => onFields(r)}>{t("แก้เลขที่ / วันที่", "No. / date")}</button>}
            {admin && onEditText && d?.is_other && <button type="button" className="text-xs font-semibold text-navy-700 hover:underline" onClick={() => onEditText(r)}>{t("แก้ไข", "Edit")}</button>}
            {admin && onRemove && <button type="button" className="rounded p-1 text-red-600 hover:bg-red-50" onClick={() => onRemove(r)} aria-label={t("ลบ", "Remove")} title={t("ลบเอกสารนี้ออกจากคำขอ", "Remove from request")}><TrashIcon className="h-3.5 w-3.5" /></button>}
          </li>
        );
      })}
    </ul>
  );
}

export function FileList({ files, onRemove }: { files: TorFile[]; onRemove?: (f: TorFile) => void }) {
  const { t } = useT();
  if (!files.length) return <p className="text-sm text-slate-500">{t("ยังไม่มีไฟล์", "No files")}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-2 py-2">
          <button type="button" className="min-w-0 flex-1 truncate text-left font-medium text-navy-700 hover:underline" onClick={() => openTorFile(f.path)}>{f.file_name}</button>
          {f.kind !== "attachment" && <Badge tone={f.kind === "issued" ? "green" : "slate"}>{f.kind === "issued" ? t("เอกสารที่ออก", "Issued") : t("ภายใน", "Internal")}</Badge>}
          <span className="text-xs text-slate-400">{fmtSize(f.size)}</span>
          {onRemove && <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => onRemove(f)}>{t("ลบ", "Remove")}</button>}
        </li>
      ))}
    </ul>
  );
}

export function Timeline({ events, names }: { events: TorEvent[]; names?: Map<string, string> }) {
  const { t, lang } = useT();
  if (!events.length) return <p className="text-sm text-slate-500">-</p>;
  const L = (k: string) => (ACTION_LABEL[k] ? ACTION_LABEL[k][lang === "en" ? 1 : 0] : k);
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5 text-sm">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span className={cx("absolute -left-[1.62rem] top-1 h-3 w-3 rounded-full ring-4 ring-white",
            e.action === "approved" ? "bg-emerald-500" : e.action === "rejected" ? "bg-red-500" : e.public_note ? "bg-navy-600" : "bg-slate-300")} />
          <p className="font-medium text-navy-900">{L(e.action)}{!e.public_note && <span className="ml-2 text-xs font-normal text-slate-400">({t("ภายใน", "internal")})</span>}</p>
          <p className="text-xs text-slate-500">{fmtBkk(e.created_at, lang)}{names && e.actor_id && names.get(e.actor_id) ? ` · ${names.get(e.actor_id)}` : ""}</p>
          {e.note && <p className="mt-1 whitespace-pre-line text-slate-700">{e.note}</p>}
          {e.changes && (
            <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
              {Object.entries(e.changes).map(([k, v]) => (
                <li key={k}><b>{FIELD_LABEL[k]?.[lang === "en" ? 1 : 0] ?? k}:</b> <span className="line-through">{String(v.old ?? "-")}</span> → {String(v.new ?? "-")}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-navy-900">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** District (อำเภอ / เขต) picker; the list follows the chosen province. An old typed value stays selectable. */
export function DistrictSelect({ province, value, onChange }: { province?: string | null; value?: string | null; onChange: (v: string) => void }) {
  const { t } = useT();
  const list = (province && DISTRICTS[province]) || [];
  const v = value ?? "";
  return (
    <Select value={v} disabled={!province} onChange={(e) => onChange(e.target.value)} aria-label={t("อำเภอ / เขต", "District")}>
      <option value="">{province ? t("— เลือกอำเภอ / เขต —", "— Choose district —") : t("เลือกจังหวัดก่อน", "Choose the province first")}</option>
      {v && !list.includes(v) && <option value={v}>{v}</option>}
      {list.map((d) => <option key={d} value={d}>{d}</option>)}
    </Select>
  );
}

/** Customer-facing progress of one request: 4 steps + what is happening now + the latest update. */
export function TorProgress({ r, last }: { r: Pick<TorRegistration, "status" | "stage">; last?: { action: string; created_at: string } | null }) {
  const { t, lang } = useT();
  const steps = [t("ส่งคำขอ", "Submitted"), t("เจ้าหน้าที่ตรวจสอบ", "Review"), t("รออนุมัติ", "Approval"), r.status === "rejected" ? t("ไม่อนุมัติ", "Rejected") : t("อนุมัติ", "Approved")];
  const at = r.status === "approved" || r.status === "rejected" ? 4 : r.stage === "pending_approval" ? 2 : r.stage === "admin_review" || r.stage === "queue" ? 1 : r.status === "draft" ? -1 : 1;
  const now = r.status === "draft" ? t("ฉบับร่าง ยังไม่ได้ส่ง", "Draft, not submitted yet")
    : r.status === "approved" ? t("อนุมัติแล้ว", "Approved")
    : r.status === "rejected" ? t("ไม่อนุมัติ", "Rejected")
    : r.stage === "queue" ? t("รอเจ้าหน้าที่รับเรื่อง", "Waiting for our team")
    : r.stage === "admin_review" ? t("เจ้าหน้าที่กำลังตรวจสอบ", "Our team is reviewing")
    : r.stage === "pending_approval" ? t("รอผู้อนุมัติพิจารณา", "Waiting for approval") : "-";
  const tone = r.status === "rejected" ? "bg-red-500" : r.status === "approved" ? "bg-emerald-500" : "bg-navy-700";
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1" aria-label={now}>
        {steps.map((s, i) => {
          const done = i < at;
          const cur = i === at;
          return (
            <div key={i} className="flex min-w-0 flex-1 flex-col gap-1">
              <div className={cx("h-1.5 rounded-full", done ? tone : cur ? "bg-sun-400" : "bg-slate-200")} />
              <span className={cx("truncate text-[11px]", done || cur ? "font-semibold text-navy-900" : "text-slate-400")}>{s}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-sm text-slate-700">
        <span className="font-semibold">{t("สถานะงาน", "Now")}:</span> {now}
        {last && <span className="text-slate-500"> · {t("อัปเดตล่าสุด", "Last update")}: {(ACTION_LABEL[last.action] ?? [last.action, last.action])[lang === "en" ? 1 : 0]} {fmtBkk(last.created_at, lang)}</span>}
      </p>
    </div>
  );
}
