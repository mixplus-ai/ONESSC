// Page management for the website builder: create, rename, change link, nest, reorder, duplicate, delete.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Gate } from "../../../../components/AppLayout";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, EditIcon, TrashIcon } from "../../../../components/icons";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageTitle, Select } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { errorMessage } from "../../../../lib/supabase";
import { createPage, deletePage, duplicatePage, listPages, publishPage, publishedIds, slugProblem, slugify, unpublishPage, updatePageMeta, type SitePage } from "../../../../lib/site/api";

interface Form { id?: string; title: string; slug: string; parent_id: string; hide_in_nav: boolean }
const blank: Form = { title: "", slug: "", parent_id: "", hide_in_nav: false };

/** Pages in tree order (parent, then its children), with depth. */
function ordered(pages: SitePage[]): { p: SitePage; depth: number }[] {
  const kids = new Map<string | null, SitePage[]>();
  const ids = new Set(pages.map((p) => p.id));
  for (const p of pages) {
    const k = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null;
    kids.set(k, [...(kids.get(k) ?? []), p]);
  }
  const out: { p: SitePage; depth: number }[] = [];
  const walk = (k: string | null, depth: number) => {
    for (const p of (kids.get(k) ?? []).sort((a, b) => a.sort - b.sort)) { out.push({ p, depth }); walk(p.id, depth + 1); }
  };
  walk(null, 0);
  return out;
}

export default function SitePages() {
  const { can } = useAuth();
  return (
    <Gate allow={can("web.edit") || can("web.pages")}>
      <SitePagesInner />
    </Gate>
  );
}

function SitePagesInner() {
  const { can } = useAuth();
  const manage = can("web.pages");
  const navigate = useNavigate();
  const [pages, setPages] = useState<SitePage[] | null>(null);
  const [live, setLive] = useState<Map<string, string>>(new Map());
  const [err, setErr] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const load = useCallback(async () => {
    try {
      const [p, l] = await Promise.all([listPages(), publishedIds()]);
      setPages(p);
      setLive(l);
    } catch (e) { setErr(errorMessage(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => ordered(pages ?? []), [pages]);

  const open = (f: Form) => { setForm(f); setSlugTouched(!!f.id); setFormErr(""); };
  const submit = async () => {
    if (!form) return;
    const slug = form.slug.trim();
    const problem = !form.title.trim() ? "กรุณาใส่ชื่อหน้า" : slugProblem(slug);
    if (problem) return setFormErr(problem);
    if (pages?.some((p) => p.slug === slug && p.id !== form.id)) return setFormErr("ลิงก์นี้มีหน้าอื่นใช้อยู่แล้ว");
    setBusy(true);
    try {
      const patch = { title: form.title.trim(), slug, parent_id: form.parent_id || null, hide_in_nav: form.hide_in_nav };
      if (form.id) await updatePageMeta(form.id, patch);
      else {
        const created = await createPage({ ...patch, sort: (pages?.length ?? 0) * 10 });
        if (can("web.edit")) return navigate(`/app/site-editor/${created.id}`);
      }
      setForm(null);
      await load();
    } catch (e) { setFormErr(errorMessage(e)); }
    setBusy(false);
  };

  const act = async (fn: () => Promise<unknown>) => {
    setErr("");
    try { await fn(); await load(); } catch (e) { setErr(errorMessage(e)); }
  };
  const move = (p: SitePage, dir: -1 | 1) => act(async () => {
    const sibs = (pages ?? []).filter((x) => x.parent_id === p.parent_id).sort((a, b) => a.sort - b.sort);
    const i = sibs.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (j < 0 || j >= sibs.length) return;
    [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
    await Promise.all(sibs.map((x, k) => (x.sort !== k * 10 ? updatePageMeta(x.id, { sort: k * 10 }) : null)));
  });
  const dup = (p: SitePage) => act(async () => {
    let slug = `${p.slug}-copy`;
    for (let k = 2; pages?.some((x) => x.slug === slug); k++) slug = `${p.slug}-copy-${k}`;
    await duplicatePage(p, slug, (pages?.length ?? 0) * 10);
  });
  const canPublish = can("web.publish");
  const pub = (p: SitePage) => {
    if (!confirm(`เผยแพร่ฉบับร่างล่าสุดของ "${p.title}" ขึ้นเว็บจริงที่ /${p.slug} ?`)) return;
    void act(() => publishPage(p.id));
  };
  const unpub = (p: SitePage) => {
    if (!confirm(`ซ่อน "${p.title}" จากเว็บจริง? ฉบับร่างยังอยู่ เผยแพร่ใหม่ได้ภายหลัง`)) return;
    void act(() => unpublishPage(p.id));
  };
  const del = (p: SitePage) => {
    if (!confirm(`ลบหน้า "${p.title}"? เนื้อหาและประวัติเวอร์ชันของหน้านี้จะหายถาวร`)) return;
    void act(() => deletePage(p.id));
  };

  // a page can't be moved under itself or its own children
  const descendants = (id: string): Set<string> => {
    const out = new Set<string>([id]);
    let grew = true;
    while (grew) { grew = false; for (const p of pages ?? []) if (p.parent_id && out.has(p.parent_id) && !out.has(p.id)) { out.add(p.id); grew = true; } }
    return out;
  };

  return (
    <div>
      <PageTitle
        title="สร้างหน้าเว็บ"
        subtitle="ออกแบบหน้าเว็บด้วย Editor ลากวาง หน้าที่สร้างที่นี่แยกจากหน้าเดิมของเว็บ ไม่กระทบเว็บที่ใช้งานอยู่"
        actions={manage && <Button onClick={() => open(blank)}>+ สร้างหน้าใหม่</Button>}
      />
      <Alert tone="navy">
        แก้ใน Editor จะบันทึกเป็นฉบับร่างเสมอ เว็บจริงไม่เปลี่ยนจนกว่าจะกด เผยแพร่ (ต้องมีสิทธิ์ web.publish) หน้าที่เผยแพร่แล้วจะอยู่ใน Sitemap และ Google/AI อ่านได้ทันที
      </Alert>
      {err && <div className="mt-3"><Alert>{err}</Alert></div>}
      <Card className="mt-4 overflow-hidden p-0">
        {!pages ? <Loading /> : !rows.length ? (
          <div className="p-6"><Empty>ยังไม่มีหน้าเว็บ {manage ? "กด สร้างหน้าใหม่ เพื่อเริ่ม" : "รอผู้มีสิทธิ์จัดการหน้าเว็บสร้างหน้าก่อน"}</Empty></div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr><th className="px-4 py-2">หน้า</th><th className="px-4 py-2">ลิงก์</th><th className="px-4 py-2">สถานะ</th><th className="px-4 py-2">แก้ล่าสุด</th><th className="px-4 py-2 text-right">จัดการ</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ p, depth }) => (
                <tr key={p.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5" style={{ paddingLeft: 16 + depth * 20 }}>
                    <Link to={`/app/site-editor/${p.id}`} className="font-medium text-navy-800 hover:underline">{depth > 0 && "↳ "}{p.title}</Link>
                    {p.hide_in_nav && <span className="ml-2 text-xs text-slate-400">ไม่แสดงในเมนู</span>}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">/{p.slug}</td>
                  <td className="px-4 py-2.5">
                    {!live.has(p.id) ? <Badge>ฉบับร่าง</Badge> : (
                      <div className="flex flex-col items-start gap-0.5">
                        <a href={`/${p.slug}`} target="_blank" rel="noreferrer"><Badge tone="green">เผยแพร่แล้ว ↗</Badge></a>
                        {Date.parse(p.updated_at) > Date.parse(live.get(p.id)!) + 2000 && <span className="text-[11px] text-amber-700">มีแก้ไขที่ยังไม่เผยแพร่</span>}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(p.updated_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <Link to={`/app/site-editor/${p.id}`} className="rounded-lg bg-navy-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-700">เปิด Editor</Link>
                      {canPublish && (
                        live.has(p.id)
                          ? <>
                              <button type="button" onClick={() => pub(p)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">อัปเดตเว็บ</button>
                              <button type="button" onClick={() => unpub(p)} className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100">ซ่อนจากเว็บ</button>
                            </>
                          : <button type="button" onClick={() => pub(p)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">เผยแพร่</button>
                      )}
                      {manage && (
                        <>
                          <Icon label="เลื่อนขึ้น" onClick={() => move(p, -1)}><ArrowUpIcon className="h-4 w-4" /></Icon>
                          <Icon label="เลื่อนลง" onClick={() => move(p, 1)}><ArrowDownIcon className="h-4 w-4" /></Icon>
                          <Icon label="แก้ชื่อ / ลิงก์" onClick={() => open({ id: p.id, title: p.title, slug: p.slug, parent_id: p.parent_id ?? "", hide_in_nav: p.hide_in_nav })}><EditIcon className="h-4 w-4" /></Icon>
                          <Icon label="ทำสำเนา" onClick={() => dup(p)}><CopyIcon className="h-4 w-4" /></Icon>
                          <Icon label="ลบ" onClick={() => del(p)} danger><TrashIcon className="h-4 w-4" /></Icon>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "แก้ชื่อและลิงก์หน้า" : "สร้างหน้าใหม่"}
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>ยกเลิก</Button><Button loading={busy} onClick={submit}>{form?.id ? "บันทึก" : "สร้างหน้า"}</Button></>}>
        {form && (
          <div className="space-y-4">
            {formErr && <Alert>{formErr}</Alert>}
            <Field label="ชื่อหน้า" required>
              <Input value={form.title} autoFocus onChange={(e) => { const title = e.target.value; setForm({ ...form, title, slug: slugTouched ? form.slug : slugify(title) }); }} placeholder="เช่น บริการติดตั้ง" />
            </Field>
            <Field label="ลิงก์หน้า" required hint={<>หน้าเว็บจะอยู่ที่ <span className="font-mono">/{form.slug || "…"}</span> · ใช้ a-z 0-9 และขีด - เท่านั้น ชื่อภาษาไทยให้ตั้งลิงก์เป็นภาษาอังกฤษ</>}>
              <Input value={form.slug} onChange={(e) => { setSlugTouched(true); setForm({ ...form, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") }); }} placeholder="installation" className="font-mono" />
            </Field>
            {form.id && <p className="-mt-2 text-xs text-amber-700">เปลี่ยนลิงก์แล้ว ลิงก์เดิมที่เคยแชร์ไว้จะใช้ไม่ได้</p>}
            <Field label="อยู่ใต้หน้า (หน้าย่อย)">
              <Select value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
                <option value="">— หน้าหลัก —</option>
                {(pages ?? []).filter((p) => !form.id || !descendants(form.id).has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.hide_in_nav} onChange={(e) => setForm({ ...form, hide_in_nav: e.target.checked })} /> ไม่แสดงหน้านี้ในเมนูเว็บ</label>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Icon({ children, label, onClick, danger }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className={`grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 ${danger ? "hover:bg-red-50 hover:text-red-600" : ""}`}>
      {children}
    </button>
  );
}
