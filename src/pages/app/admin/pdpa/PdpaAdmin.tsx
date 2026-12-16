import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Gate } from "../../../../components/AppLayout";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageTitle, Select, Textarea, cx } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { useRows } from "../../../../lib/content";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { CONSENT_PURPOSE, CONSENT_SOURCE, DEFAULT_PRIVACY, REQUEST_KIND, REQUEST_STATUS, loadPrivacy, savePrivacy, type PrivacySettings } from "../../../../lib/privacy";
import { exportXlsx } from "../../../../lib/reports";

type Tab = "requests" | "consents" | "breaches" | "ropa" | "settings";
const TABS: { key: Tab; label: string }[] = [
  { key: "requests", label: "คำขอใช้สิทธิ์" },
  { key: "consents", label: "บันทึกความยินยอม" },
  { key: "breaches", label: "เหตุละเมิดข้อมูล" },
  { key: "ropa", label: "ROPA (บันทึกกิจกรรมประมวลผล)" },
  { key: "settings", label: "ตั้งค่าและผู้ติดต่อ DPO" },
];
const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "-");
const daysLeft = (d: string | null) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 864e5) : null);

export default function PdpaAdmin() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "requests";
  return (
    <Gate allow={can("pdpa")}>
      <PageTitle title="คุ้มครองข้อมูลส่วนบุคคล (PDPA)" subtitle="งานของผู้ควบคุมข้อมูล/DPO ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562" />
      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => setParams({ tab: t.key }, { replace: true })}
            className={cx("rounded-full px-4 py-2 text-sm font-medium", tab === t.key ? "bg-navy-800 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-navy-800")}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "requests" && <Requests />}
      {tab === "consents" && <Consents />}
      {tab === "breaches" && <Breaches />}
      {tab === "ropa" && <Ropa />}
      {tab === "settings" && <Settings />}
    </Gate>
  );
}

// ---------------------------------------------------------------------------
interface Req { id: string; user_id: string; kind: string; status: string; reason: string | null; details: string | null; admin_note: string | null; created_at: string; due_at: string | null; handled_at: string | null; profiles: { full_name: string | null; email: string; phone: string | null } | null }

function Requests() {
  const { isAdmin } = useAuth();
  const [filter, setFilter] = useState("open");
  const list = useRows<Req>(() => {
    let q = supabase.from("account_requests").select("*, profiles!account_requests_user_id_fkey(full_name, email, phone)").order("created_at", { ascending: false }).limit(300);
    if (filter === "open") q = q.in("status", ["pending", "in_progress"]);
    else if (filter) q = q.eq("status", filter);
    return q;
  }, [filter]);
  const [act, setAct] = useState<Req | null>(null);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">ต้องตอบเจ้าของข้อมูลภายใน 30 วัน (ม.30 วรรคสาม) หากปฏิเสธต้องแจ้งเหตุผล ผู้ที่ไม่มีบัญชีจะส่งเรื่องมาที่ <Link to="/app/admin/messages" className="underline">ข้อความติดต่อ</Link> หัวข้อ PDPA</p>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="!w-48">
          <option value="open">ยังไม่เสร็จ</option>
          <option value="">ทั้งหมด</option>
          {Object.entries(REQUEST_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      </div>
      {list.loading ? <Loading /> : list.error ? <Alert>{errorMessage(list.error)}</Alert> : !list.rows.length ? <Empty>ไม่มีคำขอ</Empty> : (
        <div className="space-y-3">
          {list.rows.map((r) => {
            const left = daysLeft(r.due_at);
            const openReq = r.status === "pending" || r.status === "in_progress";
            return (
              <Card key={r.id} className="!p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-navy-900">{REQUEST_KIND[r.kind]?.label ?? r.kind}</p>
                    <p className="text-sm text-slate-600">{r.profiles?.full_name || "-"} · {r.profiles?.email}{r.profiles?.phone ? ` · ${r.profiles.phone}` : ""}</p>
                    <p className="text-xs text-slate-500">ส่งเมื่อ {fmt(r.created_at)}{r.handled_at ? ` · ปิดเมื่อ ${fmt(r.handled_at)}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {openReq && left !== null && <Badge tone={left < 0 ? "red" : left <= 7 ? "amber" : "slate"}>{left < 0 ? `เกินกำหนด ${-left} วัน` : `เหลือ ${left} วัน`}</Badge>}
                    <Badge tone={REQUEST_STATUS[r.status]?.tone ?? "slate"}>{REQUEST_STATUS[r.status]?.label ?? r.status}</Badge>
                    {openReq && <Button variant="secondary" className="!py-1.5" onClick={() => setAct(r)}>ดำเนินการ</Button>}
                  </div>
                </div>
                {(r.details || r.reason) && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-sm text-slate-700">{r.details || r.reason}</p>}
                {r.admin_note && <p className="mt-2 text-sm text-slate-600"><b>บันทึก/คำตอบ:</b> {r.admin_note}</p>}
              </Card>
            );
          })}
        </div>
      )}
      {act && <ResolveDialog r={act} isAdmin={isAdmin} onClose={() => setAct(null)} onDone={() => { setAct(null); list.reload(); }} />}
    </>
  );
}

const HOWTO: Record<string, string> = {
  access: "กด \"ส่งออกข้อมูลของผู้ใช้\" แล้วส่งไฟล์ให้เจ้าของข้อมูลทางอีเมลที่ลงทะเบียน (หรือแนะนำให้กดดาวน์โหลดเองในหน้าโปรไฟล์)",
  portability: "ส่งไฟล์ JSON จาก \"ส่งออกข้อมูลของผู้ใช้\" ซึ่งอ่านด้วยเครื่องได้ หรือส่งไปยังผู้ควบคุมรายอื่นตามที่ขอ",
  rectify: "แก้ข้อมูลในหน้าที่เกี่ยวข้อง (ผู้ใช้ บริษัท เคลม อบรม) แล้วบันทึกสิ่งที่แก้",
  object: "หยุดกิจกรรมที่ถูกคัดค้าน (เช่น การตลาด) เว้นแต่มีเหตุอันชอบด้วยกฎหมายที่สำคัญกว่า ให้ระบุเหตุผล",
  restrict: "ระงับการใช้ข้อมูลระหว่างตรวจสอบ เช่น ปิดบัญชีชั่วคราวที่หน้าผู้ใช้และสิทธิ์",
  withdraw: "เมื่อกด \"เสร็จแล้ว\" ระบบจะปิดความยินยอมรับข่าวสารการตลาดให้อัตโนมัติ",
  delete: "เมื่อกด \"เสร็จแล้ว\" ระบบปิดการเข้าสู่ระบบ ติ๊ก \"ลบข้อมูลระบุตัวตน\" เพื่อลบชื่อ เบอร์ อีเมล (Admin เท่านั้น) เอกสารที่กฎหมายบังคับเก็บจะคงอยู่แบบไม่แสดงชื่อ",
};

function ResolveDialog({ r, isAdmin, onClose, onDone }: { r: Req; isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState(r.admin_note ?? "");
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  async function go(status: "in_progress" | "done" | "rejected") {
    if (status === "done" && r.kind === "delete" && erase && !confirm("ลบข้อมูลระบุตัวตนของผู้ใช้นี้ถาวร? ย้อนกลับไม่ได้")) return;
    setBusy(status); setErr("");
    const { error } = await supabase.rpc("pdpa_resolve_request", { p_request: r.id, p_status: status, p_note: note || null, p_erase: erase });
    setBusy("");
    if (error) return setErr(errorMessage(error));
    onDone();
  }
  async function exportUser() {
    setBusy("exp"); setErr("");
    const { data, error } = await supabase.rpc("pdpa_export_user", { p_user: r.user_id });
    setBusy("");
    if (error) return setErr(errorMessage(error));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `pdpa-${r.profiles?.email ?? r.user_id}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <Modal open onClose={onClose} title={REQUEST_KIND[r.kind]?.label ?? "คำขอ"} wide
      footer={<>
        {r.status === "pending" && <Button variant="secondary" onClick={() => go("in_progress")} loading={busy === "in_progress"}>รับเรื่อง</Button>}
        <Button variant="secondary" onClick={() => go("rejected")} loading={busy === "rejected"}>ปฏิเสธ (ต้องมีเหตุผล)</Button>
        <Button variant={r.kind === "delete" ? "danger" : "primary"} onClick={() => go("done")} loading={busy === "done"}>เสร็จแล้ว</Button>
      </>}>
      <div className="space-y-4 text-sm">
        <p><b>ผู้ขอ:</b> {r.profiles?.full_name} · {r.profiles?.email}</p>
        <Alert tone="navy">{HOWTO[r.kind]}</Alert>
        {(r.kind === "access" || r.kind === "portability") && <Button variant="secondary" onClick={exportUser} loading={busy === "exp"}>ส่งออกข้อมูลของผู้ใช้ (JSON)</Button>}
        {r.kind === "delete" && (
          <label className={cx("flex items-start gap-2", !isAdmin && "opacity-50")}>
            <input type="checkbox" className="mt-1" checked={erase} disabled={!isAdmin} onChange={(e) => setErase(e.target.checked)} />
            <span>ลบข้อมูลระบุตัวตน (ชื่อ เบอร์ อีเมล LINE รูป ข้อมูลออกใบเสร็จ ข้อความติดต่อ) และปิดการเข้าสู่ระบบถาวร {!isAdmin && "· เฉพาะ Admin"}</span>
          </label>
        )}
        <Field label="บันทึก / คำตอบถึงเจ้าของข้อมูล (เจ้าของข้อมูลเห็นข้อความนี้)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        {err && <Alert>{err}</Alert>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
interface ConsentRow { id: string; user_id: string | null; anon_id: string | null; purpose: string; granted: boolean; source: string; policy_version: string | null; created_at: string; profiles: { email: string; full_name: string | null } | null }

function Consents() {
  const [purpose, setPurpose] = useState("");
  const [who, setWho] = useState("members");
  const list = useRows<ConsentRow>(() => {
    let q = supabase.from("consent_records").select("*, profiles(email, full_name)").order("created_at", { ascending: false }).limit(500);
    if (purpose) q = q.eq("purpose", purpose);
    if (who === "members") q = q.not("user_id", "is", null);
    if (who === "anon") q = q.is("user_id", null);
    return q;
  }, [purpose, who]);
  const [stats, setStats] = useState<{ mkt: number; total: number } | null>(null);
  useEffect(() => {
    Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("marketing_consent", true),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user").is("erased_at", null),
    ]).then(([a, b]) => setStats({ mkt: a.count ?? 0, total: b.count ?? 0 }));
  }, []);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          บันทึกนี้เป็นหลักฐานความยินยอม (ม.19) แก้ไขหรือลบไม่ได้
          {stats && <> · ลูกค้าที่ยินยอมรับข่าวสาร <b>{stats.mkt.toLocaleString()}</b> จาก {stats.total.toLocaleString()} คน (ส่งการตลาดได้เฉพาะกลุ่มนี้)</>}
        </p>
        <div className="flex gap-2">
          <Select value={who} onChange={(e) => setWho(e.target.value)} className="!w-40">
            <option value="members">สมาชิก</option><option value="anon">ผู้เยี่ยมชม (คุกกี้)</option><option value="">ทั้งหมด</option>
          </Select>
          <Select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="!w-52">
            <option value="">ทุกวัตถุประสงค์</option>
            {Object.entries(CONSENT_PURPOSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Button variant="secondary" onClick={() => exportXlsx(`consent_records_${new Date().toISOString().slice(0, 10)}.xlsx`, [{
            name: "consents", header: ["วันที่", "อีเมล", "ชื่อ", "Browser ID", "วัตถุประสงค์", "ผล", "ช่องทาง", "ฉบับนโยบาย"], numeric: [],
            body: list.rows.map((c) => [fmt(c.created_at), c.profiles?.email ?? "", c.profiles?.full_name ?? "", c.anon_id ?? "", CONSENT_PURPOSE[c.purpose] ?? c.purpose, c.granted ? "ยินยอม" : "ไม่ยินยอม/ถอน", CONSENT_SOURCE[c.source] ?? c.source, c.policy_version ?? ""]),
          }])}>ส่งออก Excel</Button>
        </div>
      </div>
      {list.loading ? <Loading /> : !list.rows.length ? <Empty>ยังไม่มีบันทึก</Empty> : (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600"><tr><th className="p-2">วันที่</th><th className="p-2">ผู้ใช้</th><th className="p-2">วัตถุประสงค์</th><th className="p-2">ผล</th><th className="p-2">ช่องทาง</th><th className="p-2">ฉบับ</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.rows.map((c) => (
                <tr key={c.id}>
                  <td className="p-2 whitespace-nowrap">{fmt(c.created_at)}</td>
                  <td className="p-2">{c.profiles ? `${c.profiles.full_name ?? ""} ${c.profiles.email}` : <span className="font-mono text-xs text-slate-400">{c.anon_id?.slice(0, 8) ?? "-"}</span>}</td>
                  <td className="p-2">{CONSENT_PURPOSE[c.purpose] ?? c.purpose}</td>
                  <td className="p-2"><Badge tone={c.granted ? "green" : "red"}>{c.granted ? "ยินยอม" : "ไม่ยินยอม"}</Badge></td>
                  <td className="p-2">{CONSENT_SOURCE[c.source] ?? c.source}</td>
                  <td className="p-2">{c.policy_version ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
interface Breach { id: string; title: string; detected_at: string; description: string | null; data_types: string | null; affected_count: number | null; risk: string; actions: string | null; pdpc_notified_at: string | null; subjects_notified_at: string | null; status: string }
const RISK: Record<string, { label: string; tone: "slate" | "green" | "amber" | "red" }> = {
  unknown: { label: "ยังประเมินไม่เสร็จ", tone: "slate" },
  none: { label: "ไม่มีความเสี่ยง (ไม่ต้องแจ้ง สคส.)", tone: "green" },
  risk: { label: "มีความเสี่ยง (แจ้ง สคส. ใน 72 ชม.)", tone: "amber" },
  high: { label: "ความเสี่ยงสูง (แจ้ง สคส. + เจ้าของข้อมูล)", tone: "red" },
};
const toLocal = (d: string | null) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

function Breaches() {
  const list = useRows<Breach>(() => supabase.from("data_breaches").select("*").order("detected_at", { ascending: false }));
  const [edit, setEdit] = useState<Partial<Breach> | null>(null);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-600">
          ทะเบียนเหตุละเมิดข้อมูลส่วนบุคคล ตาม ม.37(4): แจ้ง สคส. ภายใน <b>72 ชั่วโมง</b> นับจากทราบเหตุ (เว้นแต่ไม่มีความเสี่ยง) ผ่าน{" "}
          <a className="underline" href="https://www.pdpc.or.th" target="_blank" rel="noreferrer">ระบบของ สคส.</a> และแจ้งเจ้าของข้อมูลโดยไม่ชักช้าหากมีความเสี่ยงสูง ต้องบันทึกทุกเหตุแม้ไม่ต้องแจ้ง
        </p>
        <Button onClick={() => setEdit({ title: "", risk: "unknown", status: "open", detected_at: new Date().toISOString() })}>+ บันทึกเหตุ</Button>
      </div>
      {list.loading ? <Loading /> : !list.rows.length ? <Empty>ยังไม่มีเหตุละเมิดที่บันทึกไว้</Empty> : (
        <div className="space-y-3">
          {list.rows.map((b) => {
            const deadline = new Date(b.detected_at).getTime() + 72 * 3600e3;
            const hrs = Math.round((deadline - Date.now()) / 3600e3);
            const mustReport = (b.risk === "risk" || b.risk === "high" || b.risk === "unknown") && !b.pdpc_notified_at && b.status === "open";
            return (
              <Card key={b.id} className="!p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-navy-900">{b.title}</p>
                    <p className="text-xs text-slate-500">ทราบเหตุ {fmt(b.detected_at)} · ผู้ได้รับผลกระทบ {b.affected_count ?? "?"} ราย · แจ้ง สคส. {fmt(b.pdpc_notified_at)} · แจ้งเจ้าของข้อมูล {fmt(b.subjects_notified_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {mustReport && <Badge tone={hrs < 0 ? "red" : "amber"}>{hrs < 0 ? `เกิน 72 ชม. มา ${-hrs} ชม.` : `เหลือ ${hrs} ชม. แจ้ง สคส.`}</Badge>}
                    <Badge tone={RISK[b.risk].tone}>{RISK[b.risk].label}</Badge>
                    <Badge tone={b.status === "open" ? "amber" : "green"}>{b.status === "open" ? "เปิดอยู่" : "ปิดแล้ว"}</Badge>
                    <Button variant="secondary" className="!py-1.5" onClick={() => setEdit(b)}>แก้ไข</Button>
                  </div>
                </div>
                {b.description && <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{b.description}</p>}
              </Card>
            );
          })}
        </div>
      )}
      {edit && <BreachDialog b={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function BreachDialog({ b, onClose, onDone }: { b: Partial<Breach>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<Breach>>(b);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = <K extends keyof Breach>(k: K, v: Breach[K] | null) => setF((x) => ({ ...x, [k]: v }));
  async function save() {
    if (!f.title?.trim()) return setErr("กรุณาใส่หัวข้อเหตุการณ์");
    setBusy(true); setErr("");
    const row = { title: f.title.trim(), detected_at: f.detected_at, description: f.description || null, data_types: f.data_types || null, affected_count: f.affected_count ?? null, risk: f.risk, actions: f.actions || null, pdpc_notified_at: f.pdpc_notified_at || null, subjects_notified_at: f.subjects_notified_at || null, status: f.status };
    const { error } = f.id ? await supabase.from("data_breaches").update(row).eq("id", f.id) : await supabase.from("data_breaches").insert(row);
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    onDone();
  }
  return (
    <Modal open onClose={onClose} title={f.id ? "แก้ไขเหตุละเมิด" : "บันทึกเหตุละเมิดข้อมูล"} wide footer={<><Button variant="ghost" onClick={onClose}>ยกเลิก</Button><Button onClick={save} loading={busy}>บันทึก</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="หัวข้อเหตุการณ์" required><Input value={f.title ?? ""} onChange={(e) => set("title", e.target.value)} placeholder="เช่น ส่งอีเมลรายชื่อลูกค้าผิดคน, โน้ตบุ๊กหาย" /></Field></div>
        <Field label="วันเวลาที่ทราบเหตุ"><Input type="datetime-local" value={toLocal(f.detected_at ?? null)} onChange={(e) => set("detected_at", fromLocal(e.target.value) ?? new Date().toISOString())} /></Field>
        <Field label="จำนวนผู้ได้รับผลกระทบ (โดยประมาณ)"><Input type="number" min={0} value={f.affected_count ?? ""} onChange={(e) => set("affected_count", e.target.value === "" ? null : Number(e.target.value))} /></Field>
        <div className="sm:col-span-2"><Field label="รายละเอียดเหตุการณ์"><Textarea rows={3} value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="ประเภทข้อมูลที่เกี่ยวข้อง"><Input value={f.data_types ?? ""} onChange={(e) => set("data_types", e.target.value)} placeholder="ชื่อ อีเมล เบอร์โทร ที่อยู่ ..." /></Field></div>
        <Field label="ระดับความเสี่ยง">
          <Select value={f.risk ?? "unknown"} onChange={(e) => set("risk", e.target.value)}>
            {Object.entries(RISK).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        <Field label="สถานะ">
          <Select value={f.status ?? "open"} onChange={(e) => set("status", e.target.value)}><option value="open">เปิดอยู่</option><option value="closed">ปิดแล้ว</option></Select>
        </Field>
        <Field label="แจ้ง สคส. เมื่อ"><Input type="datetime-local" value={toLocal(f.pdpc_notified_at ?? null)} onChange={(e) => set("pdpc_notified_at", fromLocal(e.target.value))} /></Field>
        <Field label="แจ้งเจ้าของข้อมูลเมื่อ"><Input type="datetime-local" value={toLocal(f.subjects_notified_at ?? null)} onChange={(e) => set("subjects_notified_at", fromLocal(e.target.value))} /></Field>
        <div className="sm:col-span-2"><Field label="มาตรการแก้ไขและป้องกัน"><Textarea rows={3} value={f.actions ?? ""} onChange={(e) => set("actions", e.target.value)} /></Field></div>
        {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
interface Activity { id: string; activity: string; purpose: string | null; data_subjects: string | null; data_categories: string | null; sensitive_data: string | null; lawful_basis: string | null; source: string | null; recipients: string | null; cross_border: string | null; retention: string | null; security: string | null; sort: number }
const ROPA_COLS: [keyof Activity, string][] = [
  ["activity", "กิจกรรม"], ["purpose", "วัตถุประสงค์"], ["data_subjects", "เจ้าของข้อมูล"], ["data_categories", "ข้อมูลที่เก็บ"], ["sensitive_data", "ข้อมูลอ่อนไหว"],
  ["lawful_basis", "ฐานทางกฎหมาย"], ["source", "แหล่งที่มา"], ["recipients", "ผู้รับข้อมูล"], ["cross_border", "ส่งต่างประเทศ"], ["retention", "ระยะเวลาเก็บ"], ["security", "มาตรการความปลอดภัย"],
];

function Ropa() {
  const list = useRows<Activity>(() => supabase.from("processing_activities").select("*").order("sort"));
  const [edit, setEdit] = useState<Partial<Activity> | null>(null);
  const [err, setErr] = useState("");
  async function save() {
    if (!edit?.activity?.trim()) return setErr("กรุณาใส่ชื่อกิจกรรม");
    const { id, ...row } = edit;
    const { error } = id ? await supabase.from("processing_activities").update(row).eq("id", id) : await supabase.from("processing_activities").insert({ ...row, sort: (list.rows.at(-1)?.sort ?? 0) + 10 });
    if (error) return setErr(errorMessage(error));
    setEdit(null); setErr(""); list.reload();
  }
  async function remove(a: Activity) {
    if (!confirm(`ลบกิจกรรม "${a.activity}"?`)) return;
    await supabase.from("processing_activities").delete().eq("id", a.id);
    list.reload();
  }
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-slate-600">บันทึกรายการกิจกรรมการประมวลผลข้อมูลส่วนบุคคล (ม.39) ใช้แสดงต่อ สคส. เมื่อถูกขอตรวจ ระบบเตรียมรายการตามโมดูลของเว็บไว้ให้แล้ว ตรวจและแก้ให้ตรงกับการทำงานจริงของบริษัท</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => exportXlsx(`ROPA_${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: "ROPA", header: ROPA_COLS.map((c) => c[1]), numeric: [], body: list.rows.map((a) => ROPA_COLS.map(([k]) => (a[k] as string | null) ?? "")) }])}>ส่งออก Excel</Button>
          <Button onClick={() => setEdit({ activity: "" })}>+ เพิ่มกิจกรรม</Button>
        </div>
      </div>
      {list.loading ? <Loading /> : (
        <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
          <table className="w-full min-w-[80rem] text-left text-xs">
            <thead className="bg-slate-50 text-slate-600"><tr>{ROPA_COLS.map(([k, l]) => <th key={k} className="p-2">{l}</th>)}<th className="p-2" /></tr></thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {list.rows.map((a) => (
                <tr key={a.id}>
                  {ROPA_COLS.map(([k]) => <td key={k} className={cx("p-2", k === "activity" && "font-semibold text-navy-900")}>{(a[k] as string | null) ?? "-"}</td>)}
                  <td className="p-2 whitespace-nowrap"><button className="text-navy-700 underline" onClick={() => setEdit(a)}>แก้</button> · <button className="text-red-600 underline" onClick={() => remove(a)}>ลบ</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"} wide footer={<><Button variant="ghost" onClick={() => setEdit(null)}>ยกเลิก</Button><Button onClick={save}>บันทึก</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {ROPA_COLS.map(([k, l]) => (
              <Field key={k} label={l} required={k === "activity"}><Textarea rows={2} value={(edit[k] as string | null) ?? ""} onChange={(e) => setEdit((x) => ({ ...x!, [k]: e.target.value }))} /></Field>
            ))}
            {err && <div className="sm:col-span-2"><Alert>{err}</Alert></div>}
          </div>
        </Modal>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
function Settings() {
  const [s, setS] = useState<PrivacySettings | null>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => { loadPrivacy(true).then(setS); }, []);
  if (!s) return <Loading />;
  const set = <K extends keyof PrivacySettings>(k: K, v: PrivacySettings[K]) => setS({ ...s, [k]: v });
  async function save() {
    setBusy("save"); setMsg(null);
    try { await savePrivacy(s!); setMsg({ tone: "green", text: "บันทึกแล้ว หน้านโยบายอัปเดตทันที" }); } catch (e) { setMsg({ tone: "red", text: errorMessage(e) }); }
    setBusy("");
  }
  async function purge() {
    if (!confirm("ลบข้อความติดต่อที่ปิดแล้วเกินระยะเก็บ และบันทึกคุกกี้แบบไม่ระบุตัวตนที่หมดอายุ?")) return;
    setBusy("purge"); setMsg(null);
    const { data, error } = await supabase.rpc("pdpa_purge_expired");
    setBusy("");
    if (error) return setMsg({ tone: "red", text: errorMessage(error) });
    const d = data as { contact_messages: number; cookie_logs: number };
    setMsg({ tone: "green", text: `ลบข้อความติดต่อ ${d.contact_messages} รายการ และบันทึกคุกกี้ ${d.cookie_logs} รายการ` });
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <h3 className="font-semibold text-navy-900">ผู้ควบคุมข้อมูลและผู้ติดต่อ (แสดงในนโยบาย)</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="ชื่อนิติบุคคล (ผู้ควบคุมข้อมูล)" hint="ว่างไว้ = ใช้ชื่อบริษัทจากเนื้อหาเว็บ"><Input value={s.controller_name} onChange={(e) => set("controller_name", e.target.value)} placeholder="บริษัท ... จำกัด" /></Field></div>
          <div className="sm:col-span-2"><Field label="ที่อยู่"><Textarea rows={2} value={s.controller_address} onChange={(e) => set("controller_address", e.target.value)} /></Field></div>
          <Field label="เลขประจำตัวผู้เสียภาษีบริษัท"><Input value={s.controller_tax_id} onChange={(e) => set("controller_tax_id", e.target.value)} /></Field>
          <Field label="ชื่อ DPO / ผู้ประสานงานข้อมูลส่วนบุคคล"><Input value={s.dpo_name} onChange={(e) => set("dpo_name", e.target.value)} /></Field>
          <Field label="อีเมลติดต่อเรื่องข้อมูลส่วนบุคคล"><Input type="email" value={s.dpo_email} onChange={(e) => set("dpo_email", e.target.value)} placeholder="dpo@บริษัท.com" /></Field>
          <Field label="เบอร์โทร"><Input value={s.dpo_phone} onChange={(e) => set("dpo_phone", e.target.value)} /></Field>
          <Field label="ฉบับนโยบาย" hint="เปลี่ยนเลขเมื่อแก้นโยบายในสาระสำคัญ สมาชิกจะถูกขอให้กดรับทราบใหม่"><Input value={s.policy_version} onChange={(e) => set("policy_version", e.target.value)} /></Field>
          <Field label="วันที่มีผล"><Input type="date" value={s.effective_date} onChange={(e) => set("effective_date", e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label="ข้อความเพิ่มเติมท้ายนโยบายความเป็นส่วนตัว"><Textarea rows={3} value={s.extra_policy} onChange={(e) => set("extra_policy", e.target.value)} /></Field></div>
          <div className="sm:col-span-2"><Field label="ข้อความเพิ่มเติมท้ายข้อกำหนดการใช้งาน"><Textarea rows={3} value={s.terms_extra} onChange={(e) => set("terms_extra", e.target.value)} /></Field></div>
        </div>
        <div className="mt-4 flex gap-2"><Button onClick={save} loading={busy === "save"}>บันทึก</Button><Link to="/privacy" target="_blank" className="self-center text-sm text-navy-700 underline">ดูหน้านโยบาย</Link></div>
      </Card>
      <div className="space-y-6">
        <Card>
          <h3 className="font-semibold text-navy-900">ระยะเวลาเก็บและการล้างข้อมูลหมดอายุ</h3>
          <div className="mt-4 grid gap-4">
            <Field label="ข้อความติดต่อที่ปิดแล้ว เก็บกี่วัน"><Input type="number" min={30} value={s.retention_contact_days} onChange={(e) => set("retention_contact_days", Number(e.target.value) || DEFAULT_PRIVACY.retention_contact_days)} /></Field>
            <Field label="บันทึกคุกกี้แบบไม่ระบุตัวตน เก็บกี่วัน"><Input type="number" min={30} value={s.retention_cookie_log_days} onChange={(e) => set("retention_cookie_log_days", Number(e.target.value) || DEFAULT_PRIVACY.retention_cookie_log_days)} /></Field>
            <p className="text-xs text-slate-500">กดบันทึกก่อน แล้วกดล้างข้อมูล แนะนำให้ทำเดือนละครั้ง</p>
            <Button variant="secondary" onClick={purge} loading={busy === "purge"}>ล้างข้อมูลที่หมดอายุตอนนี้</Button>
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold text-navy-900">สิ่งที่บริษัทต้องทำนอกระบบ</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>แต่งตั้ง DPO หากเข้าเงื่อนไข ม.41 และแจ้งชื่อ/ช่องทางติดต่อต่อ สคส.</li>
            <li>ทำข้อตกลงการประมวลผลข้อมูล (DPA) กับ Supabase, Netlify และผู้ให้บริการอีเมล</li>
            <li>อบรมพนักงานเรื่อง PDPA และทบทวนสิทธิ์ผู้ใช้ทุก 6 เดือน</li>
            <li>ให้ที่ปรึกษากฎหมายตรวจนโยบายฉบับนี้ก่อนประกาศใช้</li>
          </ul>
        </Card>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </div>
    </div>
  );
}
