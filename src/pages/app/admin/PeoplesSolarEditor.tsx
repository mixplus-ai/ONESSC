// Admin editor for the public "โซลาร์ภาคประชาชน" page (/peoples-solar), stored in site_settings.peoples_solar.
import { useEffect, useState } from "react";
import { ImageUpload } from "../../../components/ImageUpload";
import { Alert, Button, Card, Field, Input, Textarea } from "../../../components/ui";
import { useAuth } from "../../../lib/auth";
import { DEFAULT_PEOPLES_SOLAR, loadPeoplesSolar, savePeoplesSolar, type PeoplesSolar, type PsBrand, type PsFaq } from "../../../lib/peoplesSolar";
import { errorMessage } from "../../../lib/supabase";

export function PeoplesSolarEditor() {
  const { session } = useAuth();
  const [g, setG] = useState<PeoplesSolar>(DEFAULT_PEOPLES_SOLAR);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  useEffect(() => { loadPeoplesSolar(true).then((x) => setG(structuredClone(x))); }, []);

  const up = (fn: (p: PeoplesSolar) => PeoplesSolar) => { setG(fn); setDirty(true); };
  const setBrand = (i: number, patch: Partial<PsBrand>) => up((p) => ({ ...p, brands: p.brands.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const setFaq = (i: number, patch: Partial<PsFaq>) => up((p) => ({ ...p, faqs: p.faqs.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; [b[i], b[i + d]] = [b[i + d], b[i]]; return b; };

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await savePeoplesSolar(g, session?.user.id);
      setDirty(false);
      setMsg({ tone: "green", text: "บันทึกแล้ว หน้าโซลาร์ภาคประชาชนอัปเดตทันที" });
    } catch (e) {
      setMsg({ tone: "red", text: errorMessage(e) });
    }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">หน้า <a href="/peoples-solar" target="_blank" rel="noreferrer" className="font-semibold text-navy-700 underline">/peoples-solar</a> อยู่ในเมนูเว็บ (ซ่อน/ย้ายได้ที่แท็บ "เมนูและหน้าเว็บ")</p>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-sm text-amber-600">ยังไม่ได้บันทึก</span>}
          <Button onClick={save} loading={busy}>บันทึกหน้าโซลาร์ภาคประชาชน</Button>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Card>
        <h3 className="mb-4 font-semibold text-navy-900">ภาพหลักและข้อความ</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="รูปพื้นหลังด้านบน (บ้านติดโซลาร์)" hint="ภาพจะอยู่ด้านขวา ด้านซ้ายมีสีเขียวทับเพื่อให้อ่านตัวหนังสือได้ ไม่ใส่ = พื้นสีเขียว">
            <ImageUpload folder="peoples-solar" value={g.hero_image} size={{ w: 1920, h: 900, note: "แนวนอน บ้านอยู่ทางขวา" }} onChange={(v) => up((p) => ({ ...p, hero_image: v }))} />
          </Field>
          <div className="grid gap-4">
            <Field label="ข้อความเหนือหัวข้อ"><Input value={g.updated_label} onChange={(e) => up((p) => ({ ...p, updated_label: e.target.value }))} /></Field>
            <Field label="ปุ่ม สอบถาม / ติดต่อฝ่ายขาย ไปที่" hint="เว้นว่าง = LINE OA ในข้อมูลบริษัท"><Input value={g.contact_url} placeholder="https://line.me/R/ti/p/@siamsolar" onChange={(e) => up((p) => ({ ...p, contact_url: e.target.value }))} /></Field>
            <Field label="ข้อความวันที่ตรวจสอบข้อมูล (ท้ายคำถามที่พบบ่อย)"><Input value={g.checked_label} onChange={(e) => up((p) => ({ ...p, checked_label: e.target.value }))} /></Field>
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-semibold text-navy-900">โปรโมชั่นแต่ละแบรนด์</h3>
          <Button variant="secondary" onClick={() => up((p) => ({ ...p, brands: [...p.brands, { name: "แบรนด์ใหม่", color: "#075b40", image_url: "", link: "" }] }))}>+ เพิ่มแบรนด์</Button>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {g.brands.map((b, i) => (
            <div key={i} className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold text-navy-900">แบรนด์ที่ {i + 1}</span>
                <span className="flex gap-3 text-sm">
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => up((p) => ({ ...p, brands: move(p.brands, i, -1) }))}>↑</button>
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === g.brands.length - 1} onClick={() => up((p) => ({ ...p, brands: move(p.brands, i, 1) }))}>↓</button>
                  <button type="button" className="text-red-600 hover:underline" onClick={() => up((p) => ({ ...p, brands: p.brands.filter((_, j) => j !== i) }))}>ลบ</button>
                </span>
              </div>
              <div className="grid gap-3">
                <div className="grid grid-cols-[1fr_6rem] gap-3">
                  <Field label="ชื่อแบรนด์"><Input value={b.name} onChange={(e) => setBrand(i, { name: e.target.value })} /></Field>
                  <Field label="สีการ์ด"><input type="color" value={b.color} onChange={(e) => setBrand(i, { color: e.target.value })} className="h-10 w-full cursor-pointer rounded-lg border border-slate-300 bg-white p-1" /></Field>
                </div>
                <Field label="รูปโปรโมชั่น" hint="ไม่ใส่ = การ์ดสีพร้อมชื่อแบรนด์">
                  <ImageUpload folder="peoples-solar" value={b.image_url} size={{ w: 1600, h: 900, note: "แนวนอน 16:9" }} onChange={(v) => setBrand(i, { image_url: v })} />
                </Field>
                <Field label="ปุ่ม สอบถาม ไปที่ (ไม่บังคับ)" hint="เช่น /promotions หรือลิงก์ LINE ของแบรนด์ เว้นว่าง = ลิงก์ติดต่อด้านบน"><Input value={b.link} onChange={(e) => setBrand(i, { link: e.target.value })} /></Field>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="mb-4 font-semibold text-navy-900">เครดิตลูกค้า SSC</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="วงเงินเครดิต (บาท / บริษัท)"><Input value={g.credit_amount} onChange={(e) => up((p) => ({ ...p, credit_amount: e.target.value }))} /></Field>
          <Field label="ระยะเวลาเครดิต"><Input value={g.credit_term} onChange={(e) => up((p) => ({ ...p, credit_term: e.target.value }))} /></Field>
        </div>
      </Card>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-semibold text-navy-900">คำถามที่พบบ่อย</h3>
          <Button variant="secondary" onClick={() => up((p) => ({ ...p, faqs: [...p.faqs, { q: "", a: "" }] }))}>+ เพิ่มคำถาม</Button>
        </div>
        <div className="space-y-3">
          {g.faqs.map((f, i) => (
            <div key={i} className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold text-navy-900">ข้อ {i + 1}</span>
                <span className="flex gap-3 text-sm">
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => up((p) => ({ ...p, faqs: move(p.faqs, i, -1) }))}>↑</button>
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === g.faqs.length - 1} onClick={() => up((p) => ({ ...p, faqs: move(p.faqs, i, 1) }))}>↓</button>
                  <button type="button" className="text-red-600 hover:underline" onClick={() => up((p) => ({ ...p, faqs: p.faqs.filter((_, j) => j !== i) }))}>ลบ</button>
                </span>
              </div>
              <div className="grid gap-3">
                <Input value={f.q} placeholder="คำถาม" onChange={(e) => setFaq(i, { q: e.target.value })} />
                <Textarea rows={2} value={f.a} placeholder="คำตอบ" onChange={(e) => setFaq(i, { a: e.target.value })} />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
