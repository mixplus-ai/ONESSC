import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Field, Input, Loading, PageTitle, Select } from "../../../../components/ui";
import { LangToggle } from "../../../../components/tor/TorPieces";
import { useAuth } from "../../../../lib/auth";
import { PlusIcon, TrashIcon } from "../../../../components/icons";
import { supabase } from "../../../../lib/supabase";
import {
  MAX_FILE_MB, errText, fmtSize, loadLibrary, openTorFile, removeLibraryItem, uploadLibraryFile, useT, type TorDocType, type TorLibItem,
} from "../../../../lib/tor";

interface Opt { id: string; name: string; brand_id?: string | null }

/** Sidebar TOR → "คลังเอกสาร TOR" (/app/admin/tor-library): documents for TOR requests only. */
export default function TorLibraryPage() {
  const { t } = useT();
  const { can, profile } = useAuth();
  if (!profile) return <Loading />;
  if (!can("tor.admin")) return <Alert tone="amber">คุณไม่มีสิทธิ์เข้าถึงหน้านี้ หากต้องการใช้งานกรุณาติดต่อ Admin</Alert>;
  return (
    <div className="space-y-4">
      <PageTitle title={t("คลังเอกสาร TOR", "TOR document library")} subtitle={t("เอกสารสำหรับงานขอเอกสารรับรองโครงการเท่านั้น · ลูกค้าเลือกจากรายการนี้ตอนขอเอกสาร", "Only for project certificate requests · customers pick from this list")} actions={<LangToggle />} />
      <LibraryTab />
    </div>
  );
}

/**
 * คลังเอกสาร (owner, 24 Dec): Datasheets, certificates … uploaded once, linked to a brand or a product.
 * Customers tick them on the request form; staff attach them to a request with one click.
 */
export function LibraryTab() {
  const { t, lang } = useT();
  const [items, setItems] = useState<TorLibItem[] | null>(null);
  const [types, setTypes] = useState<TorDocType[]>([]);
  const [brands, setBrands] = useState<Opt[]>([]);
  const [products, setProducts] = useState<Opt[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [fType, setFType] = useState("");
  const [fBrand, setFBrand] = useState("");
  // new upload
  const [files, setFiles] = useState<File[]>([]);
  const [nType, setNType] = useState("");
  const [nBrand, setNBrand] = useState("");
  const [nProduct, setNProduct] = useState("");
  const [nTitle, setNTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = () => loadLibrary(true).then(setItems);
  useEffect(() => {
    reload();
    Promise.all([
      supabase.from("tor_doc_types").select("*").eq("is_active", true).order("sort"),
      supabase.from("brands").select("id, name").order("name"),
      supabase.from("products").select("id, name, brand_id").order("name").limit(5000),
    ]).then(([a, b, c]) => {
      const ty = ((a.data ?? []) as TorDocType[]).filter((x) => x.code !== "MAF" && x.code !== "WARRANTY");
      setTypes(ty);
      setNType((v) => v || ty.find((x) => x.code === "DATASHEET")?.id || ty[0]?.id || "");
      setBrands((b.data ?? []) as Opt[]);
      setProducts((c.data ?? []) as Opt[]);
    });
  }, []);

  const typeName = (id: string) => { const d = types.find((x) => x.id === id); return d ? (lang === "en" && d.name_en ? d.name_en : d.name_th) : "-"; };
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (items ?? []).filter((it) => (!fType || it.doc_type_id === fType) && (!fBrand || it.brand_id === fBrand)
      && (!n || `${it.title} ${it.file_name} ${it.brand?.name ?? ""} ${it.product?.name ?? ""}`.toLowerCase().includes(n)));
  }, [items, q, fType, fBrand]);
  const prodsFor = (brandId: string) => products.filter((p) => !brandId || p.brand_id === brandId);
  const base = (f: File) => f.name.replace(/\.[a-z0-9]{1,5}$/i, "");

  async function add() {
    if (!files.length) { setErr(t("กรุณาเลือกไฟล์", "Choose files")); return; }
    if (!nType) { setErr(t("กรุณาเลือกประเภทเอกสาร", "Choose the document type")); return; }
    setBusy(true); setErr(null); setMsg(null);
    let ok = 0;
    const fails: string[] = [];
    for (const f of files) {
      try {
        // one file → the typed name; several files → each named after its file
        const title = files.length === 1 && nTitle.trim() ? nTitle.trim() : base(f);
        await uploadLibraryFile(f, { doc_type_id: nType, title, brand_id: nBrand || null, product_id: nProduct || null });
        ok++;
      } catch (x) { fails.push(`${f.name}: ${errText(x)}`); }
    }
    setBusy(false);
    setFiles([]); setNTitle("");
    if (fails.length) setErr(fails.join(" · "));
    if (ok) setMsg(t(`เพิ่มเข้าคลังแล้ว ${ok} ไฟล์`, `${ok} file(s) added`));
    reload();
  }

  async function save(it: TorLibItem, patch: Partial<TorLibItem>) {
    setErr(null);
    const { error } = await supabase.from("tor_library").update(patch).eq("id", it.id);
    if (error) setErr(error.code === "23505" ? t("มีชื่อนี้ในประเภทเดียวกันแล้ว", "That name already exists for this type") : errText(error));
    reload();
  }

  async function remove(it: TorLibItem) {
    if (!confirm(t(`ลบ "${it.title}" ออกจากคลัง?`, `Remove "${it.title}" from the library?`))) return;
    try {
      const r = await removeLibraryItem(it);
      setMsg(r === "hidden" ? t("เอกสารนี้ส่งให้ลูกค้าไปแล้ว จึงซ่อนจากรายการแทนการลบ (ลูกค้าเดิมยังดาวน์โหลดได้)", "Already sent to customers, so it was hidden instead (they can still download it)") : t("ลบแล้ว", "Deleted"));
    } catch (x) { setErr(errText(x)); }
    reload();
  }

  if (!items) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h3 className="font-semibold text-navy-900">{t("เพิ่มเอกสารเข้าคลัง", "Add to the library")}</h3>
        <p className="mb-3 text-xs text-slate-500">{t("อัปโหลดครั้งเดียว ลูกค้าเลือกได้ตอนขอเอกสาร เจ้าหน้าที่กดส่งได้ทันที · ชื่อโครงการจะพาดให้ตอนลูกค้าดาวน์โหลด จึงอัปโหลดไฟล์ต้นฉบับได้เลย", "Upload once: customers pick it, staff issue it in one click. The project name is stamped when the customer downloads, so upload the original.")}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("ประเภทเอกสาร", "Document type")} required>
            <Select value={nType} onChange={(e) => setNType(e.target.value)}>{types.map((d) => <option key={d.id} value={d.id}>{typeName(d.id)}</option>)}</Select>
          </Field>
          <Field label={t("แบรนด์", "Brand")} hint={t("ว่าง = ใช้ได้ทุกแบรนด์", "Empty = any brand")}>
            <Select value={nBrand} onChange={(e) => { setNBrand(e.target.value); setNProduct(""); }}>
              <option value="">{t("— ทุกแบรนด์ / เอกสารทั่วไป —", "— any / general —")}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label={t("สินค้า", "Product")} hint={t("ว่าง = ทั้งแบรนด์", "Empty = whole brand")}>
            <Select value={nProduct} onChange={(e) => setNProduct(e.target.value)}>
              <option value="">{t("— ทั้งแบรนด์ —", "— whole brand —")}</option>
              {prodsFor(nBrand).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        </div>
        <label className="mt-3 flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500 hover:border-navy-300">
          <PlusIcon className="h-6 w-6" />
          {files.length ? files.map((f) => f.name).join(", ") : t(`เลือกไฟล์ได้หลายไฟล์ · สูงสุด ${MAX_FILE_MB} MB ต่อไฟล์ · หลายไฟล์ = ตั้งชื่อตามชื่อไฟล์`, `Pick one or more files · up to ${MAX_FILE_MB} MB each · several files are named after the file`)}
          <input type="file" multiple className="sr-only" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.zip" onChange={(e) => { setFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </label>
        {files.length === 1 && <div className="mt-3"><Field label={t("ชื่อเอกสารที่ลูกค้าเห็น", "Name customers see")}><Input value={nTitle} maxLength={300} onChange={(e) => setNTitle(e.target.value)} placeholder={base(files[0])} /></Field></div>}
        <div className="mt-3 flex justify-end"><Button onClick={add} loading={busy} disabled={!files.length}>{t("อัปโหลดเข้าคลัง", "Upload")}</Button></div>
      </div>

      {err && <Alert>{err}</Alert>}
      {msg && <Alert tone="green">{msg}</Alert>}

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="mb-3 grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาชื่อเอกสาร รุ่น แบรนด์", "Search name, model, brand")} />
          <Select value={fType} onChange={(e) => setFType(e.target.value)}><option value="">{t("ทุกประเภท", "All types")}</option>{types.map((d) => <option key={d.id} value={d.id}>{typeName(d.id)}</option>)}</Select>
          <Select value={fBrand} onChange={(e) => setFBrand(e.target.value)}><option value="">{t("ทุกแบรนด์", "All brands")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
        </div>
        <p className="mb-2 text-xs text-slate-500">{t(`${shown.length} จาก ${items.length} รายการ · แก้ชื่อ/ประเภท/แบรนด์/สินค้าในตารางได้เลย บันทึกอัตโนมัติ`, `${shown.length} of ${items.length} · edit in the table, saved automatically`)}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-2 pr-2">{t("ชื่อเอกสาร", "Name")}</th><th className="pr-2">{t("ประเภท", "Type")}</th><th className="pr-2">{t("แบรนด์", "Brand")}</th><th className="pr-2">{t("สินค้า", "Product")}</th>
              <th className="pr-2">{t("ไฟล์", "File")}</th><th className="pr-2">{t("แสดง", "Shown")}</th><th />
            </tr></thead>
            <tbody>
              {shown.map((it) => (
                <tr key={it.id} className={`border-b border-slate-100 align-top ${it.is_active ? "" : "opacity-50"}`}>
                  <td className="py-2 pr-2"><Input defaultValue={it.title} maxLength={300} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.title) save(it, { title: v }); }} /></td>
                  <td className="py-2 pr-2"><Select value={it.doc_type_id} onChange={(e) => save(it, { doc_type_id: e.target.value })}>{types.map((d) => <option key={d.id} value={d.id}>{typeName(d.id)}</option>)}</Select></td>
                  <td className="py-2 pr-2"><Select value={it.brand_id ?? ""} onChange={(e) => save(it, { brand_id: e.target.value || null, product_id: null })}><option value="">{t("ทุกแบรนด์", "Any")}</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></td>
                  <td className="py-2 pr-2"><Select value={it.product_id ?? ""} onChange={(e) => save(it, { product_id: e.target.value || null })}><option value="">{t("ทั้งแบรนด์", "Whole brand")}</option>{prodsFor(it.brand_id ?? "").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></td>
                  <td className="py-2 pr-2"><button type="button" className="max-w-[12rem] truncate text-left font-medium text-navy-700 hover:underline" title={it.file_name} onClick={() => openTorFile(it.path)}>{it.file_name}</button><span className="block text-xs text-slate-400">{fmtSize(it.size)}</span></td>
                  <td className="py-2 pr-2"><input type="checkbox" className="mt-2.5 h-4 w-4" checked={it.is_active} onChange={(e) => save(it, { is_active: e.target.checked })} /></td>
                  <td className="py-2"><button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label={t("ลบ", "Delete")} title={t("ลบ", "Delete")} onClick={() => remove(it)}><TrashIcon className="h-4 w-4" /></button></td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={7} className="py-6 text-center text-slate-500">{items.length ? t("ไม่พบรายการ", "Nothing found") : t("ยังไม่มีเอกสารในคลัง เริ่มอัปโหลดด้านบน", "The library is empty. Upload above.")}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
