import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card, Field, Select, Textarea } from "../ui";
import { useAuth } from "../../lib/auth";
import { errorMessage, supabase } from "../../lib/supabase";
import { openCookieSettings } from "../../lib/consent";
import { CONSENT_PURPOSE, CONSENT_SOURCE, REQUEST_KIND, REQUEST_STATUS, usePrivacySettings } from "../../lib/privacy";
import { Switch } from "./CookieBanner";

interface Req { id: string; kind: string; status: string; reason: string | null; details: string | null; admin_note: string | null; created_at: string; due_at: string | null; handled_at: string | null }
interface ConsentRow { id: string; purpose: string; granted: boolean; source: string; policy_version: string | null; created_at: string }

const fmt = (d: string) => new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });

/** "ข้อมูลส่วนบุคคลของฉัน": download, consents, rights requests (PDPA ม.19, 30–36). */
export function PrivacyCenter() {
  const { profile, session, refresh } = useAuth();
  const privacy = usePrivacySettings();
  const uid = session?.user.id ?? "";
  const [reqs, setReqs] = useState<Req[]>([]);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [kind, setKind] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [showLog, setShowLog] = useState(false);

  const load = () => {
    supabase.from("account_requests").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => setReqs((data ?? []) as Req[]));
    supabase.from("consent_records").select("id, purpose, granted, source, policy_version, created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setConsents((data ?? []) as ConsentRow[]));
  };
  useEffect(() => { if (uid) load(); }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (location.hash === "#privacy") document.getElementById("privacy")?.scrollIntoView({ behavior: "smooth" }); }, []);
  if (!profile) return null;

  const open = reqs.filter((r) => r.status === "pending" || r.status === "in_progress");
  const needsNotice = !profile.pdpa_consent_at || (profile.privacy_version ?? "") !== privacy.policy_version;

  async function download() {
    setBusy("dl"); setMsg(null);
    const { data, error } = await supabase.rpc("export_my_data");
    setBusy("");
    if (error) return setMsg({ tone: "red", text: errorMessage(error) });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `my-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function setMarketing(on: boolean) {
    setBusy("mkt"); setMsg(null);
    const { error } = await supabase.from("profiles").update({ marketing_consent: on, privacy_version: profile!.privacy_version ?? privacy.policy_version }).eq("id", uid);
    setBusy("");
    if (error) return setMsg({ tone: "red", text: errorMessage(error) });
    await refresh(); load();
    setMsg({ tone: "green", text: on ? "บันทึกความยินยอมรับข่าวสารแล้ว" : "ถอนความยินยอมรับข่าวสารแล้ว มีผลทันที" });
  }

  async function acknowledge() {
    setBusy("ack"); setMsg(null);
    const { error } = await supabase.from("profiles").update({ pdpa_consent_at: profile!.pdpa_consent_at ?? new Date().toISOString(), privacy_version: privacy.policy_version }).eq("id", uid);
    if (!error && profile!.pdpa_consent_at) {
      // re-acknowledging a new version: the trigger only logs the first time, so log this one here
      await supabase.from("consent_records").insert({ user_id: uid, purpose: "privacy_notice", granted: true, policy_version: privacy.policy_version, source: "profile", user_agent: navigator.userAgent.slice(0, 500) });
    }
    setBusy("");
    if (error) return setMsg({ tone: "red", text: errorMessage(error) });
    await refresh(); load();
  }

  async function send() {
    if (!kind) return;
    setBusy("req"); setMsg(null);
    const { error } = await supabase.from("account_requests").insert({ user_id: uid, kind, details: details.trim() || null, reason: kind === "delete" ? details.trim() || null : null });
    setBusy("");
    if (error) return setMsg({ tone: "red", text: /account_requests_one_open|duplicate/.test(error.message) ? "มีคำขอประเภทนี้ที่ยังรอดำเนินการอยู่แล้ว" : errorMessage(error) });
    setKind(""); setDetails(""); load();
    setMsg({ tone: "green", text: "ส่งคำขอแล้ว เจ้าหน้าที่จะดำเนินการภายใน 30 วัน" });
  }

  async function cancel(r: Req) {
    setBusy("undo");
    const { error } = await supabase.from("account_requests").delete().eq("id", r.id);
    setBusy("");
    if (error) return setMsg({ tone: "red", text: errorMessage(error) });
    load();
  }

  return (
    <Card className="mt-6">
      <div id="privacy" className="scroll-mt-20" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-navy-900">ข้อมูลส่วนบุคคลของฉัน (PDPA)</h3>
          <p className="mt-1 text-sm text-slate-500">ดาวน์โหลดข้อมูล จัดการความยินยอม และใช้สิทธิ์ตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 · <Link to="/privacy" className="underline">อ่านนโยบาย</Link></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={download} loading={busy === "dl"}>ดาวน์โหลดข้อมูลของฉัน (JSON)</Button>
          <Button variant="ghost" onClick={openCookieSettings}>ตั้งค่าคุกกี้</Button>
        </div>
      </div>

      {needsNotice && (
        <div className="mt-4"><Alert tone="amber">
          นโยบายความเป็นส่วนตัวมีฉบับใหม่ (ฉบับที่ {privacy.policy_version}) กรุณา <Link to="/privacy" target="_blank" className="font-semibold underline">อ่าน</Link> แล้วกด{" "}
          <button type="button" className="font-semibold underline" onClick={acknowledge} disabled={busy === "ack"}>รับทราบ</button>
        </Alert></div>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-navy-900">ความยินยอม</p>
          <div className="flex items-start justify-between gap-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <div className="text-sm">
              <p className="font-medium text-navy-900">รับข่าวสาร โปรโมชัน และกิจกรรม</p>
              <p className="text-slate-500">{profile.marketing_consent ? `ยินยอมเมื่อ ${profile.marketing_consent_at ? fmt(profile.marketing_consent_at) : "-"}` : "ไม่ได้ยินยอม"} · ถอนได้ทุกเมื่อ</p>
            </div>
            <Switch on={Boolean(profile.marketing_consent)} disabled={busy === "mkt"} label="รับข่าวสารการตลาด" onChange={setMarketing} />
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
            <p className="font-medium text-navy-900">นโยบายความเป็นส่วนตัว</p>
            <p className="text-slate-500">{profile.pdpa_consent_at ? `รับทราบเมื่อ ${fmt(profile.pdpa_consent_at)}${profile.privacy_version ? ` (ฉบับที่ ${profile.privacy_version})` : ""}` : "ยังไม่ได้รับทราบ"}</p>
          </div>
          <button type="button" className="text-sm font-medium text-navy-700 underline" onClick={() => setShowLog((v) => !v)}>{showLog ? "ซ่อน" : "ดู"}ประวัติความยินยอม ({consents.length})</button>
          {showLog && (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl text-sm ring-1 ring-slate-200">
              {consents.map((c) => (
                <li key={c.id} className="flex justify-between gap-3 px-3 py-2">
                  <span>{CONSENT_PURPOSE[c.purpose] ?? c.purpose} · <b className={c.granted ? "text-green-700" : "text-red-600"}>{c.granted ? "ยินยอม" : "ไม่ยินยอม/ถอน"}</b></span>
                  <span className="shrink-0 text-xs text-slate-500">{CONSENT_SOURCE[c.source] ?? c.source} · {fmt(c.created_at)}</span>
                </li>
              ))}
              {!consents.length && <li className="px-3 py-2 text-slate-500">ยังไม่มีบันทึก</li>}
            </ul>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-navy-900">ใช้สิทธิ์ของเจ้าของข้อมูล</p>
          <Field label="ต้องการ">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">เลือกคำขอ…</option>
              {Object.entries(REQUEST_KIND).map(([k, v]) => <option key={k} value={k} disabled={open.some((r) => r.kind === k)}>{v.label}{open.some((r) => r.kind === k) ? " (รอดำเนินการ)" : ""}</option>)}
            </Select>
          </Field>
          {kind && <p className="text-sm text-slate-500">{REQUEST_KIND[kind].text}</p>}
          {kind === "delete" && <Alert tone="amber">เมื่อดำเนินการแล้วจะเข้าสู่ระบบไม่ได้อีก แต้มสะสมที่เหลือจะหมดไป ข้อมูลที่กฎหมายบังคับให้เก็บ (เอกสารภาษี ประวัติรับประกัน) จะเก็บต่อแบบไม่แสดงชื่อจนครบกำหนด</Alert>}
          {kind && (
            <>
              <Field label="รายละเอียด (ไม่บังคับ)"><Textarea rows={3} value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} placeholder={kind === "rectify" ? "ข้อมูลไหนไม่ถูกต้อง และที่ถูกต้องคืออะไร" : "เหตุผลหรือรายละเอียดเพิ่มเติม"} /></Field>
              <Button variant={kind === "delete" ? "danger" : "primary"} onClick={send} loading={busy === "req"}>ส่งคำขอ</Button>
            </>
          )}
          {reqs.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl text-sm ring-1 ring-slate-200">
              {reqs.map((r) => (
                <li key={r.id} className="space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-navy-900">{REQUEST_KIND[r.kind]?.label ?? r.kind}</span>
                    <Badge tone={REQUEST_STATUS[r.status]?.tone ?? "slate"}>{REQUEST_STATUS[r.status]?.label ?? r.status}</Badge>
                  </div>
                  <p className="text-xs text-slate-500">ส่งเมื่อ {fmt(r.created_at)}{r.due_at && (r.status === "pending" || r.status === "in_progress") ? ` · กำหนดตอบภายใน ${new Date(r.due_at).toLocaleDateString("th-TH")}` : ""}</p>
                  {r.admin_note && <p className="text-slate-600">ผลการดำเนินการ: {r.admin_note}</p>}
                  {r.status === "pending" && <button type="button" className="text-xs font-semibold text-red-600 underline" onClick={() => cancel(r)} disabled={busy === "undo"}>ยกเลิกคำขอ</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {msg && <div className="mt-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
    </Card>
  );
}
