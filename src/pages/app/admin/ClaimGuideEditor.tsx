// Admin editor for the customer "วิธีการเคลมสินค้า" page (/claims/how-to), stored in site_settings.claim_guide.
import { useEffect, useState } from "react";
import { ImageUpload } from "../../../components/ImageUpload";
import { Alert, Button, Card, Field, Input, Select, Textarea, cx } from "../../../components/ui";
import { useAuth } from "../../../lib/auth";
import { PRODUCT_TYPES, type ProductType } from "../../../lib/claims";
import { DEFAULT_CLAIM_GUIDE, STEP_ICONS, loadClaimGuide, saveClaimGuide, type ClaimGuide, type GuideType, type StepIcon } from "../../../lib/claimGuide";
import { errorMessage } from "../../../lib/supabase";

const lines = (a: string[]) => a.join("\n");
const toArr = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

export function ClaimGuideEditor() {
  const { session } = useAuth();
  const [g, setG] = useState<ClaimGuide>(DEFAULT_CLAIM_GUIDE);
  const [type, setType] = useState<ProductType>("inverter");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  useEffect(() => { loadClaimGuide(true).then((x) => setG(structuredClone(x))); }, []);

  const up = (fn: (p: ClaimGuide) => ClaimGuide) => { setG(fn); setDirty(true); };
  const setType_ = (patch: Partial<GuideType>) => up((p) => ({ ...p, types: p.types.map((t) => (t.key === type ? { ...t, ...patch } : t)) }));
  const t = g.types.find((x) => x.key === type)!;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await saveClaimGuide(g, session?.user.id);
      setDirty(false);
      setMsg({ tone: "green", text: "บันทึกแล้ว หน้าวิธีการเคลมอัปเดตทันที" });
    } catch (e) {
      setMsg({ tone: "red", text: errorMessage(e) });
    }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">หน้า <a href="/claims/how-to" target="_blank" rel="noreferrer" className="font-semibold text-navy-700 underline">/claims/how-to</a> ลูกค้าเปิดได้จากปุ่ม "วิธีการเคลมสินค้า" ในหน้าแจ้งเคลมและในแบบฟอร์มแจ้งเคลม</p>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-sm text-amber-600">ยังไม่ได้บันทึก</span>}
          <Button onClick={save} loading={busy}>บันทึกวิธีการเคลม</Button>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Card>
        <h3 className="mb-4 font-semibold text-navy-900">ข้อความนำและวิดีโอ</h3>
        <div className="grid gap-4">
          <Field label="ข้อความนำ"><Textarea rows={2} value={g.intro} onChange={(e) => up((p) => ({ ...p, intro: e.target.value }))} /></Field>
          <Field label="ลิงก์วิดีโอสอนเคลม (ไม่บังคับ)" hint="YouTube หรือ Vimeo จะแสดงใต้หัวข้อ"><Input value={g.video_url} placeholder="https://www.youtube.com/watch?v=..." onChange={(e) => up((p) => ({ ...p, video_url: e.target.value }))} /></Field>
          <Field label="ข้อความท้ายหน้า"><Input value={g.footer_note} onChange={(e) => up((p) => ({ ...p, footer_note: e.target.value }))} /></Field>
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 font-semibold text-navy-900">ขั้นตอนการเคลม</h3>
        <div className="space-y-4">
          {g.steps.map((s, i) => (
            <div key={i} className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-navy-900">ขั้นตอนที่ {i + 1}</span>
                <span className="flex gap-3 text-sm">
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => up((p) => { const a = [...p.steps]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return { ...p, steps: a }; })}>↑</button>
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === g.steps.length - 1} onClick={() => up((p) => { const a = [...p.steps]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return { ...p, steps: a }; })}>↓</button>
                  <button type="button" className="text-red-600 hover:underline" onClick={() => up((p) => ({ ...p, steps: p.steps.filter((_, j) => j !== i) }))}>ลบ</button>
                </span>
              </div>
              <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
                <div className="grid gap-3">
                  <Field label="ไอคอนใน Timeline"><Select value={s.icon ?? DEFAULT_CLAIM_GUIDE.steps[i]?.icon ?? "check"} onChange={(e) => up((p) => ({ ...p, steps: p.steps.map((x, j) => (j === i ? { ...x, icon: e.target.value as StepIcon } : x)) }))}>{STEP_ICONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</Select></Field>
                  <Field label="หัวข้อ"><Input value={s.title} onChange={(e) => up((p) => ({ ...p, steps: p.steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) }))} /></Field>
                  <Field label="คำอธิบาย"><Textarea rows={2} value={s.text} onChange={(e) => up((p) => ({ ...p, steps: p.steps.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) }))} /></Field>
                </div>
                <Field label="รูปในวงกลม Timeline (ไม่บังคับ)" hint="ใส่รูปแทนไอคอน ใช้รูปสี่เหลี่ยมจัตุรัส จะแสดงเป็นวงกลม">
                  <ImageUpload folder="claim-guide" value={s.image_url} size={{ w: 400, h: 400 }} onChange={(v) => up((p) => ({ ...p, steps: p.steps.map((x, j) => (j === i ? { ...x, image_url: v } : x)) }))} />
                </Field>
              </div>
            </div>
          ))}
          <button type="button" className="text-sm font-semibold text-navy-700 hover:underline" onClick={() => up((p) => ({ ...p, steps: [...p.steps, { title: "", text: "", image_url: "", icon: "check" }] }))}>+ เพิ่มขั้นตอน</button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 font-semibold text-navy-900">สิ่งที่ต้องเตรียมก่อนแจ้งเคลม</h3>
        <Field label="บรรทัดละ 1 ข้อ"><Textarea rows={7} value={lines(g.prepare)} onChange={(e) => up((p) => ({ ...p, prepare: toArr(e.target.value) }))} /></Field>
      </Card>

      <Card>
        <h3 className="font-semibold text-navy-900">การตรวจสอบและรูปตัวอย่าง แยกตามประเภทสินค้า</h3>
        <p className="mb-4 text-sm text-slate-500">อัปโหลดรูปตัวอย่างจริงของแต่ละประเภท ช่องที่ยังไม่มีรูป ลูกค้าจะเห็นกรอบ "รูปที่ต้องถ่าย" พร้อมคำอธิบาย</p>
        <div className="mb-5 flex flex-wrap gap-2">
          {PRODUCT_TYPES.map((x) => (
            <button key={x.key} type="button" onClick={() => setType(x.key)}
              className={cx("rounded-xl px-4 py-2 text-sm font-semibold ring-1", type === x.key ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-navy-300")}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="ตรวจสอบเบื้องต้น (บรรทัดละ 1 ข้อ)"><Textarea rows={7} value={lines(t.checks)} onChange={(e) => setType_({ checks: toArr(e.target.value) })} /></Field>
          <Field label="ข้อมูลที่ต้องกรอก (บรรทัดละ 1 ข้อ)"><Textarea rows={7} value={lines(t.info)} onChange={(e) => setType_({ info: toArr(e.target.value) })} /></Field>
          <div className="lg:col-span-2"><Field label="ลิงก์คลิปวิธีลงทะเบียน / แจ้งเคลมของประเภทนี้" hint="YouTube หรือ Vimeo จะเล่นในหน้าเลย ลิงก์อื่น (เช่น Google Drive, Facebook) จะเป็นปุ่มเปิดคลิป"><Input value={t.video_url} placeholder="https://www.youtube.com/watch?v=..." onChange={(e) => setType_({ video_url: e.target.value })} /></Field></div>
          <div className="lg:col-span-2"><Field label="ข้อควรระวัง (ไม่บังคับ)" hint="แสดงเป็นกรอบสีเหลือง"><Input value={t.note} onChange={(e) => setType_({ note: e.target.value })} /></Field></div>
        </div>
        <p className="mb-2 mt-5 text-sm font-medium text-slate-700">รูปที่ต้องถ่าย / รูปตัวอย่าง</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.photos.map((ph, i) => (
            <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-navy-900">รูปที่ {i + 1}</span>
                <button type="button" className="text-red-600 hover:underline" onClick={() => setType_({ photos: t.photos.filter((_, j) => j !== i) })}>ลบ</button>
              </div>
              <ImageUpload folder="claim-guide" value={ph.image_url} size={{ w: 1200, h: 900, note: "แนวนอน 4:3" }} onChange={(v) => setType_({ photos: t.photos.map((x, j) => (j === i ? { ...x, image_url: v } : x)) })} />
              <Input value={ph.caption} placeholder="คำอธิบายรูป เช่น ป้าย S/N ข้างเครื่อง" onChange={(e) => setType_({ photos: t.photos.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)) })} />
            </div>
          ))}
        </div>
        <button type="button" className="mt-3 text-sm font-semibold text-navy-700 hover:underline" onClick={() => setType_({ photos: [...t.photos, { caption: "", image_url: "" }] })}>+ เพิ่มรูป</button>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => { if (confirm("คืนค่าเริ่มต้นของประเภทนี้? (รูปที่อัปโหลดจะหายจากประเภทนี้)")) setType_(structuredClone(DEFAULT_CLAIM_GUIDE.types.find((x) => x.key === type)!)); }}>คืนค่าเริ่มต้นของประเภทนี้</button>
        </div>
      </Card>
    </div>
  );
}
