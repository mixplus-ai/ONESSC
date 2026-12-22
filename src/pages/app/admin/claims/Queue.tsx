import { useEffect, useMemo, useRef, useState } from "react";
import { ClaimPieces } from "../../claims/ClaimPieces";
import { Stepper } from "../../../../components/Stepper";
import { Alert, Badge, Button, Card, Empty, Field, Input, Select, Spinner, Textarea, cx } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import {
  CLAIM_STATUS, FILE_KIND, SHIP_STATUS, fmtThaiTime, openClaimFile, productTypeLabel, splitSns, uploadClaimFile,
  type Claim, type ClaimEvent, type ClaimFile, type ClaimStatus,
} from "../../../../lib/claims";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { staffName, useBoard, type StaffOpt } from "./shared";
import { CaseBox } from "./CaseInfo";
import { ShippingBox } from "./Shipping";
import { SnChangeHistory, SnChangeQueue, useSnChanges } from "./SnChanges";
import { ClaimSnStock } from "../stockdocs/ClaimSnStock";
import type { SnChange } from "../../../../lib/claims";

const actorName = (staff: StaffOpt[], id: string | null) => {
  if (!id) return "ระบบ";
  const s = staff.find((x) => x.id === id);
  return s ? s.full_name || s.email : "ลูกค้า";
};

type QTab = "new" | "progress" | "done" | "returned" | "ship" | "mine" | "closed" | "all";
const QTABS: { key: QTab; label: string; hint: string; match: (c: Claim, me: string) => boolean }[] = [
  { key: "new", label: "เคลมใหม่", hint: "รอรับเรื่อง", match: (c) => c.status === "submitted" },
  { key: "progress", label: "กำลังดำเนินการ", hint: "ส่งซ่อม / เปลี่ยน", match: (c) => c.status === "in_progress" },
  { key: "done", label: "รอลูกค้าส่งคืน", hint: "ส่งใบเคลมแล้ว", match: (c) => c.status === "done" },
  { key: "returned", label: "รอตรวจรับของคืน", hint: "ตรวจ SN แล้วปิดงาน", match: (c) => c.status === "returned" },
  { key: "ship", label: "สลิปค่าส่งรอตรวจ", hint: "ตรวจยอดโอน", match: (c) => c.ship_status === "slip" },
  { key: "mine", label: "งานของฉัน", hint: "ที่ฉันรับผิดชอบ", match: (c, me) => c.assigned_to === me && !["closed", "rejected"].includes(c.status) },
  { key: "closed", label: "ปิดแล้ว", hint: "ปิดงาน / ไม่อนุมัติ", match: (c) => ["closed", "rejected"].includes(c.status) },
  { key: "all", label: "ทั้งหมด", hint: "ทุกสถานะ", match: () => true },
];
const NEXT: Record<ClaimStatus, { to: ClaimStatus; label: string; variant?: "primary" | "secondary" | "danger" | "sun" }[]> = {
  submitted: [{ to: "in_progress", label: "เริ่มดำเนินการ", variant: "sun" }, { to: "rejected", label: "ไม่อนุมัติ", variant: "danger" }],
  in_progress: [{ to: "done", label: "ดำเนินการเสร็จ (ส่งใบเคลม)", variant: "sun" }, { to: "submitted", label: "ย้อนกลับ: เคลมใหม่", variant: "secondary" }, { to: "rejected", label: "ไม่อนุมัติ", variant: "danger" }],
  done: [{ to: "returned", label: "บันทึกว่าลูกค้าส่งคืนแล้ว", variant: "secondary" }, { to: "in_progress", label: "ย้อนกลับ: กำลังดำเนินการ", variant: "secondary" }],
  returned: [{ to: "closed", label: "ยืนยันรับของคืนครบ · ปิดงาน", variant: "sun" }, { to: "done", label: "ย้อนกลับ: รอส่งคืน", variant: "secondary" }],
  closed: [{ to: "returned", label: "เปิดงานอีกครั้ง", variant: "secondary" }],
  rejected: [{ to: "submitted", label: "เปิดเคลมอีกครั้ง", variant: "secondary" }],
};

const FLOW = ["แจ้งเคลม", "ดำเนินการ", "รอลูกค้าส่งคืน", "ตรวจรับคืน", "ปิดงาน"];
const flowAt = (s: ClaimStatus) => ({ submitted: 0, rejected: 1, in_progress: 1, done: 2, returned: 3, closed: 4 })[s];

/** Days a claim has been open (since it was reported); null once closed or rejected. */
export const openDays = (c: Claim) =>
  ["closed", "rejected"].includes(c.status) ? null : Math.floor((Date.now() - new Date(c.created_at).getTime()) / 86_400_000);

function AgeBadge({ c }: { c: Claim }) {
  const d = openDays(c);
  if (d == null) return null;
  const cls = d > 30 ? "bg-red-100 text-red-700" : d > 7 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600";
  return <span className={cx("rounded-full px-2 py-0.5 text-xs font-semibold", cls)} title="จำนวนวันตั้งแต่แจ้งเคลม">{d === 0 ? "วันนี้" : `ค้าง ${d} วัน`}</span>;
}

function Details({ c }: { c: Claim }) {
  const d = c.details ?? {};
  return (
    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      <div><dt className="inline text-slate-500">ผู้ติดต่อ: </dt><dd className="inline">{c.contact_name} · {c.contact_phone}{c.contact_email ? ` · ${c.contact_email}` : ""}</dd></div>
      <div><dt className="inline text-slate-500">บริษัท: </dt><dd className="inline">{c.company_name ?? "-"}{c.company_id ? "" : " (ยังไม่ผูกบริษัท)"}</dd></div>
      {c.installer_name && <div><dt className="inline text-slate-500">ผู้ติดตั้ง (EPC): </dt><dd className="inline">{c.installer_name}</dd></div>}
      {c.main_company_name && <div><dt className="inline text-slate-500">บริษัทหลักที่ซื้อ: </dt><dd className="inline">{c.main_company_name}</dd></div>}
      {c.subcon_name && <div><dt className="inline text-slate-500">ผู้รับเหมาช่วง: </dt><dd className="inline">{c.subcon_name}</dd></div>}
      {c.site_name && <div><dt className="inline text-slate-500">ชื่อโครงการ: </dt><dd className="inline">{c.site_name}</dd></div>}
      {d.manager_sn && <div><dt className="inline text-slate-500">S/N Manager: </dt><dd className="inline font-mono">{d.manager_sn}</dd></div>}
      {d.case_no && <div><dt className="inline text-slate-500">Case (Engineer): </dt><dd className="inline">{d.case_no}</dd></div>}
      {d.issue && <div className="sm:col-span-2"><dt className="inline text-slate-500">Issue: </dt><dd className="inline font-medium">{d.issue}</dd></div>}
      {d.description && <div className="sm:col-span-2"><dt className="inline text-slate-500">Description: </dt><dd className="inline whitespace-pre-line">{d.description}</dd></div>}
      {d.ref_inv_sn && <div><dt className="inline text-slate-500">อ้างอิง S/N Inverter: </dt><dd className="inline font-mono">{d.ref_inv_sn}</dd></div>}
      {d.items && d.items.length > 0 && (
        <div className="sm:col-span-2"><dt className="text-slate-500">Optimizer</dt>
          <dd><ul className="list-disc pl-5">{d.items.map((i, k) => <li key={k}>{i.model} × {i.qty} · เสีย <span className="font-mono">{i.bad_sn || "-"}</span>{i.ref_inv_sn ? <> · Ref Inv <span className="font-mono">{i.ref_inv_sn}</span></> : null}</li>)}</ul></dd></div>
      )}
      {(d.po_no || c.site_id) && <div><dt className="inline text-slate-500">PO / PI: </dt><dd className="inline">{d.po_no || "-"}</dd>{c.site_id && <> · <dt className="inline text-slate-500">Site ID: </dt><dd className="inline font-mono">{c.site_id}</dd></>}</div>}
      {d.units && d.units.length > 0 && (
        <div className="sm:col-span-2">
          <dt className="text-slate-500">สินค้าที่เคลมรายชิ้น</dt>
          <dd className="mt-1"><ClaimPieces d={d} /></dd>
        </div>
      )}
      {c.symptom && <div className="sm:col-span-2"><dt className="inline text-slate-500">อาการ: </dt><dd className="inline whitespace-pre-line">{c.symptom}</dd></div>}
      <div className="sm:col-span-2"><dt className="inline text-slate-500">การรับสินค้า: </dt><dd className="inline">{c.delivery_type === "pickup" ? "รับเองที่คลัง" : `จัดส่ง · ${c.delivery_address ?? ""}`}</dd></div>
    </dl>
  );
}

function QueueCard({ c, onOpenBoard, snChanges, defaultOpen = false }: { c: Claim; onOpenBoard: (id: string) => void; snChanges: SnChange[]; defaultOpen?: boolean }) {
  const { session, isAdmin, can } = useAuth();
  const { staff, canEdit, reload, brands } = useBoard();
  const me = session?.user.id ?? "";
  const mine = c.assigned_to === me;
  const canHandle = canEdit || mine;
  // ปิดงาน / เปิดงานที่ปิดแล้ว: only Admin or the staff responsible (DB enforces the same rule)
  const canClose = isAdmin || mine;
  const touchesClose = (to: ClaimStatus) => to === "closed" || c.status === "closed";
  const [open, setOpen] = useState(defaultOpen);
  const [files, setFiles] = useState<ClaimFile[] | null>(null);
  const [events, setEvents] = useState<ClaimEvent[]>([]);
  const [note, setNote] = useState(c.customer_note ?? "");
  const [sns, setSns] = useState(c.reported_sns.join("\n"));
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const docRef = useRef<HTMLInputElement>(null);
  const st = CLAIM_STATUS[c.status];

  const loadFiles = () => {
    supabase.from("claim_files").select("*").eq("claim_id", c.id).order("created_at").then(({ data }) => setFiles((data ?? []) as ClaimFile[]));
    supabase.from("claim_events").select("*").eq("claim_id", c.id).order("created_at").then(({ data }) => setEvents((data ?? []) as ClaimEvent[]));
  };
  useEffect(() => { if (open && files === null) loadFiles(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(label: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(label);
    setErr("");
    const { error } = await fn();
    setBusy("");
    if (error) return setErr(errorMessage(error));
    await reload();
  }
  const take = () => run("take", () => supabase.rpc("take_claim", { p_claim: c.id }));
  const assign = (uid: string) => run("assign", () => supabase.rpc("assign_claim", { p_claim: c.id, p_user: uid || null }));
  const setStatus = (to: ClaimStatus) => {
    if (to === "closed" && c.ship_status && c.ship_status !== "paid"
        && !confirm(`ค่าจัดส่งเคลมนี้ยังไม่ได้รับเงิน (${SHIP_STATUS[c.ship_status].label}) ต้องการปิดงานต่อหรือไม่?`)) return;
    return doStatus(to);
  };
  const doStatus = (to: ClaimStatus) => run(to, () => supabase.rpc("set_claim_status", {
    p_claim: c.id, p_status: to, p_note: note.trim() || null,
    p_reported_sns: sns.trim() === c.reported_sns.join("\n") ? null : splitSns(sns),
  }));
  async function uploadDoc(f: File) {
    setBusy("doc");
    setErr("");
    try {
      await uploadClaimFile(c.id, "claim_doc", f);
      loadFiles();
      await reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
    setBusy("");
  }

  const product = [brands.find((b) => b.id === c.brand_id)?.name, productTypeLabel(c.product_type), c.model].filter(Boolean).join(" · ");
  const snText = `${c.reported_sns.slice(0, 2).join(", ") || "-"}${c.reported_sns.length > 2 ? ` +${c.reported_sns.length - 2}` : ""}`;
  const canTake = !c.assigned_to && (can("claims.handle") || canEdit);

  return (
    <Card className={cx("overflow-hidden !p-0", open && "ring-2 ring-navy-200")}>
      {/* one-line summary: click anywhere to open */}
      <div className="flex items-center gap-3 p-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="grid min-w-0 flex-1 gap-x-4 gap-y-1 text-left sm:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1fr)_14rem] sm:items-center">
          <span>
            <span className="block font-mono font-bold text-navy-900">{c.claim_no}</span>
            <span className="block text-xs text-slate-500">{fmtThaiTime(c.created_at)}</span>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-navy-900">{c.company_name || c.contact_name || "-"}</span>
            <span className="block truncate text-xs text-slate-500">{[c.contact_name, c.contact_phone].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm text-slate-800">{product || "-"}</span>
            <span className="block truncate text-xs text-slate-500">{c.qty} ชิ้น · SN <span className="font-mono">{snText}</span></span>
          </span>
          <span className="flex flex-wrap items-center gap-1 sm:justify-end">
            <AgeBadge c={c} />
            {c.ship_status && c.ship_status !== "paid" && <Badge tone={SHIP_STATUS[c.ship_status].tone}>{SHIP_STATUS[c.ship_status].label}</Badge>}
            <Badge tone={st.tone}>{st.label}</Badge>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {canTake
            ? <Button className="!px-3 !py-1.5" onClick={take} loading={busy === "take"}>รับเรื่อง</Button>
            : <span className={cx("hidden max-w-[9rem] truncate text-xs md:inline", c.assigned_to ? "text-slate-600" : "font-semibold text-amber-700")} title="ผู้รับผิดชอบ">{staffName(staff, c.assigned_to)}</span>}
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "ซ่อน" : "เปิดรายละเอียด"}
            className={cx("grid h-8 w-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100", open && "rotate-180")}>▾</button>
        </div>
      </div>

      {open && (
        <div className="grid gap-4 border-t border-slate-100 bg-slate-50/60 p-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {/* left: what the customer reported */}
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">แจ้งเมื่อ {fmtThaiTime(c.created_at)}{c.legacy_ref ? ` · อ้างอิง ${c.legacy_ref}` : ""}</p>
              <button type="button" onClick={() => onOpenBoard(c.id)} className="text-sm font-semibold text-navy-700 hover:underline">เปิดผัง 5 ขั้นตอน →</button>
            </div>
            <Details c={c} />
            <ClaimSnStock c={c} />
            <SnChangeHistory rows={snChanges} />
            {canHandle && <CaseBox c={c} reload={reload} />}
            {(c.delivery_type === "shipping" || c.ship_status) && <ShippingBox c={c} canHandle={canHandle} reload={reload} />}
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">ไฟล์แนบ</p>
              {files === null ? <Spinner className="h-4 w-4" /> : files.length === 0 ? <p className="text-sm text-slate-500">ไม่มีไฟล์แนบ</p> : (
                <ul className="flex flex-wrap gap-2">
                  {files.map((f) => (
                    <li key={f.id}><button type="button" onClick={() => openClaimFile(f.path)} className="rounded-full bg-white px-3 py-1 text-xs ring-1 ring-slate-200 hover:bg-slate-100">{FILE_KIND[f.kind]} · {f.file_name ?? "ไฟล์"}</button></li>
                  ))}
                </ul>
              )}
            </div>
            {events.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">ประวัติ</p>
                <ul className="space-y-0.5 text-xs text-slate-500">
                  {events.map((e) => <li key={e.id}>{fmtThaiTime(e.created_at)} · {CLAIM_STATUS[e.status]?.label ?? e.status} · {actorName(staff, e.actor_id)}{e.note ? ` — ${e.note}` : ""}</li>)}
                </ul>
              </div>
            )}
          </div>

          {/* right: everything staff do on this claim */}
          <div className="h-fit space-y-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 lg:sticky lg:top-4">
            <p className="font-semibold text-navy-900">อัปเดตงาน</p>
            <div className="-mt-3"><Stepper steps={FLOW} current={flowAt(c.status)} stopped={c.status === "rejected" ? "ไม่อนุมัติ / ยกเลิก" : undefined} /></div>
            <div className="text-sm">
              <span className="text-slate-500">ผู้รับผิดชอบ: </span>
              <span className={cx(c.assigned_to ? "font-medium text-navy-900" : "font-semibold text-amber-700")}>{staffName(staff, c.assigned_to)}</span>
            </div>
            {canEdit && (
              <Select className="!py-1.5" value={c.assigned_to ?? ""} onChange={(e) => assign(e.target.value)} aria-label="มอบหมายผู้รับผิดชอบ">
                <option value="">— มอบหมายให้ —</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}
              </Select>
            )}
            {canHandle ? (
              <>
                <div className="flex flex-col gap-2">
                  {NEXT[c.status].filter((n) => canClose || !touchesClose(n.to)).map((n) => (
                    <Button key={n.to} variant={n.variant} className="w-full" onClick={() => setStatus(n.to)} loading={busy === n.to} disabled={Boolean(busy)}>{n.label}</Button>
                  ))}
                </div>
                {!canClose && NEXT[c.status].some((n) => touchesClose(n.to)) && (
                  <p className="text-xs text-slate-500">ปิดงานได้เฉพาะ Admin หรือผู้รับผิดชอบ ({actorName(staff, c.assigned_to)})</p>
                )}
                {c.status === "closed" && c.closed_by && <p className="text-xs text-slate-500">ปิดงานโดย {actorName(staff, c.closed_by)}</p>}
                <Field label="ข้อความถึงลูกค้า" hint="แสดงในหน้าเคลมของลูกค้าและในอีเมล"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
                {note.trim() !== (c.customer_note ?? "") && <Button variant="secondary" className="w-full" onClick={() => setStatus(c.status)} loading={busy === c.status}>บันทึกข้อความ</Button>}
                <details className="rounded-lg bg-slate-50 p-2 text-sm">
                  <summary className="cursor-pointer font-medium text-slate-700">ใบเคลม และ SN ที่ต้องส่งคืน</summary>
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" className="!py-1.5" onClick={() => docRef.current?.click()} loading={busy === "doc"}>{c.claim_doc_path ? "อัปโหลดใบเคลมใหม่" : "อัปโหลดใบเคลมสินค้า"}</Button>
                      {c.claim_doc_path && <button type="button" className="text-sm text-navy-700 underline" onClick={() => openClaimFile(c.claim_doc_path!)}>ดูใบเคลม</button>}
                      <input ref={docRef} type="file" hidden accept="application/pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadDoc(f); }} />
                    </div>
                    <Field label="SN ที่ต้องส่งคืน" hint="ใช้ตรวจตอนลูกค้าส่งของกลับ · แก้ได้ถ้าลูกค้าแนบเป็นไฟล์ Excel"><Textarea rows={3} className="font-mono" value={sns} onChange={(e) => setSns(e.target.value)} /></Field>
                  </div>
                </details>
              </>
            ) : (
              <Alert tone="amber">{can("claims.handle") ? "กด “รับเรื่อง” ก่อนจึงจะเปลี่ยนสถานะหรืออัปโหลดใบเคลมได้" : "ดูได้อย่างเดียว · ขอสิทธิ์ “รับเรื่อง เปลี่ยนสถานะ” จาก Admin เพื่อดูแลเคลม"}</Alert>
            )}
            {err && <Alert>{err}</Alert>}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function Queue({ onOpenBoard }: { onOpenBoard: (id: string) => void }) {
  const { claims } = useBoard();
  const { session } = useAuth();
  const me = session?.user.id ?? "";
  const [tab, setTab] = useState<QTab>("new");
  const [q, setQ] = useState("");
  const [age, setAge] = useState<"" | "7" | "30">("");
  const [oldFirst, setOldFirst] = useState(false);
  const sn = useSnChanges();
  const customer = useMemo(() => claims.filter((c) => c.source === "customer").sort((a, b) => b.created_at.localeCompare(a.created_at)), [claims]);
  const t = QTABS.find((x) => x.key === tab)!;
  const needle = q.trim().toLowerCase();
  const rows = customer.filter((c) => t.match(c, me))
    .filter((c) => !age || (openDays(c) ?? -1) > Number(age))
    .filter((c) => !needle || [c.claim_no, c.company_name, c.main_company_name, c.subcon_name, c.contact_name, c.contact_phone, c.model, c.site_name, ...c.reported_sns].some((v) => v?.toLowerCase().includes(needle)));
  if (oldFirst) rows.reverse();
  const late = customer.filter((c) => (openDays(c) ?? -1) > 7).length;
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8" role="tablist">
        {QTABS.map((x) => {
          const n = customer.filter((c) => x.match(c, me)).length;
          const active = tab === x.key;
          const urgent = n > 0 && ["new", "returned", "ship"].includes(x.key);
          return (
            <button key={x.key} role="tab" aria-selected={active} onClick={() => setTab(x.key)}
              className={cx("rounded-xl p-2.5 text-left ring-1 transition", active ? "bg-navy-800 text-white ring-navy-800" : "bg-white ring-slate-200 hover:ring-navy-300")}>
              <span className={cx("block text-xl font-bold", !active && (urgent ? "text-amber-600" : "text-navy-900"))}>{n.toLocaleString()}</span>
              <span className="block text-sm font-medium leading-tight">{x.label}</span>
              <span className={cx("block text-[11px]", active ? "text-white/70" : "text-slate-500")}>{x.hint}</span>
            </button>
          );
        })}
      </div>
      <SnChangeQueue rows={sn.rows} reload={sn.reload} onOpen={onOpenBoard} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1" placeholder="ค้นหา เลขเคลม บริษัท ชื่อ เบอร์ รุ่น SN" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="!w-auto" value={age} onChange={(e) => setAge(e.target.value as "" | "7" | "30")} aria-label="อายุงาน">
          <option value="">ทุกอายุงาน</option>
          <option value="7">ค้างเกิน 7 วัน{late ? ` (${late})` : ""}</option>
          <option value="30">ค้างเกิน 30 วัน</option>
        </Select>
        <Select className="!w-auto" value={oldFirst ? "old" : "new"} onChange={(e) => setOldFirst(e.target.value === "old")} aria-label="เรียงลำดับ">
          <option value="new">ล่าสุดก่อน</option>
          <option value="old">ค้างนานสุดก่อน</option>
        </Select>
      </div>
      <p className="mb-2 text-xs text-slate-500">{rows.length.toLocaleString()} รายการ · กดที่แถวเพื่อดูรายละเอียดและอัปเดตงาน</p>
      {rows.length === 0 ? <Empty>ไม่มีรายการในหมวดนี้</Empty> : <div className="space-y-2">{rows.slice(0, 200).map((c) => <QueueCard key={c.id} c={c} onOpenBoard={onOpenBoard} defaultOpen={rows.length === 1} snChanges={sn.rows.filter((r) => r.claim_id === c.id)} />)}</div>}
      {rows.length > 200 && <p className="mt-2 text-center text-xs text-slate-500">แสดง 200 รายการแรก ค้นหาเพื่อกรองเพิ่ม</p>}
    </div>
  );
}
