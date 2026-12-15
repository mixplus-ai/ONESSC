import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Select, Spinner, Textarea } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { useRows } from "../../../../lib/content";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { PickFiles } from "../../../../components/TrainingFiles";
import {
  BILLING_TYPE,
  checkinUrl,
  checkoutUrl,
  getPosition,
  addMaterialFiles,
  removeMaterial,
  MATERIAL_VIS,
  MAX_MATERIAL_MB,
  type Material,
  mapLinkCoords,
  formatMoney,
  formatThaiDate,
  loadSeats,
  openPrivateFile,
  PAY_STATUS,
  qrDataUrl,
  REG_STATUS,
  cols,
  SESSION_COLS,
  SESSION_STATUS,
  sessionDateText,
  sessionPrice,
  todayBkk,
  uploadTrainingFile,
  type CertTemplate,
  type Course,
  type PayStatus,
  type Registration,
  type Session,
} from "../../../../lib/training";

type S = Session & { courses: Course };

/** yyyy-mm-dd + n months (clamped to month end) */
function addMonths(d: string, n: number) {
  const [y, m, day] = d.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 + n, Math.min(day, last)));
  return t.toISOString().slice(0, 10);
}
function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const thaiShort = (d: string) => formatThaiDate(d, { day: "numeric", month: "short", year: "numeric" } as Intl.DateTimeFormatOptions);

/** settings that carry over to a new round of the same course (everything except dates / title / id) */
const carry = (s: Partial<Session>): Partial<Session> => ({
  start_time: s.start_time, end_time: s.end_time, hours: s.hours, location: s.location, map_url: s.map_url, lat: s.lat, lng: s.lng,
  capacity: s.capacity, price: s.price, vat: s.vat, wht_allowed: s.wht_allowed, note: s.note, cert_template_id: s.cert_template_id,
});

const blank = (courseId = ""): Partial<Session> => ({
  course_id: courseId, title: "", starts_on: todayBkk(), ends_on: null, start_time: "09:00", end_time: "16:00", hours: null,
  location: "", map_url: "", lat: null, lng: null, capacity: 30, status: "open", price: null, vat: true, wht_allowed: true, note: "", cert_template_id: null,
});

function SessionForm({ value, courses, templates, onSaved, onClose }: { value: Partial<Session>; courses: Course[]; templates: CertTemplate[]; onSaved: () => void; onClose: () => void }) {
  const [f, setF] = useState<Partial<Session>>(value);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = <K extends keyof Session>(k: K, v: Session[K] | null) => setF((x) => ({ ...x, [k]: v }));
  const numOrNull = (v: string) => (v === "" ? null : Number(v));
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState<File[]>([]);
  const [vis, setVis] = useState("attended");
  const [extra, setExtra] = useState<string[]>([]);
  const [prefill, setPrefill] = useState(value.id ? "" : (value as { _from?: string })._from ?? "");
  const existing = useRows<Material>(
    () => (f.id ? supabase.from("course_materials").select("*").eq("session_id", f.id).order("sort") : Promise.resolve({ data: [], error: null })),
    [f.id],
  );
  async function dropExisting(m: Material) {
    if (!confirm(`ลบไฟล์ “${m.title}”?`)) return;
    try {
      await removeMaterial(m);
      existing.reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  }

  async function pinFromLink(link = f.map_url ?? "") {
    if (!link.trim()) return setPin("กรุณาวางลิงก์แผนที่ก่อน");
    setPin("กำลังดึงพิกัด…");
    try {
      const c = await mapLinkCoords(link);
      setF((x) => ({ ...x, lat: c.lat, lng: c.lng }));
      setPin(`ได้พิกัด ${c.lat}, ${c.lng}`);
      return c;
    } catch (e) {
      setPin(errorMessage(e));
    }
  }
  async function pinFromHere() {
    setPin("กำลังอ่านตำแหน่งของคุณ…");
    const p = await getPosition();
    if (!p) return setPin("อ่านตำแหน่งไม่ได้ กรุณาอนุญาต GPS");
    setF((x) => ({ ...x, lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }));
    setPin(`ใช้ตำแหน่งปัจจุบัน ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`);
  }

  /** new round: pull time / venue / price / seats … from this course's latest round */
  async function pickCourse(courseId: string) {
    set("course_id", courseId);
    if (f.id || !courseId) return;
    const { data } = await supabase.from("course_sessions").select(cols(SESSION_COLS)).eq("course_id", courseId)
      .order("starts_on", { ascending: false }).limit(1);
    const last = (data as unknown as Session[] | null)?.[0];
    if (!last) return setPrefill("");
    setF((x) => ({ ...x, ...carry(last), course_id: courseId }));
    setPrefill(`ดึงเวลา สถานที่ ราคา และจำนวนที่นั่งจากรอบล่าสุด (${thaiShort(last.starts_on)}) แล้ว แก้ได้ตามต้องการ`);
  }
  function addDate() {
    const base = [f.starts_on, ...extra].filter(Boolean).sort().pop();
    setExtra((x) => [...x, base ? addMonths(base, 1) : todayBkk()]);
  }

  async function save() {
    if (!f.course_id) return setErr("กรุณาเลือกหลักสูตร");
    if (!f.starts_on) return setErr("กรุณาเลือกวันที่");
    const starts = f.id ? [f.starts_on] : [f.starts_on, ...extra.filter(Boolean)];
    if (new Set(starts).size !== starts.length) return setErr("มีวันที่ซ้ำกัน กรุณาตรวจสอบ");
    if (f.ends_on && f.ends_on < f.starts_on) return setErr("“ถึงวันที่” ต้องไม่ก่อนวันที่เริ่ม");
    if (f.ends_on && dayDiff(f.starts_on, f.ends_on) > 13)
      return setErr("“ถึงวันที่” ใช้กับรอบที่อบรมต่อเนื่องหลายวันเท่านั้น (ไม่เกิน 14 วัน) ถ้าจะเปิดหลายรอบในหลายเดือน ให้เว้นช่องนี้ว่าง แล้วกด “+ เพิ่มวัน” แทน");
    setBusy(true);
    setErr("");
    // a new / changed map link without a pin: try to read the pin from the link
    let { lat, lng } = f;
    const pinEdited = lat !== value.lat || lng !== value.lng;
    if (f.map_url && (lat == null || lng == null || (f.map_url !== value.map_url && !pinEdited))) {
      const c = await pinFromLink(f.map_url);
      if (c) ({ lat, lng } = c);
    }
    const row = {
      course_id: f.course_id, title: f.title || null, starts_on: f.starts_on, ends_on: f.ends_on || null,
      start_time: f.start_time, end_time: f.end_time, hours: f.hours, location: f.location || null, map_url: f.map_url || null,
      lat, lng, capacity: f.capacity, status: f.status, price: f.price, vat: f.vat, wht_allowed: f.wht_allowed,
      note: f.note || null, cert_template_id: f.cert_template_id || null,
    };
    // never ask for the row back: the check-in code column is not selectable, so a new row gets its id here
    if (f.id) {
      const { error } = await supabase.from("course_sessions").update(row).eq("id", f.id);
      if (error) {
        setBusy(false);
        return setErr(errorMessage(error));
      }
    }
    // several dates = one round per date, same settings; a multi-day round keeps its length
    const span = f.ends_on ? dayDiff(f.starts_on, f.ends_on) : 0;
    const rows = f.id ? [] : starts.map((d) => ({ ...row, id: crypto.randomUUID(), starts_on: d, ends_on: span > 0 ? addDays(d, span) : null }));
    if (rows.length) {
      const { error } = await supabase.from("course_sessions").insert(rows);
      if (error) {
        setBusy(false);
        return setErr(errorMessage(error));
      }
    }
    const ids = f.id ? [f.id] : rows.map((r) => r.id);
    if (pending.length) {
      try {
        for (const id of ids) await addMaterialFiles({ session_id: id }, pending, vis, f.id ? existing.rows.length : 0);
      } catch (e) {
        setBusy(false);
        onSaved();
        return alert(`บันทึกรอบแล้ว แต่อัปโหลดไฟล์ไม่ครบ: ${errorMessage(e)} กรุณากด “แก้ไข” ที่รอบนั้นแล้วแนบไฟล์อีกครั้ง`);
      }
    }
    setBusy(false);
    onSaved();
  }

  return (
    <Card className="mb-4">
      <h3 className="mb-4 font-semibold text-navy-900">{f.id ? "แก้ไขรอบอบรม" : "เพิ่มรอบอบรม"}</h3>
      {prefill && <div className="mb-4"><Alert tone="navy">{prefill}</Alert></div>}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <Field label="หลักสูตร" required>
            <Select value={f.course_id ?? ""} onChange={(e) => pickCourse(e.target.value)}>
              <option value="">— เลือก —</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
            </Select>
          </Field>
        </div>
        <div className="sm:col-span-2"><Field label="ชื่อรอบ" hint="ไม่บังคับ ระบบแสดงวันที่ให้อยู่แล้ว"><Input value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} /></Field></div>
        <Field label="วันที่เริ่ม" required><Input type="date" value={f.starts_on ?? ""} onChange={(e) => set("starts_on", e.target.value)} /></Field>
        <Field label="ถึงวันที่ (ถ้าอบรมต่อเนื่องหลายวัน)" hint="อบรม 1 วัน = เว้นว่าง"><Input type="date" value={f.ends_on ?? ""} onChange={(e) => set("ends_on", e.target.value || null)} /></Field>
        {!f.id && (
          <div className="rounded-xl bg-amber-50 p-3 sm:col-span-4">
            <p className="text-sm font-semibold text-navy-900">เพิ่มหลายรอบพร้อมกัน</p>
            <p className="text-xs text-slate-600">เลือกวันอื่นเพิ่มได้ ระบบจะสร้าง 1 รอบต่อ 1 วัน โดยใช้เวลา สถานที่ ราคา ที่นั่ง และไฟล์ชุดเดียวกัน{f.ends_on ? " (อบรมหลายวัน: แต่ละรอบยาวเท่ากัน)" : ""}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {extra.map((d, i) => (
                <span key={i} className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 ring-1 ring-slate-200">
                  <Input type="date" className="!w-auto !border-0 !p-0 !shadow-none" value={d} onChange={(e) => setExtra((x) => x.map((v, j) => (j === i ? e.target.value : v)))} />
                  <button className="text-xs text-red-600" title="เอาออก" onClick={() => setExtra((x) => x.filter((_, j) => j !== i))}>✕</button>
                </span>
              ))}
              <Button variant="secondary" className="!px-3 !py-1.5" onClick={addDate}>+ เพิ่มวัน (เดือนถัดไป)</Button>
            </div>
            {extra.length > 0 && <p className="mt-2 text-xs text-slate-600">จะสร้างทั้งหมด {extra.filter(Boolean).length + 1} รอบ: {[f.starts_on, ...extra].filter(Boolean).sort().map((d) => thaiShort(d!)).join(", ")}</p>}
          </div>
        )}
        <Field label="เวลาเริ่ม"><Input type="time" value={f.start_time?.slice(0, 5) ?? ""} onChange={(e) => set("start_time", e.target.value)} /></Field>
        <Field label="เวลาสิ้นสุด"><Input type="time" value={f.end_time?.slice(0, 5) ?? ""} onChange={(e) => set("end_time", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="สถานที่"><Input value={f.location ?? ""} onChange={(e) => set("location", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="ลิงก์แผนที่ (Google Maps)" hint="ระบบดึงพิกัดจากลิงก์ให้ ใช้ตรวจรัศมีเช็กอิน/เช็กเอาต์"><Input value={f.map_url ?? ""} onChange={(e) => set("map_url", e.target.value)} onBlur={() => { if (f.map_url && f.map_url !== value.map_url) pinFromLink(); }} /></Field></div>
        <Field label="ละติจูด (GPS เช็กอิน/เช็กเอาต์)" hint="เว้นว่าง = ไม่ตรวจระยะ"><Input type="number" step="any" value={f.lat ?? ""} onChange={(e) => set("lat", numOrNull(e.target.value))} /></Field>
        <Field label="ลองจิจูด"><Input type="number" step="any" value={f.lng ?? ""} onChange={(e) => set("lng", numOrNull(e.target.value))} /></Field>
        <div className="flex flex-col justify-end gap-1 sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => pinFromLink()}>ดึงพิกัดจากลิงก์</Button>
            <Button variant="ghost" className="!px-3 !py-1.5" onClick={pinFromHere}>ใช้ตำแหน่งปัจจุบัน (อยู่ที่สถานที่)</Button>
            {f.lat != null && f.lng != null && <a className="self-center text-sm text-navy-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${f.lat},${f.lng}`}>ดูหมุด</a>}
          </div>
          {pin && <p className="text-xs text-slate-600">{pin}</p>}
        </div>
        <Field label="จำนวนที่นั่ง"><Input type="number" min={1} value={f.capacity ?? 30} onChange={(e) => set("capacity", Number(e.target.value))} /></Field>
        <Field label="ชั่วโมง (แต้ม)" hint="ว่าง = ตามหลักสูตร"><Input type="number" min={0} step="0.5" value={f.hours ?? ""} onChange={(e) => set("hours", numOrNull(e.target.value))} /></Field>
        <Field label="ราคา (บาท ก่อน VAT)" hint="ว่าง = ตามหลักสูตร · 0 = ฟรี"><Input type="number" min={0} value={f.price ?? ""} onChange={(e) => set("price", numOrNull(e.target.value))} /></Field>
        <Field label="สถานะ">
          <Select value={f.status} onChange={(e) => set("status", e.target.value as Session["status"])}>
            {Object.entries(SESSION_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        <Field label="แม่แบบใบประกาศ" hint="ว่าง = ตามหลักสูตร">
          <Select value={f.cert_template_id ?? ""} onChange={(e) => set("cert_template_id", e.target.value || null)}>
            <option value="">—</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <div className="flex flex-col justify-end gap-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.vat ?? true} onChange={(e) => set("vat", e.target.checked)} /> คิด VAT</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.wht_allowed ?? true} onChange={(e) => set("wht_allowed", e.target.checked)} /> นิติบุคคลหัก ณ ที่จ่ายได้</label>
        </div>
        <div className="sm:col-span-4"><Field label="หมายเหตุ"><Textarea rows={2} value={f.note ?? ""} onChange={(e) => set("note", e.target.value)} /></Field></div>
        <div className="rounded-xl bg-slate-50 p-4 sm:col-span-4">
          <p className="text-sm font-semibold text-navy-900">เอกสารอบรมสำหรับดาวน์โหลด</p>
          <p className="text-xs text-slate-500">แนบได้หลายไฟล์ (ไม่เกิน {MAX_MATERIAL_MB} MB ต่อไฟล์) ลูกค้าจะเห็นปุ่มดาวน์โหลดทันทีหลังสแกนเช็กอิน</p>
          <ul className="mt-2 space-y-1 text-sm">
            {existing.rows.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 ring-1 ring-slate-200">
                <button className="min-w-0 truncate text-left text-navy-700 hover:underline" onClick={() => m.file_path && openPrivateFile("training-materials", m.file_path)}>📄 {m.title}</button>
                <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">{MATERIAL_VIS[m.visibility]}<button className="text-red-600" onClick={() => dropExisting(m)}>ลบ</button></span>
              </li>
            ))}
            {pending.map((file, i) => (
              <li key={`${file.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-1.5 ring-1 ring-amber-200">
                <span className="min-w-0 truncate">⬆ {file.name} <span className="text-xs text-slate-500">({(file.size / 1048576).toFixed(1)} MB · อัปโหลดเมื่อกดบันทึก)</span></span>
                <button className="shrink-0 text-xs text-red-600" onClick={() => setPending(pending.filter((_, j) => j !== i))}>เอาออก</button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <PickFiles onPick={(files) => setPending((p) => [...p, ...files])} />
            {pending.length > 0 && (
              <Select value={vis} onChange={(e) => setVis(e.target.value)} className="!w-auto !py-1.5">
                {Object.entries(MATERIAL_VIS).map(([k, v]) => <option key={k} value={k}>ให้ดาวน์โหลด: {v}</option>)}
              </Select>
            )}
          </div>
        </div>
      </div>
      {err && <div className="mt-3"><Alert>{err}</Alert></div>}
      <div className="mt-4 flex gap-2"><Button onClick={save} loading={busy}>{!f.id && extra.filter(Boolean).length ? `บันทึก ${extra.filter(Boolean).length + 1} รอบ` : "บันทึก"}</Button><Button variant="ghost" onClick={onClose}>ปิด</Button></div>
    </Card>
  );
}

function CodePanel({ s, kind }: { s: S; kind: "in" | "out" }) {
  const [code, setCode] = useState("");
  const [qr, setQr] = useState("");
  const label = kind === "in" ? "เช็กอิน" : "เช็กเอาต์";
  const url = (c: string) => (kind === "in" ? checkinUrl(s.id, c) : checkoutUrl(s.id, c));
  const col = kind === "in" ? "checkin_code" : "checkout_code";
  useEffect(() => {
    supabase.rpc(kind === "in" ? "session_checkin_code" : "session_checkout_code", { p_session_id: s.id }).then(async ({ data }) => {
      if (!data) return;
      setCode(data as string);
      setQr(await qrDataUrl(url(data as string), 360));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id, kind]);
  async function regenerate() {
    if (!confirm(`สร้างรหัส${label}ใหม่? QR เดิมจะใช้ไม่ได้`)) return;
    const c = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
    await supabase.from("course_sessions").update({ [col]: c }).eq("id", s.id);
    setCode(c);
    setQr(await qrDataUrl(url(c), 360));
  }
  function show() {
    const w = window.open("", "_blank");
    if (!w) return;
    const how = kind === "in"
      ? "สแกน QR เพื่อเช็กอิน แล้วดาวน์โหลดเอกสารอบรมใน One App → การอบรมของฉัน"
      : "จบอบรมแล้ว สแกน QR เพื่อเช็กเอาต์ → ทำแบบประเมิน → รับใบประกาศและแต้ม (ไม่เช็กเอาต์ = ไม่ได้แต้ม)";
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${label} ${s.courses.code}</title><body style="font-family:sans-serif;text-align:center;padding:40px"><p style="font-size:40px;font-weight:bold;margin:0;color:${kind === "in" ? "#16235a" : "#b45309"}">${label.toUpperCase()}</p><h1>${s.courses.title}</h1><p>${sessionDateText(s)}</p><img src="${qr}" style="width:60vmin"><p style="font-size:64px;letter-spacing:12px;font-weight:bold">${code}</p><p>${how}</p></body>`);
    w.document.close();
  }
  if (!code) return null;
  return (
    <div className={`flex flex-1 flex-wrap items-center gap-4 rounded-xl p-4 ${kind === "in" ? "bg-navy-50" : "bg-amber-50"}`}>
      {qr && <img src={qr} alt={`QR ${label}`} className="h-28 w-28 rounded-lg bg-white" />}
      <div>
        <p className="text-xs font-semibold text-slate-600">รหัส{label}{kind === "out" ? " (แสดงตอนจบอบรม)" : ""}</p>
        <p className="font-mono text-3xl font-bold tracking-widest text-navy-900">{code}</p>
        <div className="mt-2 flex gap-2">
          <Button variant="secondary" className="!px-3 !py-1.5" onClick={show}>เปิดจอแสดง QR</Button>
          <Button variant="ghost" className="!px-3 !py-1.5" onClick={regenerate}>สร้างรหัสใหม่</Button>
        </div>
      </div>
    </div>
  );
}

function CheckinPanel({ s }: { s: S }) {
  return (
    <div className="space-y-2">
      {(s.lat == null || s.lng == null) && <Alert tone="amber">รอบนี้ยังไม่มีพิกัดสถานที่ ระบบจะไม่ตรวจรัศมีเช็กอิน/เช็กเอาต์ กด “แก้ไข” แล้ววางลิงก์แผนที่</Alert>}
      <div className="flex flex-col gap-3 lg:flex-row">
        <CodePanel s={s} kind="in" />
        <CodePanel s={s} kind="out" />
      </div>
    </div>
  );
}

function RosterRow({ r, edit, onChange }: { r: Registration; edit: boolean; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [pay, setPay] = useState<PayStatus>(r.pay_status);
  const [note, setNote] = useState(r.staff_note ?? "");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const receiptRef = useRef<HTMLInputElement>(null);
  const quoteRef = useRef<HTMLInputElement>(null);

  async function rpc(key: string, fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(key);
    setErr("");
    const { error } = await fn();
    setBusy("");
    if (error) return setErr(errorMessage(error));
    onChange();
  }
  async function attendance(status: string) {
    let reason: string | null = null;
    if (status !== "attended") {
      reason = prompt(status === "no_show" ? "เหตุผล (ไม่มาอบรม นับเป็น 1 ครั้ง)" : "เหตุผลที่ยกเลิกการเช็กอิน") ?? null;
      if (reason === null) return;
    }
    await rpc("att", () => supabase.rpc("set_attendance", { p_reg_id: r.id, p_status: status, p_reason: reason }));
  }
  async function upload(kind: "receipt" | "quote", f: File) {
    setBusy(kind);
    try {
      const path = await uploadTrainingFile(r.id, f, kind);
      const patch = kind === "receipt" ? { receipt_path: path } : { quote_file_path: path };
      const { error } = await supabase.from("training_registrations").update(patch).eq("id", r.id);
      if (error) throw error;
      onChange();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy("");
    }
  }
  const p = r.profiles;
  return (
    <div className="border-b border-slate-100 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-900">{p?.full_name || p?.email || "(ผู้ใช้เดิม cerssc ยังไม่สมัคร)"}</p>
          <p className="text-xs text-slate-500">{r.code} · {[p?.email, p?.phone].filter(Boolean).join(" · ")}{r.sale_name ? ` · Sale: ${r.sale_name}` : ""}</p>
        </div>
        <Badge tone={REG_STATUS[r.status].tone}>{REG_STATUS[r.status].label}</Badge>
        {r.total > 0 && <Badge tone={PAY_STATUS[r.pay_status].tone}>{PAY_STATUS[r.pay_status].label}</Badge>}
        {r.coupon_code && r.discount > 0 && <Badge tone="green">{r.total <= 0 ? "ฟรี" : "ส่วนลด"} · {r.coupon_code}</Badge>}
        {r.status === "attended" && (r.checked_out_at ? <Badge tone="green">เช็กเอาต์แล้ว</Badge> : <Badge tone="amber">ยังไม่เช็กเอาต์</Badge>)}
        {r.cert_no && <span className="font-mono text-xs text-slate-500">{r.cert_no}</span>}
        {edit && ["registered", "attended", "no_show"].includes(r.status) && (
          <Select value={r.status} disabled={busy === "att"} onChange={(e) => attendance(e.target.value)} className="!w-auto !py-1.5">
            <option value="registered">ยังไม่เช็กอิน</option>
            <option value="attended">เข้าอบรม</option>
            <option value="no_show">ไม่มา</option>
          </Select>
        )}
        <button onClick={() => setOpen(!open)} className="text-sm font-semibold text-navy-700 hover:underline">{open ? "ปิด" : "รายละเอียด"}</button>
      </div>
      {open && (
        <div className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          <div>
            {r.total > 0 ? (
              <>
                <p>ค่าอบรม {formatMoney(r.subtotal)}{r.discount > 0 && ` · ส่วนลด ${formatMoney(r.discount)} (${r.coupon_code})`} · VAT {formatMoney(r.vat_amount)} · หัก ณ ที่จ่าย {formatMoney(r.wht_amount)}</p>
                <p className="font-semibold">ยอดชำระ {formatMoney(r.total)}</p>
                {r.billing && <p className="mt-1 text-slate-600">{BILLING_TYPE[r.billing.type]}: {r.billing.name} {r.billing.tax_id} {r.billing.branch}<br />{r.billing.address}</p>}
                {r.wants_quote && <p className="mt-1 text-amber-700">ลูกค้าขอใบเสนอราคา</p>}
              </>
            ) : <p>ไม่มีค่าใช้จ่าย</p>}
            {r.source && <p className="mt-1 text-slate-500">รู้จักจาก: {r.source}</p>}
            {r.note && <p className="mt-1 text-slate-500">หมายเหตุลูกค้า: {r.note}</p>}
            {r.checked_in_at && <p className="mt-1 text-slate-500">เช็กอิน {formatThaiDate(r.checked_in_at, { dateStyle: "medium", timeStyle: "short" } as Intl.DateTimeFormatOptions)} ({r.check_in_method})</p>}
            {r.checked_out_at && <p className="mt-1 text-slate-500">เช็กเอาต์ {formatThaiDate(r.checked_out_at, { dateStyle: "medium", timeStyle: "short" } as Intl.DateTimeFormatOptions)} ({r.check_out_method})</p>}
            {Number(r.points_awarded ?? 0) > 0 && <p className="mt-1 text-emerald-700">ได้แต้มอบรม {r.points_awarded}</p>}
            {r.evaluation && <p className="mt-1 text-slate-500">ประเมิน: {Object.entries(r.evaluation).map(([k, v]) => `${k}: ${v}`).join(" · ")}</p>}
            <div className="mt-2 flex flex-wrap gap-3">
              {r.slip_path && <button className="text-navy-700 underline" onClick={() => openPrivateFile("training-files", r.slip_path!)}>สลิป</button>}
              {r.wht_cert_path && <button className="text-navy-700 underline" onClick={() => openPrivateFile("training-files", r.wht_cert_path!)}>50 ทวิ</button>}
              {r.receipt_path && <button className="text-navy-700 underline" onClick={() => openPrivateFile("training-files", r.receipt_path!)}>ใบเสร็จ</button>}
              {r.quote_file_path && <button className="text-navy-700 underline" onClick={() => openPrivateFile("training-files", r.quote_file_path!)}>ใบเสนอราคา</button>}
            </div>
          </div>
          {edit && (
            <div className="space-y-3">
              {r.total > 0 && (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="สถานะชำระเงิน">
                    <Select value={pay} onChange={(e) => setPay(e.target.value as PayStatus)}>
                      {(["unpaid", "pending", "paid", "refunded"] as PayStatus[]).map((k) => <option key={k} value={k}>{PAY_STATUS[k].label}</option>)}
                    </Select>
                  </Field>
                  <Button variant="secondary" className="!py-2" onClick={() => receiptRef.current?.click()} disabled={busy === "receipt"}>{busy === "receipt" && <Spinner className="h-4 w-4" />}แนบใบเสร็จ</Button>
                  <Button variant="secondary" className="!py-2" onClick={() => quoteRef.current?.click()} disabled={busy === "quote"}>{busy === "quote" && <Spinner className="h-4 w-4" />}แนบใบเสนอราคา</Button>
                  <input ref={receiptRef} type="file" hidden accept="application/pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload("receipt", f); }} />
                  <input ref={quoteRef} type="file" hidden accept="application/pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload("quote", f); }} />
                </div>
              )}
              <Field label="ข้อความถึงลูกค้า"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                <Button loading={busy === "save"} onClick={() => rpc("save", () => supabase.from("training_registrations").update({ pay_status: pay, staff_note: note || null }).eq("id", r.id))}>บันทึก</Button>
                {r.status === "attended" && !r.checked_out_at && <Button variant="secondary" loading={busy === "out"} onClick={() => { if (confirm("เช็กเอาต์แทนลูกค้า?")) rpc("out", () => supabase.rpc("staff_check_out", { p_reg_id: r.id })); }}>เช็กเอาต์แทน</Button>}
                {r.status === "attended" && r.checked_out_at && (
                  <Button variant="ghost" loading={busy === "undo"} onClick={() => {
                    const reason = prompt("เหตุผลที่ยกเลิกเช็กเอาต์ (แต้มอบรมจะถูกหักคืน)");
                    if (reason) rpc("undo", () => supabase.rpc("staff_check_out", { p_reg_id: r.id, p_undo: true, p_reason: reason }));
                  }}>ยกเลิกเช็กเอาต์</Button>
                )}
                {r.status === "attended" && r.checked_out_at && !r.cert_no && <Button variant="secondary" loading={busy === "cert"} onClick={() => rpc("cert", () => supabase.rpc("issue_certificate", { p_reg_id: r.id }))}>ออกใบประกาศ (ไม่ต้องประเมิน)</Button>}
                {r.status === "registered" && (
                  <Button variant="ghost" className="text-red-600" loading={busy === "cancel"} onClick={() => {
                    const reason = prompt("เหตุผลที่ยกเลิก");
                    if (!reason) return;
                    const strike = confirm("นับเป็นการยกเลิก 1 ครั้งของลูกค้าหรือไม่? (ตกลง = นับ, ยกเลิก = ไม่นับ)");
                    rpc("cancel", () => supabase.rpc("cancel_registration", { p_id: r.id, p_reason: reason, p_strike: strike }));
                  }}>ยกเลิกการจอง</Button>
                )}
              </div>
            </div>
          )}
          {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
        </div>
      )}
    </div>
  );
}

function Roster({ s, edit }: { s: S; edit: boolean }) {
  const regs = useRows<Registration>(
    () => supabase.from("training_registrations").select("*, profiles(full_name, email, phone, name_en)").eq("session_id", s.id).order("registered_at"),
    [s.id],
  );
  const [showAll, setShowAll] = useState(false);
  const active = regs.rows.filter((r) => ["registered", "attended", "no_show"].includes(r.status));
  const shown = showAll ? regs.rows : active;

  function exportCsv() {
    const head = ["เลขที่", "ชื่อ", "อีเมล", "โทร", "สถานะ", "เช็กอิน", "เช็กเอาต์", "ประเมิน", "ชำระเงิน", "ยอด", "ออกใบเสร็จในนาม", "เลขผู้เสียภาษี", "Sale", "ช่องทาง", "เลขใบประกาศ", "แต้ม"];
    const t = (v: string | null) => (v ? new Date(v).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) : "");
    const rows = regs.rows.map((r) => [r.code, r.profiles?.full_name ?? "", r.profiles?.email ?? "", r.profiles?.phone ?? "", REG_STATUS[r.status].label, t(r.checked_in_at), t(r.checked_out_at), t(r.evaluated_at), PAY_STATUS[r.pay_status].label, r.total, r.billing?.name ?? "", r.billing?.tax_id ?? "", r.sale_name ?? "", r.source ?? "", r.cert_no ?? "", r.points_awarded ?? ""]);
    const csv = "﻿" + [head, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${s.courses.code}-${s.starts_on}.csv`;
    a.click();
  }

  return (
    <div className="mt-4 space-y-4">
      {edit && <CheckinPanel s={s} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          ผู้ลงทะเบียน {active.length}/{s.capacity} · เช็กอิน {regs.rows.filter((r) => r.status === "attended").length} · เช็กเอาต์ {regs.rows.filter((r) => r.checked_out_at).length} · ใบประกาศ {regs.rows.filter((r) => r.cert_no).length}
        </p>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> แสดงที่ยกเลิก/เลื่อน</label>
          <Button variant="secondary" className="!px-3 !py-1.5" onClick={exportCsv}>ส่งออก CSV</Button>
        </div>
      </div>
      {regs.loading ? <Loading /> : shown.length ? (
        <div className="rounded-xl bg-white px-4 ring-1 ring-slate-200">{shown.map((r) => <RosterRow key={r.id} r={r} edit={edit} onChange={regs.reload} />)}</div>
      ) : <Empty>ยังไม่มีผู้ลงทะเบียน</Empty>}
    </div>
  );
}

export default function SessionsTab() {
  const { can } = useAuth();
  const edit = can("courses");
  const [past, setPast] = useState(false);
  const sessions = useRows<S>(() => {
    const q = supabase.from("course_sessions").select(cols(`${SESSION_COLS}, courses(*)`)).eq("is_archived", false);
    return past ? q.lt("starts_on", todayBkk()).order("starts_on", { ascending: false }).limit(100) : q.gte("starts_on", todayBkk()).order("starts_on");
  }, [past]);
  const courses = useRows<Course>(() => supabase.from("courses").select("*").order("sort").order("title"));
  const templates = useRows<CertTemplate>(() => supabase.from("cert_templates").select("id, name, image_url, config").order("name"));
  const [seats, setSeats] = useState<Map<string, number>>(new Map());
  const [form, setForm] = useState<Partial<Session> | null>(null);
  const [formKey, setFormKey] = useState(0);
  const openForm = (v: Partial<Session> | null) => { setFormKey((k) => k + 1); setForm(v); if (v) window.scrollTo({ top: 0, behavior: "smooth" }); };
  const [roster, setRoster] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    loadSeats().then(setSeats);
  }, [sessions.rows]);
  const list = useMemo(() => sessions.rows, [sessions.rows]);

  async function archive(s: S) {
    if (!confirm("ซ่อนรอบนี้จากรายการ? (ข้อมูลผู้ลงทะเบียนยังอยู่)")) return;
    await supabase.from("course_sessions").update({ is_archived: true }).eq("id", s.id);
    sessions.reload();
  }
  async function remove(s: S) {
    // never delete a round people booked: registrations (and their history / points) would go with it
    const { count, error } = await supabase.from("training_registrations").select("id", { count: "exact", head: true }).eq("session_id", s.id);
    if (error) return setMsg(errorMessage(error));
    if (count) return setMsg(`ลบรอบ ${sessionDateText(s)} ไม่ได้ เพราะมีผู้ลงทะเบียน ${count} รายการ ใช้ “ซ่อน” แทน`);
    if (!confirm(`ลบรอบ ${s.courses?.code} · ${sessionDateText(s)} ถาวร?`)) return;
    const mats = await supabase.from("course_materials").select("id, file_path").eq("session_id", s.id);
    for (const m of (mats.data ?? []) as Pick<Material, "id" | "file_path">[]) await removeMaterial(m).catch(() => undefined);
    const del = await supabase.from("course_sessions").delete().eq("id", s.id);
    setMsg(del.error ? errorMessage(del.error) : `ลบรอบ ${sessionDateText(s)} แล้ว`);
    sessions.reload();
  }
  async function noShows() {
    const { data, error } = await supabase.rpc("mark_no_shows");
    setMsg(error ? errorMessage(error) : `บันทึก “ไม่มาอบรม” ${data} รายการ`);
    sessions.reload();
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          <button className={`rounded-md px-3 py-1.5 ${!past ? "bg-white shadow-sm" : ""}`} onClick={() => setPast(false)}>รอบที่จะถึง</button>
          <button className={`rounded-md px-3 py-1.5 ${past ? "bg-white shadow-sm" : ""}`} onClick={() => setPast(true)}>รอบที่ผ่านมา</button>
        </div>
        {edit && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={noShows}>บันทึกไม่มาอบรม (รอบที่จบแล้ว)</Button>
            <Button onClick={() => openForm(blank())}>เพิ่มรอบอบรม</Button>
          </div>
        )}
      </div>
      {msg && <div className="mb-4"><Alert tone="navy">{msg}</Alert></div>}
      {form && <SessionForm key={formKey} value={form} courses={courses.rows} templates={templates.rows} onClose={() => openForm(null)} onSaved={() => { openForm(null); sessions.reload(); }} />}
      {sessions.loading ? <Loading /> : list.length ? (
        <div className="space-y-3">
          {list.map((s) => {
            const booked = seats.get(s.id) ?? 0;
            return (
              <Card key={s.id} className="!p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-sun-600">{s.courses?.code}</p>
                    <p className="font-semibold text-navy-900">{s.courses?.title}{s.title ? ` · ${s.title}` : ""}</p>
                    <p className="text-sm text-slate-600">{sessionDateText(s)} · {s.location}</p>
                    <p className="text-xs text-slate-500">{sessionPrice(s, s.courses) > 0 ? formatMoney(sessionPrice(s, s.courses)) : "ฟรี"} · {s.lat != null ? "ตรวจ GPS" : <span className="font-semibold text-amber-700">ยังไม่มีพิกัด (ไม่ตรวจ GPS)</span>}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={SESSION_STATUS[s.status].tone}>{SESSION_STATUS[s.status].label}</Badge>
                    <span className="text-sm font-semibold text-navy-900">{booked}/{s.capacity} ที่</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  <button className="font-semibold text-navy-700 hover:underline" onClick={() => setRoster(roster === s.id ? null : s.id)}>{roster === s.id ? "ซ่อนรายชื่อ" : "รายชื่อ / เช็กอิน"}</button>
                  {edit && <button className="font-semibold text-navy-700 hover:underline" onClick={() => openForm(s)}>แก้ไข</button>}
                  {edit && <button className="font-semibold text-navy-700 hover:underline" onClick={() => openForm({ ...blank(s.course_id), ...carry(s), starts_on: addMonths(s.starts_on, 1), ends_on: s.ends_on ? addDays(addMonths(s.starts_on, 1), dayDiff(s.starts_on, s.ends_on)) : null, _from: `คัดลอกจากรอบ ${thaiShort(s.starts_on)} เปลี่ยนแค่วันที่ แล้วกดบันทึก` } as Partial<Session>)}>คัดลอกเป็นรอบใหม่</button>}
                  {edit && <button className="text-slate-500 hover:underline" onClick={() => archive(s)}>ซ่อน</button>}
                  {edit && <button className="text-red-600 hover:underline" onClick={() => remove(s)}>ลบ</button>}
                </div>
                {roster === s.id && <Roster s={s} edit={edit} />}
              </Card>
            );
          })}
        </div>
      ) : <Empty>{past ? "ยังไม่มีรอบที่ผ่านมา" : "ยังไม่มีรอบอบรมที่จะถึง"}</Empty>}
    </div>
  );
}
