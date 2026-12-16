// GEO trust data: expert / author profiles (Person schema) and the reference library (datasheets,
// certificates, standards) linked to products or brands that already exist.
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, Select, Textarea } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { useRows } from "../../../../lib/content";
import { errorMessage, supabase } from "../../../../lib/supabase";

interface Expert { id: string; team_member_id: string | null; full_name: string; full_name_en: string | null; job_title: string | null; bio: string | null; expertise: string[]; credentials: string | null; photo_url: string | null; same_as: string[]; is_published: boolean; sort: number }
interface Ref { id: string; title: string; url: string; publisher: string | null; kind: string; product_id: string | null; brand_id: string | null; published_on: string | null; verified_at: string | null; is_public: boolean; note: string | null }
const KIND: Record<string, string> = { datasheet: "Datasheet", manual: "คู่มือ", certificate: "ใบรับรอง", standard: "มาตรฐาน", warranty: "เงื่อนไขรับประกัน", article: "บทความ/งานวิจัย", other: "อื่น ๆ" };

export function LibraryTab() {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Experts />
      <References />
    </div>
  );
}

function Experts() {
  const { can } = useAuth();
  const list = useRows<Expert>(() => supabase.from("seo_experts").select("*").order("sort").order("full_name"));
  const [edit, setEdit] = useState<Partial<Expert> | null>(null);
  return (
    <Card className="p-0">
      <div className="flex items-center gap-2 border-b border-slate-100 p-4">
        <div><h2 className="font-semibold text-navy-900">ผู้เชี่ยวชาญ / ผู้เขียน</h2><p className="text-xs text-slate-500">ใช้เป็นผู้เขียนหรือผู้ตรวจข้อมูลของหน้า (Person Schema) แสดงเฉพาะที่เปิดเผยแพร่</p></div>
        {can("seo") && <Button className="ml-auto" onClick={() => setEdit({ is_published: true, expertise: [], same_as: [] })}>+ เพิ่ม</Button>}
      </div>
      {list.loading ? <Loading /> : list.rows.length === 0 ? <div className="p-6"><Empty>ยังไม่มีผู้เชี่ยวชาญ</Empty></div> : (
        <ul className="divide-y divide-slate-100">
          {list.rows.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-4 py-3">
              {x.photo_url ? <img src={x.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" /> : <div className="h-10 w-10 rounded-full bg-slate-200" />}
              <div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{x.full_name}</p><p className="text-xs text-slate-500">{x.job_title}{x.expertise.length ? ` · ${x.expertise.join(", ")}` : ""}</p></div>
              {!x.is_published && <Badge>ซ่อน</Badge>}
              <Button variant="secondary" className="px-3 py-1.5" onClick={() => setEdit(x)}>แก้</Button>
            </li>
          ))}
        </ul>
      )}
      {edit && <ExpertForm x={edit} onClose={(c) => { setEdit(null); if (c) list.reload(); }} />}
    </Card>
  );
}

function ExpertForm({ x, onClose }: { x: Partial<Expert>; onClose: (c: boolean) => void }) {
  const [f, setF] = useState(x);
  const [team, setTeam] = useState<{ id: string; full_name: string; position: string | null; photo_url: string | null }[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { supabase.from("team_members").select("id, full_name, position, photo_url").order("full_name").then(({ data }) => setTeam((data ?? []) as typeof team)); }, []);
  const save = async () => {
    if (!f.full_name?.trim()) return setErr("กรุณาใส่ชื่อ");
    const row = { team_member_id: f.team_member_id || null, full_name: f.full_name.trim(), full_name_en: f.full_name_en || null, job_title: f.job_title || null, bio: f.bio || null, expertise: f.expertise ?? [], credentials: f.credentials || null, photo_url: f.photo_url || null, same_as: f.same_as ?? [], is_published: f.is_published ?? true, sort: f.sort ?? 0 };
    const { error } = f.id ? await supabase.from("seo_experts").update(row).eq("id", f.id) : await supabase.from("seo_experts").insert(row);
    if (error) setErr(errorMessage(error)); else onClose(true);
  };
  const remove = async () => { const { error } = await supabase.from("seo_experts").delete().eq("id", f.id!); if (error) setErr(errorMessage(error)); else onClose(true); };
  const fromTeam = (id: string) => {
    const t = team.find((m) => m.id === id);
    setF({ ...f, team_member_id: id || null, ...(t ? { full_name: f.full_name || t.full_name, job_title: f.job_title || t.position, photo_url: f.photo_url || t.photo_url } : {}) });
  };
  return (
    <Modal open onClose={() => onClose(false)} title={f.id ? "แก้ผู้เชี่ยวชาญ" : "เพิ่มผู้เชี่ยวชาญ"} footer={<>{f.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={remove}>ลบ</Button>}<Button variant="secondary" onClick={() => onClose(false)}>ยกเลิก</Button><Button onClick={save}>บันทึก</Button></>}>
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label="ดึงจากทีมงาน (ไม่บังคับ)" hint="ไม่เผยแพร่เบอร์โทร/อีเมลของพนักงานใน Schema"><Select value={f.team_member_id ?? ""} onChange={(e) => fromTeam(e.target.value)}><option value="">-</option>{team.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ชื่อ-นามสกุล" required><Input value={f.full_name ?? ""} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="ชื่ออังกฤษ"><Input value={f.full_name_en ?? ""} onChange={(e) => setF({ ...f, full_name_en: e.target.value })} /></Field>
          <Field label="ตำแหน่ง"><Input value={f.job_title ?? ""} onChange={(e) => setF({ ...f, job_title: e.target.value })} /></Field>
          <Field label="ความเชี่ยวชาญ" hint="คั่นด้วย ,"><Input value={(f.expertise ?? []).join(", ")} onChange={(e) => setF({ ...f, expertise: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></Field>
        </div>
        <Field label="ประวัติย่อ"><Textarea rows={3} value={f.bio ?? ""} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field>
        <Field label="วุฒิ / ใบอนุญาต / ใบรับรอง" hint="ใส่เฉพาะที่มีจริงและตรวจสอบได้"><Input value={f.credentials ?? ""} onChange={(e) => setF({ ...f, credentials: e.target.value })} /></Field>
        <Field label="รูป (URL)"><Input value={f.photo_url ?? ""} onChange={(e) => setF({ ...f, photo_url: e.target.value })} /></Field>
        <Field label="โปรไฟล์สาธารณะ" hint="บรรทัดละ 1 ลิงก์ เช่น LinkedIn"><Textarea rows={2} value={(f.same_as ?? []).join("\n")} onChange={(e) => setF({ ...f, same_as: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_published ?? true} onChange={(e) => setF({ ...f, is_published: e.target.checked })} /> เผยแพร่บนเว็บ</label>
      </div>
    </Modal>
  );
}

function References() {
  const { can } = useAuth();
  const list = useRows<Ref & { products: { name: string } | null; brands: { name: string } | null }>(() => supabase.from("seo_references").select("*, products(name), brands(name)").order("updated_at", { ascending: false }).limit(500));
  const [edit, setEdit] = useState<Partial<Ref> | null>(null);
  return (
    <Card className="p-0">
      <div className="flex items-center gap-2 border-b border-slate-100 p-4">
        <div><h2 className="font-semibold text-navy-900">คลังแหล่งอ้างอิง</h2><p className="text-xs text-slate-500">เอกสารผู้ผลิต มาตรฐาน ใบรับรอง แสดงในหน้าสินค้า/แบรนด์ที่ผูกไว้ พร้อมวันที่ตรวจสอบ</p></div>
        {can("seo") && <Button className="ml-auto" onClick={() => setEdit({ kind: "datasheet", is_public: true })}>+ เพิ่ม</Button>}
      </div>
      {list.loading ? <Loading /> : list.rows.length === 0 ? <div className="p-6"><Empty>ยังไม่มีแหล่งอ้างอิง</Empty></div> : (
        <ul className="divide-y divide-slate-100">
          {list.rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <a href={r.url} target="_blank" rel="noreferrer" className="font-medium text-navy-700 underline">{r.title}</a>
                <p className="text-xs text-slate-500">{KIND[r.kind]}{r.publisher ? ` · ${r.publisher}` : ""}{r.products ? ` · ${r.products.name}` : ""}{r.brands ? ` · แบรนด์ ${r.brands.name}` : ""}{r.verified_at ? ` · ตรวจ ${r.verified_at}` : " · ยังไม่ระบุวันที่ตรวจ"}</p>
              </div>
              {!r.is_public && <Badge>ภายใน</Badge>}
              <Button variant="secondary" className="px-3 py-1.5" onClick={() => setEdit(r)}>แก้</Button>
            </li>
          ))}
        </ul>
      )}
      {edit && <RefForm r={edit} onClose={(c) => { setEdit(null); if (c) list.reload(); }} />}
    </Card>
  );
}

function RefForm({ r, onClose }: { r: Partial<Ref>; onClose: (c: boolean) => void }) {
  const [f, setF] = useState(r);
  const [err, setErr] = useState("");
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from("products").select("id, name").order("name").then(({ data }) => setProducts((data ?? []) as { id: string; name: string }[]));
    supabase.from("brands").select("id, name").order("name").then(({ data }) => setBrands((data ?? []) as { id: string; name: string }[]));
  }, []);
  const save = async () => {
    if (!f.title?.trim() || !/^https?:\/\//.test(f.url ?? "")) return setErr("กรุณาใส่ชื่อ และลิงก์ที่ขึ้นต้นด้วย https://");
    const row = { title: f.title.trim(), url: f.url!.trim(), publisher: f.publisher || null, kind: f.kind ?? "other", product_id: f.product_id || null, brand_id: f.brand_id || null, published_on: f.published_on || null, verified_at: f.verified_at || null, is_public: f.is_public ?? true, note: f.note || null };
    const { error } = f.id ? await supabase.from("seo_references").update(row).eq("id", f.id) : await supabase.from("seo_references").insert(row);
    if (error) setErr(errorMessage(error)); else onClose(true);
  };
  const remove = async () => { const { error } = await supabase.from("seo_references").delete().eq("id", f.id!); if (error) setErr(errorMessage(error)); else onClose(true); };
  return (
    <Modal open onClose={() => onClose(false)} title={f.id ? "แก้แหล่งอ้างอิง" : "เพิ่มแหล่งอ้างอิง"} footer={<>{f.id && <Button variant="ghost" className="mr-auto text-red-600" onClick={remove}>ลบ</Button>}<Button variant="secondary" onClick={() => onClose(false)}>ยกเลิก</Button><Button onClick={save}>บันทึก</Button></>}>
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label="ชื่อเอกสาร" required><Input value={f.title ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="ลิงก์" required><Input value={f.url ?? ""} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ประเภท"><Select value={f.kind ?? "other"} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="ผู้เผยแพร่"><Input value={f.publisher ?? ""} onChange={(e) => setF({ ...f, publisher: e.target.value })} placeholder="เช่น SolarEdge, IEC, กฟภ." /></Field>
          <Field label="สินค้า"><Select value={f.product_id ?? ""} onChange={(e) => setF({ ...f, product_id: e.target.value || null })}><option value="">-</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="แบรนด์"><Select value={f.brand_id ?? ""} onChange={(e) => setF({ ...f, brand_id: e.target.value || null })}><option value="">-</option>{brands.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="วันที่เผยแพร่เอกสาร"><Input type="date" value={f.published_on ?? ""} onChange={(e) => setF({ ...f, published_on: e.target.value })} /></Field>
          <Field label="วันที่ตรวจสอบล่าสุด"><Input type="date" value={f.verified_at ?? ""} onChange={(e) => setF({ ...f, verified_at: e.target.value })} /></Field>
        </div>
        <Field label="หมายเหตุ (ภายใน)"><Input value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_public ?? true} onChange={(e) => setF({ ...f, is_public: e.target.checked })} /> แสดงบนเว็บ (ปิด = เก็บไว้ใช้ภายในเท่านั้น)</label>
      </div>
    </Modal>
  );
}
