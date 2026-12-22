// Admin editor for the public "โซลาร์ภาคประชาชน" page (/peoples-solar), stored in site_settings.peoples_solar.
// Every text, list and image on the page is edited here, one card per page section.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ImageUpload } from "../../../components/ImageUpload";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "../../../components/ui";
import { useAuth } from "../../../lib/auth";
import { useSiteSettings } from "../../../lib/content";
import { BUILTIN_PAGES } from "../../../lib/nav";
import { errorMessage, supabase, supabaseConfigured } from "../../../lib/supabase";
import { DEFAULT_PEOPLES_SOLAR, PS_BRAND_DESC, loadPeoplesSolar, savePeoplesSolar, type PeoplesSolar, type PsBrand } from "../../../lib/peoplesSolar";

type StrKey = { [K in keyof PeoplesSolar]: PeoplesSolar[K] extends string ? K : never }[keyof PeoplesSolar];
type ListKey = { [K in keyof PeoplesSolar]: PeoplesSolar[K] extends string[] ? K : never }[keyof PeoplesSolar];
type ObjListKey = "facts" | "faqs" | "steps" | "more" | "cost_rows" | "deadlines" | "utilities" | "sources";
type Col = { key: string; label: string; long?: boolean };

const lines = (a: string[]) => a.join("\n");
const toArr = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; [b[i], b[i + d]] = [b[i + d], b[i]]; return b; };

function Section({ title, children, hint }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card>
      <h3 className="font-semibold text-navy-900">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      <div className="mt-4 grid gap-4">{children}</div>
    </Card>
  );
}

type LinkOpt = { value: string; label: string };
type LinkGroup = { label: string; opts: LinkOpt[] };
const ANCHORS: LinkOpt[] = [
  { value: "#register", label: "ส่วนลงทะเบียนกับการไฟฟ้า" },
  { value: "#ssc-credit", label: "ส่วนเครดิตลูกค้า SSC" },
  { value: "#eligibility", label: "ส่วนตรวจสอบสิทธิ" },
  { value: "#steps", label: "ส่วนวิธีเข้าร่วม" },
  { value: "#faq", label: "ส่วนคำถามที่พบบ่อย" },
];
const OTHER = "__other__";

/** Pages a button can go to: site pages, pages added by Admin, products by brand, packages, products, sections of this page. */
function useLinkGroups(): LinkGroup[] {
  const s = useSiteSettings();
  const [brands, setBrands] = useState<{ slug: string; name: string }[]>([]);
  const [packages, setPackages] = useState<{ slug: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ slug: string; name: string }[]>([]);
  useEffect(() => {
    if (!supabaseConfigured) return;
    supabase.from("brands").select("slug, name").order("name").then(({ data }) => setBrands((data ?? []).filter((b) => b.slug)));
    supabase.from("packages").select("slug, name").eq("is_published", true).order("name").then(({ data }) => setPackages((data ?? []).filter((p) => p.slug)));
    supabase.from("products").select("slug, name").eq("is_published", true).order("name").limit(1000).then(({ data }) => setProducts((data ?? []).filter((p) => p.slug)));
  }, []);
  return useMemo(() => [
    { label: "หน้าเว็บ", opts: BUILTIN_PAGES.filter((p) => p.to !== "/peoples-solar").map((p) => ({ value: p.to, label: p.label })) },
    { label: "หน้าที่สร้างเอง", opts: (s.custom_pages?.list ?? []).map((p) => ({ value: `/${p.slug}`, label: p.title || p.slug })) },
    { label: "สินค้าตามแบรนด์", opts: brands.map((b) => ({ value: `/products?brand=${encodeURIComponent(b.slug)}`, label: `สินค้า ${b.name}` })) },
    { label: "แพ็กเกจ", opts: packages.map((p) => ({ value: `/packages/${p.slug}`, label: p.name })) },
    { label: "สินค้า", opts: products.map((p) => ({ value: `/products/${p.slug}`, label: p.name })) },
    { label: "ส่วนในหน้านี้", opts: ANCHORS },
  ].filter((g) => g.opts.length), [s.custom_pages, brands, packages, products]);
}

/** Choose a page from the list, or pick "ลิงก์อื่น" and type any link. */
function LinkPicker({ value, onChange, groups, blankLabel }: { value: string; onChange: (v: string) => void; groups: LinkGroup[]; blankLabel: string }) {
  const known = groups.some((g) => g.opts.some((o) => o.value === value));
  const [other, setOther] = useState(!!value && !known);
  useEffect(() => { if (value && !known) setOther(true); }, [value, known]);
  const sel = other ? OTHER : value;
  return (
    <div className="grid gap-2">
      <Select value={sel} onChange={(e) => {
        const v = e.target.value;
        if (v === OTHER) { setOther(true); return; }
        setOther(false);
        onChange(v);
      }}>
        <option value="">{blankLabel}</option>
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </optgroup>
        ))}
        <option value={OTHER}>ลิงก์อื่น (พิมพ์เอง)…</option>
      </Select>
      {other && <Input value={value} placeholder="เช่น https://line.me/... หรือ /promotions" onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

export function PeoplesSolarEditor() {
  const { session } = useAuth();
  const [g, setG] = useState<PeoplesSolar>(DEFAULT_PEOPLES_SOLAR);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  useEffect(() => { loadPeoplesSolar(true).then((x) => setG(structuredClone(x))); }, []);

  const up = (fn: (p: PeoplesSolar) => PeoplesSolar) => { setG(fn); setDirty(true); };
  const groups = useLinkGroups();
  const setBrand = (i: number, patch: Partial<PsBrand>) => up((p) => ({ ...p, brands: p.brands.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));

  /** One-line or multi-line text field bound to a string key. */
  const T = (k: StrKey, label: string, opt: { long?: boolean; hint?: string; placeholder?: string } = {}) => (
    <Field label={label} hint={opt.hint}>
      {opt.long
        ? <Textarea rows={2} value={g[k]} onChange={(e) => up((p) => ({ ...p, [k]: e.target.value }))} />
        : <Input value={g[k]} placeholder={opt.placeholder} onChange={(e) => up((p) => ({ ...p, [k]: e.target.value }))} />}
    </Field>
  );
  /** List of short texts, one per line. */
  const L = (k: ListKey, label: string) => (
    <Field label={label} hint="หนึ่งบรรทัดต่อหนึ่งข้อ">
      <Textarea rows={Math.max(4, g[k].length + 1)} value={lines(g[k])} onChange={(e) => up((p) => ({ ...p, [k]: toArr(e.target.value) }))} />
    </Field>
  );
  /** List of objects with add / reorder / delete. */
  const O = (k: ObjListKey, label: string, cols: Col[], itemName: string) => {
    const list = g[k] as unknown as Record<string, string>[];
    const set = (next: Record<string, string>[]) => up((p) => ({ ...p, [k]: next }));
    return (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">{label}</span>
          <Button variant="secondary" onClick={() => set([...list, Object.fromEntries(cols.map((c) => [c.key, ""]))])}>+ เพิ่ม{itemName}</Button>
        </div>
        <div className="space-y-2">
          {list.map((row, i) => (
            <div key={i} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-semibold text-navy-900">{itemName} {i + 1}</span>
                <span className="flex gap-3">
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => set(move(list, i, -1))}>↑</button>
                  <button type="button" className="text-slate-500 disabled:opacity-30" disabled={i === list.length - 1} onClick={() => set(move(list, i, 1))}>↓</button>
                  <button type="button" className="text-red-600 hover:underline" onClick={() => set(list.filter((_, j) => j !== i))}>ลบ</button>
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {cols.map((c) => {
                  const on = (v: string) => set(list.map((r, j) => (j === i ? { ...r, [c.key]: v } : r)));
                  return (
                    <label key={c.key} className={c.long ? "sm:col-span-2" : ""}>
                      <span className="mb-1 block text-xs text-slate-500">{c.label}</span>
                      {c.long ? <Textarea rows={2} value={row[c.key] ?? ""} onChange={(e) => on(e.target.value)} /> : <Input value={row[c.key] ?? ""} onChange={(e) => on(e.target.value)} />}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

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
        <p className="text-sm text-slate-600">หน้า <a href="/peoples-solar" target="_blank" rel="noreferrer" className="font-semibold text-navy-700 underline">/peoples-solar</a> แก้ได้ทุกข้อความ (ซ่อน/ย้ายในเมนูที่แท็บ "เมนูและหน้าเว็บ") · ขึ้นบรรทัดใหม่ในหัวข้อได้ด้วย Enter</p>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-sm text-amber-600">ยังไม่ได้บันทึก</span>}
          <Button variant="ghost" onClick={() => { if (confirm("คืนค่าข้อความทั้งหมดเป็นค่าเริ่มต้น? (รูปที่อัปโหลดจะถูกล้างด้วย ยังไม่บันทึกจนกด บันทึก)")) up(() => structuredClone(DEFAULT_PEOPLES_SOLAR)); }}>คืนค่าเริ่มต้น</Button>
          <Button onClick={save} loading={busy}>บันทึกหน้าโซลาร์ภาคประชาชน</Button>
        </div>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Section title="1. ภาพหลักด้านบน">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="รูปพื้นหลัง (บ้านติดโซลาร์)" hint="ภาพอยู่ด้านขวา ด้านซ้ายมีสีเขียวทับเพื่อให้อ่านตัวหนังสือได้ ไม่ใส่ = พื้นสีเขียว">
            <ImageUpload folder="peoples-solar" value={g.hero_image} size={{ w: 1920, h: 900, note: "แนวนอน บ้านอยู่ทางขวา" }} onChange={(v) => up((p) => ({ ...p, hero_image: v }))} />
          </Field>
          <div className="grid gap-4">
            {T("updated_label", "ข้อความเล็กเหนือหัวข้อ")}
            {T("hero_title", "หัวข้อ", { long: true })}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          {T("hero_amount", "ตัวเลขใหญ่")}
          {T("hero_unit", "หน่วย")}
        </div>
        {T("hero_text", "คำอธิบาย", { long: true })}
        <div className="grid gap-4 sm:grid-cols-2">
          {T("hero_btn_register", "ปุ่มที่ 1 (ไปส่วนลงทะเบียน)")}
          {T("hero_btn_promo", "ปุ่มที่ 2 (ไปส่วนโปรโมชั่น)", { hint: "{n} = จำนวนแบรนด์" })}
        </div>
        {T("hero_note", "หมายเหตุใต้ปุ่ม")}
        {O("facts", "แถบตัวเลขสำคัญใต้ภาพ", [{ key: "value", label: "ตัวเลข / ข้อความใหญ่" }, { key: "label", label: "คำอธิบาย" }], "ช่อง")}
      </Section>

      <Section title="2. โปรโมชั่นแบรนด์">
        {T("promo_title", "หัวข้อ", { hint: "{n} = จำนวนแบรนด์ (นับให้อัตโนมัติ)" })}
        {T("promo_text", "คำอธิบาย", { long: true })}
        {T("contact_url", "ปุ่ม สอบถาม / ติดต่อฝ่ายขาย ไปที่", { hint: "เว้นว่าง = LINE OA ในข้อมูลบริษัท", placeholder: "https://line.me/R/ti/p/@siamsolar" })}
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700">การ์ดแบรนด์ ({g.brands.length} รายการ)</span>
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
                  <button type="button" className="text-navy-700 hover:underline" onClick={() => up((p) => ({ ...p, brands: [...p.brands.slice(0, i + 1), { ...p.brands[i], name: `${p.brands[i].name} (สำเนา)` }, ...p.brands.slice(i + 1)] }))}>คัดลอก</button>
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
                <Field label="ข้อความใต้ชื่อแบรนด์"><Input value={b.desc ?? ""} placeholder={PS_BRAND_DESC} onChange={(e) => setBrand(i, { desc: e.target.value })} /></Field>
                <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                  <p className="mb-2 text-xs font-semibold text-slate-600">ปุ่มหลัก (กรอบขาว)</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input value={b.btn_label ?? ""} placeholder={`สอบถาม ${b.name}`} onChange={(e) => setBrand(i, { btn_label: e.target.value })} />
                    <LinkPicker value={b.link} groups={groups} blankLabel="ลิงก์ติดต่อด้านบน (ค่าเริ่มต้น)" onChange={(v) => setBrand(i, { link: v })} />
                  </div>
                </div>
                <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                  <p className="mb-2 text-xs font-semibold text-slate-600">ปุ่มที่ 2 (สีเขียว ข้างปุ่มหลัก) · ใส่ทั้งข้อความและหน้าปลายทางจึงแสดง</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input value={b.btn2_label ?? ""} placeholder="เช่น ดูแพ็กเกจ / ดูสินค้า" onChange={(e) => setBrand(i, { btn2_label: e.target.value })} />
                    <LinkPicker value={b.btn2_link ?? ""} groups={groups} blankLabel="— เลือกหน้าปลายทาง —" onChange={(v) => setBrand(i, { btn2_link: v })} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div><Button variant="secondary" onClick={() => up((p) => ({ ...p, brands: [...p.brands, { name: "แบรนด์ใหม่", color: "#075b40", image_url: "", link: "" }] }))}>+ เพิ่มแบรนด์</Button></div>
        {T("promo_note", "หมายเหตุใต้การ์ด (สีเหลือง)", { long: true })}
      </Section>

      <Section title="3. เครดิตลูกค้า SSC">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={g.credit_show} onChange={(e) => up((p) => ({ ...p, credit_show: e.target.checked }))} className="h-4 w-4" />
          แสดงส่วนนี้บนหน้าเว็บ
        </label>
        {T("credit_eyebrow", "ข้อความเล็กเหนือหัวข้อ")}
        {T("credit_title", "หัวข้อ", { long: true })}
        {T("credit_text", "คำอธิบาย", { long: true })}
        {T("credit_btn", "ข้อความปุ่ม")}
        <div className="grid gap-4 sm:grid-cols-2">
          {T("credit_amount", "วงเงินเครดิต (ตัวเลขใหญ่)")}
          {T("credit_amount_label", "คำอธิบายวงเงิน")}
          {T("credit_term", "ระยะเวลาเครดิต (ตัวเลขใหญ่)")}
          {T("credit_term_label", "คำอธิบายระยะเวลา")}
        </div>
        {T("credit_note", "หมายเหตุใต้ปุ่ม", { long: true })}
      </Section>

      <Section title="4. ตัวอย่างค่าใช้จ่าย">
        {T("cost_title", "หัวข้อ")}
        {T("cost_text", "คำอธิบาย")}
        {O("cost_rows", "แถวในตาราง", [{ key: "size", label: "ขนาดระบบ" }, { key: "ref", label: "ราคาอ้างอิง" }, { key: "max", label: "เงินสนับสนุนสูงสุด" }, { key: "net", label: "ค่าใช้จ่ายสุทธิตัวอย่าง" }], "แถว")}
        {T("cost_note", "หมายเหตุใต้ตาราง", { long: true })}
      </Section>

      <Section title="5. เช็กความพร้อมก่อนลงทะเบียน">
        {T("elig_title", "หัวข้อ")}
        {T("elig_text", "คำอธิบาย")}
        <div className="grid gap-4 lg:grid-cols-2">
          {L("eligibility", "คุณสมบัติผู้เข้าร่วม (ช่องให้ติ๊ก)")}
          {L("prepare", "ข้อมูลที่ต้องเตรียม")}
        </div>
        {T("prepare_note", "หมายเหตุใต้ข้อมูลที่ต้องเตรียม (สีเหลือง)", { long: true })}
        {O("deadlines", "กำหนดเวลาสำคัญ", [{ key: "value", label: "วันที่" }, { key: "label", label: "คำอธิบาย" }], "วันที่")}
      </Section>

      <Section title="6. ขั้นตอนเข้าร่วมโครงการ">
        {T("steps_title", "หัวข้อ")}
        {T("steps_text", "คำอธิบาย")}
        {O("steps", "ขั้นตอน", [{ key: "title", label: "หัวข้อ" }, { key: "text", label: "คำอธิบาย", long: true }], "ขั้นตอนที่")}
      </Section>

      <Section title="7. ลงทะเบียนผ่านการไฟฟ้า">
        {T("reg_title", "หัวข้อ")}
        {T("reg_text", "คำอธิบาย", { long: true })}
        {O("utilities", "การไฟฟ้า", [{ key: "name", label: "ชื่อ" }, { key: "area", label: "พื้นที่" }, { key: "call", label: "เบอร์ / วิธีสมัคร" }, { key: "btn", label: "ข้อความปุ่ม" }, { key: "url", label: "ลิงก์เว็บไซต์", long: true }], "การ์ด")}
        {T("reg_note", "หมายเหตุท้ายส่วน", { long: true })}
      </Section>

      <Section title="8. สิ่งที่ควรรู้เพิ่มเติม">
        {T("more_title", "หัวข้อ")}
        {O("more", "การ์ด", [{ key: "title", label: "หัวข้อ" }, { key: "text", label: "คำอธิบาย", long: true }], "การ์ด")}
      </Section>

      <Section title="9. คำถามที่พบบ่อย">
        {T("faq_title", "หัวข้อ")}
        {O("faqs", "คำถาม", [{ key: "q", label: "คำถาม", long: true }, { key: "a", label: "คำตอบ", long: true }], "ข้อ")}
        {O("sources", "ลิงก์อ้างอิงใต้คำถาม", [{ key: "label", label: "ข้อความ" }, { key: "url", label: "ลิงก์" }], "ลิงก์")}
        {T("checked_label", "ข้อความวันที่ตรวจสอบข้อมูล", { long: true })}
      </Section>

      <div className="flex items-center justify-end gap-3">
        {dirty && <span className="text-sm text-amber-600">ยังไม่ได้บันทึก</span>}
        <Button onClick={save} loading={busy}>บันทึกหน้าโซลาร์ภาคประชาชน</Button>
      </div>
    </div>
  );
}
