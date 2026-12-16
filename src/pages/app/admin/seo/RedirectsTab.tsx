// Redirect Manager: 301 / 302 / 410 rules served at the edge. When a product, package or builder page
// changes its URL the database adds a suggested 301 here (off until someone turns it on).
import { useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, Select } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { useRows } from "../../../../lib/content";
import { errorMessage, supabase } from "../../../../lib/supabase";

interface Rule { id: string; from_path: string; to_path: string | null; status_code: number; is_active: boolean; source: string; note: string | null; created_at: string }

export function RedirectsTab() {
  const { can } = useAuth();
  const list = useRows<Rule>(() => supabase.from("seo_redirects").select("*").order("is_active").order("created_at", { ascending: false }).limit(1000));
  const [edit, setEdit] = useState<Partial<Rule> | null>(null);
  const [err, setErr] = useState("");
  const toggle = async (r: Rule) => {
    const { error } = await supabase.from("seo_redirects").update({ is_active: !r.is_active }).eq("id", r.id);
    if (error) setErr(errorMessage(error)); else list.reload();
  };
  const remove = async (r: Rule) => {
    const { error } = await supabase.from("seo_redirects").delete().eq("id", r.id);
    if (error) setErr(errorMessage(error)); else list.reload();
  };
  const suggested = list.rows.filter((r) => !r.is_active && r.source === "slug_change");
  return (
    <div className="space-y-4">
      {suggested.length > 0 && (
        <Alert tone="amber">มี {suggested.length} รายการที่ระบบเสนอให้สร้าง 301 เพราะมีการเปลี่ยนลิงก์ของหน้า ตรวจแล้วกด “เปิดใช้” เพื่อให้ลิงก์เก่าพาไปหน้าใหม่</Alert>
      )}
      {err && <Alert>{err}</Alert>}
      <Card className="p-0">
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <p className="text-sm text-slate-500">ลิงก์เก่าที่ถูกเปิดจะถูกส่งไปหน้าใหม่ทันทีที่ Edge (ไม่ต้องแก้ Source Code)</p>
          {can("seo") && <Button className="ml-auto" onClick={() => setEdit({ status_code: 301, is_active: true })}>+ เพิ่ม Redirect</Button>}
        </div>
        {list.loading ? <Loading /> : list.rows.length === 0 ? <div className="p-6"><Empty>ยังไม่มี Redirect</Empty></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-4 py-2">จาก</th><th className="px-2 py-2">ไป</th><th className="px-2 py-2">ประเภท</th><th className="px-2 py-2">สถานะ</th><th className="px-4 py-2" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 font-mono text-xs">{r.from_path}</td>
                    <td className="px-2 py-2 font-mono text-xs">{r.status_code === 410 ? "(ลบถาวร)" : r.to_path}</td>
                    <td className="px-2 py-2">{r.status_code}{r.source === "slug_change" && <span className="ml-1 text-xs text-slate-500">· ระบบเสนอ</span>}</td>
                    <td className="px-2 py-2">{r.is_active ? <Badge tone="green">ใช้งาน</Badge> : <Badge tone={r.source === "slug_change" ? "amber" : "slate"}>{r.source === "slug_change" ? "รอเปิดใช้" : "ปิด"}</Badge>}</td>
                    <td className="space-x-1 px-4 py-2 text-right whitespace-nowrap">
                      {can("seo") && <>
                        <Button variant="secondary" className="px-2.5 py-1" onClick={() => toggle(r)}>{r.is_active ? "ปิด" : "เปิดใช้"}</Button>
                        <Button variant="ghost" className="px-2.5 py-1" onClick={() => setEdit(r)}>แก้</Button>
                        <Button variant="ghost" className="px-2.5 py-1 text-red-600" onClick={() => remove(r)}>ลบ</Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {edit && <RuleForm rule={edit} onClose={(changed) => { setEdit(null); if (changed) list.reload(); }} />}
    </div>
  );
}

function RuleForm({ rule, onClose }: { rule: Partial<Rule>; onClose: (changed: boolean) => void }) {
  const [r, setR] = useState(rule);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr("");
    const from = (r.from_path ?? "").trim().replace(/^https?:\/\/[^/]+/, "");
    const to = (r.to_path ?? "").trim();
    if (!from.startsWith("/")) return setErr("ลิงก์เก่าต้องขึ้นต้นด้วย /");
    if (r.status_code !== 410 && !to) return setErr("กรุณาใส่ลิงก์ปลายทาง");
    setBusy(true);
    const row = { from_path: from.replace(/\/+$/, "") || "/", to_path: r.status_code === 410 ? null : to, status_code: r.status_code ?? 301, is_active: r.is_active ?? true, note: r.note ?? null };
    const { error } = r.id ? await supabase.from("seo_redirects").update(row).eq("id", r.id) : await supabase.from("seo_redirects").insert(row);
    setBusy(false);
    if (error) setErr(errorMessage(error)); else onClose(true);
  };
  return (
    <Modal open onClose={() => onClose(false)} title={r.id ? "แก้ Redirect" : "เพิ่ม Redirect"} footer={<><Button variant="secondary" onClick={() => onClose(false)}>ยกเลิก</Button><Button onClick={save} loading={busy}>บันทึก</Button></>}>
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label="ลิงก์เก่า" hint="เช่น /products/old-name"><Input value={r.from_path ?? ""} onChange={(e) => setR({ ...r, from_path: e.target.value })} /></Field>
        <Field label="ประเภท">
          <Select value={r.status_code ?? 301} onChange={(e) => setR({ ...r, status_code: Number(e.target.value) })}>
            <option value={301}>301 ย้ายถาวร (แนะนำ)</option>
            <option value={302}>302 ย้ายชั่วคราว</option>
            <option value={410}>410 ลบถาวร ไม่มีหน้าใหม่</option>
          </Select>
        </Field>
        {r.status_code !== 410 && <Field label="ลิงก์ใหม่" hint="เช่น /products/new-name หรือ URL เต็ม"><Input value={r.to_path ?? ""} onChange={(e) => setR({ ...r, to_path: e.target.value })} /></Field>}
        <Field label="หมายเหตุ"><Input value={r.note ?? ""} onChange={(e) => setR({ ...r, note: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.is_active ?? true} onChange={(e) => setR({ ...r, is_active: e.target.checked })} /> ใช้งาน</label>
      </div>
    </Modal>
  );
}
