import { useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Gate } from "../../../components/AppLayout";
import { FileUpload, GalleryUpload, IMAGE_SIZES, ImageUpload } from "../../../components/ImageUpload";
import { BoxIcon, XIcon } from "../../../components/icons";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, PageTitle, Select, Textarea, cx } from "../../../components/ui";
import { useAuth } from "../../../lib/auth";
import { fmtWarranty, fmtWarrantyPair, formatBaht, formatQty, pickSlug, productImage, slugify, specialPrice, uploadProductFile, type Brand, type Category, type Package, type Product, type Spec, type Variant } from "../../../lib/catalog";
import { useRows } from "../../../lib/content";
import { errorMessage, supabase } from "../../../lib/supabase";
import { Tabs } from "../MyRequests";
import { PriceDialog } from "./PriceDialog";
import { StockPicker } from "./StockPicker";
import { ProductImport } from "./ProductImport";
import { exportProductSheet } from "../../../lib/productSheet";

// ---------------------------------------------------------------------------
// Spec rows editor
// ---------------------------------------------------------------------------
export function SpecEditor({ value, onChange }: { value: Spec[]; onChange: (v: Spec[]) => void }) {
  const set = (i: number, k: keyof Spec, v: string) => onChange(value.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  return (
    <div className="space-y-2">
      {value.map((s, i) => (
        <div key={i} className="flex gap-2">
          <Input className="!w-2/5" placeholder="หัวข้อ เช่น กำลังไฟ" value={s.label} onChange={(e) => set(i, "label", e.target.value)} />
          <Input placeholder="ค่า เช่น 10 kW" value={s.value} onChange={(e) => set(i, "value", e.target.value)} />
          <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded-lg px-2 text-slate-400 hover:text-red-600" aria-label="ลบแถว"><XIcon className="h-4 w-4" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { label: "", value: "" }])} className="text-sm font-semibold text-navy-700 hover:underline">+ เพิ่มแถวสเปก</button>
    </div>
  );
}

/** "label: value" per line ⇄ Spec[] (fast paste from datasheets) */
const specsFromText = (t: string): Spec[] =>
  t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.search(/[:\t]/);
    return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: l, value: "" };
  });

/** form value → months or null ("" / bad input = not set) */
const toMonths = (v: unknown): number | null => { if (v === "" || v == null) return null; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : null; };
type VariantDraft = Omit<Variant, "id" | "product_id"> & { id?: string; _key: string };
const newVariant = (sort: number): VariantDraft => ({ _key: crypto.randomUUID(), sku: "", name: "", detail: "", specs: [], unit: "ชิ้น", base_price: null, is_active: true, sort });

/** "ทำซ้ำ": a new unsaved product with everything copied except id, slug and SKU codes (codes must be unique and match the stock file) */
function duplicateOf(src: Product): Partial<Product> & { _copyOf: string } {
  const { id: _id, slug: _slug, created_at: _c, updated_at: _u, legacy_ref: _l, brands: _b, product_categories: _pc, product_variants, ...rest } = src;
  return {
    ...rest,
    name: `${src.name} (สำเนา)`,
    is_published: false,
    _copyOf: src.name,
    product_variants: (product_variants ?? []).map((v) => ({ ...v, id: "", product_id: "", sku: "" })),
  };
}

// ---------------------------------------------------------------------------
// สินค้าที่เกี่ยวข้อง / แนะนำ picker (up to 3, in order)
// ---------------------------------------------------------------------------
const RELATED_MAX = 3;
function RelatedPicker({ value, onChange, products }: { value: string[]; onChange: (v: string[]) => void; products: Product[] }) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(products.map((x) => [x.id, x])), [products]);
  const needle = q.trim().toLowerCase();
  const matches = needle
    ? products
        .filter((x) => !value.includes(x.id) && [x.name, x.brands?.name, x.product_categories?.name, ...(x.product_variants ?? []).map((v) => v.sku)].filter(Boolean).join(" ").toLowerCase().includes(needle))
        .slice(0, 8)
    : [];
  const move = (i: number, d: number) => {
    const next = [...value];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2 border-t border-slate-100 pt-4">
      <div>
        <p className="text-sm font-semibold text-slate-700">สินค้าที่เกี่ยวข้อง / แนะนำ (เลือกได้ {RELATED_MAX} ตัว)</p>
        <p className="text-xs text-slate-500">แสดงในหน้าสินค้านี้ตามลำดับที่เลือก ช่องที่ไม่ได้เลือก ระบบจะเติมให้อัตโนมัติจากหมวด/แบรนด์เดียวกัน · สินค้าที่ซ่อนอยู่จะไม่แสดงให้ลูกค้า</p>
      </div>
      {value.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-3">
          {value.map((id, i) => {
            const x = byId.get(id);
            return (
              <div key={id} className="flex items-center gap-2 rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200">
                <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded bg-white ring-1 ring-slate-200">
                  {x && productImage(x) ? <img src={productImage(x)} alt="" className="h-full w-full object-contain" /> : <BoxIcon className="h-5 w-5 text-slate-300" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs text-slate-500">{i + 1}. {x?.brands?.name ?? ""}</span>
                  <span className="line-clamp-2 text-sm font-medium text-navy-900">{x?.name ?? "(สินค้าถูกลบแล้ว)"}</span>
                  {x && !x.is_published && <Badge tone="amber">ซ่อนอยู่</Badge>}
                </span>
                <span className="flex shrink-0 flex-col items-center text-slate-400">
                  {i > 0 && <button type="button" onClick={() => move(i, -1)} title="เลื่อนขึ้น" className="px-1 hover:text-navy-700">◀</button>}
                  <button type="button" onClick={() => onChange(value.filter((y) => y !== id))} title="เอาออก" className="px-1 hover:text-red-600"><XIcon className="h-4 w-4" /></button>
                  {i < value.length - 1 && <button type="button" onClick={() => move(i, 1)} title="เลื่อนลง" className="px-1 hover:text-navy-700">▶</button>}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {value.length < RELATED_MAX && (
        <div className="relative max-w-md">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="+ ค้นหาสินค้าเพื่อเพิ่ม (ชื่อ แบรนด์ หรือรหัส)" />
          {matches.length > 0 && (
            <div className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-lg bg-white shadow-lg ring-1 ring-slate-200">
              {matches.map((x) => (
                <button key={x.id} type="button" onClick={() => { onChange([...value, x.id]); setQ(""); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-navy-50">
                  <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded bg-slate-50">
                    {productImage(x) ? <img src={productImage(x)} alt="" className="h-full w-full object-contain" /> : <BoxIcon className="h-4 w-4 text-slate-300" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  <span className="shrink-0 text-xs text-slate-400">{x.brands?.name}</span>
                  {!x.is_published && <Badge tone="amber">ซ่อน</Badge>}
                </button>
              ))}
            </div>
          )}
          {needle && !matches.length && <p className="mt-1 text-xs text-slate-500">ไม่พบสินค้า</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product editor
// ---------------------------------------------------------------------------
function ProductEditor({ initial, brands, categories, takenSlugs, allProducts, onClose }: { initial: Partial<Product> & { _copyOf?: string }; brands: Brand[]; categories: Category[]; takenSlugs: string[]; allProducts: Product[]; onClose: (saved: boolean) => void }) {
  const [related, setRelated] = useState<string[]>(initial.related_ids ?? []);
  const [p, setP] = useState({
    name: "", slug: "", summary: "", description: "", specs: [] as Spec[], tags: [] as string[], cover_url: "", images: [] as string[],
    datasheet_url: "", manual_url: "", video_url: "", brand_id: "", category_id: "", is_published: false, is_featured: false, sort: 0,
    ...Object.fromEntries(Object.entries(initial).filter(([k]) => k !== "_copyOf" && k !== "product_variants").map(([k, v]) => [k, v ?? ""])),
  } as Product & { brand_id: string; category_id: string });
  const [variants, setVariants] = useState<VariantDraft[]>(
    // a new product starts with one empty code row: prices, promotions and packages all need a SKU
    initial.id
      ? (initial.product_variants ?? []).slice().sort((a, b) => a.sort - b.sort || a.sku.localeCompare(b.sku)).map((v) => ({ ...v, _key: v.id }))
      : initial.product_variants?.length
        ? // ทำซ้ำ: keep names, prices, details; codes left blank for the new product
          initial.product_variants.slice().sort((a, b) => a.sort - b.sort).map(({ id: _i, product_id: _p, ...v }) => ({ ...v, sku: "", _key: crypto.randomUUID() }))
        : [newVariant(0)],
  );
  const [removed, setRemoved] = useState<string[]>([]);
  const [tagText, setTagText] = useState((initial.tags ?? []).join(", "));
  const [specPaste, setSpecPaste] = useState("");
  const [moveSku, setMoveSku] = useState("");
  // packages built in โปรโมชั่นและแพ็กเกจ can be pulled in as a SKU of this product
  const pkgs = useRows<Package & { package_items: { qty: number; sort: number; product_variants: { sku: string; products: { name: string } | null } | null }[] }>(() =>
    supabase.from("packages").select("*, package_items(qty, sort, product_variants(sku, products(name)))").order("sort").order("name"),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]) => setP((x) => ({ ...x, [k]: v }));
  const setV = (key: string, patch: Partial<VariantDraft>) => setVariants((vs) => vs.map((v) => (v._key === key ? { ...v, ...patch } : v)));

  /** suggest a code from the product name for items that are not in the stock file yet */
  function autoSku(key: string) {
    const base = slugify(p.name || "item").toUpperCase().slice(0, 30);
    const used = new Set(variants.map((v) => v.sku.trim().toUpperCase()));
    let sku = base, i = 2;
    while (used.has(sku)) sku = `${base}-${i++}`;
    setV(key, { sku });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setErr("");
    const skus = variants.map((v) => v.sku.trim()).filter(Boolean);
    if (!skus.length && !confirm("สินค้านี้ยังไม่มีรหัสสินค้า (SKU)\nจะตั้งราคา ใส่โปรโมชั่น หรือจัดเข้าแพ็กเกจไม่ได้ และลูกค้าสั่งไม่ได้\n\nกด OK เพื่อบันทึกไปก่อน หรือ Cancel เพื่อกลับไปใส่รหัส")) return;
    const dup = skus.find((x, i) => skus.findIndex((y) => y.toUpperCase() === x.toUpperCase()) !== i);
    if (dup) return setErr(`รหัส ${dup} ซ้ำกันในสินค้านี้`);
    setBusy(true);
    const row = {
      name: p.name.trim(),
      slug: pickSlug(p.slug, p.name, takenSlugs.filter((x) => x !== initial.slug)),
      summary: p.summary || null,
      description: p.description || null,
      specs: p.specs.filter((s) => s.label.trim()),
      tags: tagText.split(",").map((t) => t.trim()).filter(Boolean),
      cover_url: p.cover_url || null,
      images: p.images,
      datasheet_url: p.datasheet_url || null,
      manual_url: p.manual_url || null,
      video_url: p.video_url || null,
      brand_id: p.brand_id || null,
      category_id: p.category_id || null,
      is_published: p.is_published,
      is_featured: p.is_featured,
      sort: p.sort,
      warranty_months: toMonths(p.warranty_months),
      perf_warranty_months: toMonths(p.perf_warranty_months),
      // only sent once the column exists (SQL 73) or the admin picked something
      ...("related_ids" in initial || related.length ? { related_ids: related.filter((x) => x !== p.id) } : {}),
    };
    try {
      let id = p.id;
      if (id) {
        const { error } = await supabase.from("products").update(row).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("products").insert(row).select("id").single();
        if (error) throw error;
        id = data.id as string;
      }
      if (removed.length) {
        const { error } = await supabase.from("product_variants").delete().in("id", removed);
        if (error) throw error;
      }
      for (const v of variants) {
        if (!v.sku.trim()) continue;
        const vr = {
          product_id: id,
          sku: v.sku.trim(),
          name: v.name.trim() || v.sku.trim(),
          detail: v.detail || null,
          specs: v.specs.filter((s) => s.label.trim()),
          unit: v.unit || "ชิ้น",
          base_price: v.base_price,
          warranty_months: toMonths(v.warranty_months),
          perf_warranty_months: toMonths(v.perf_warranty_months),
          is_active: v.is_active,
          sort: v.sort,
        };
        const { error } = v.id ? await supabase.from("product_variants").update(vr).eq("id", v.id) : await supabase.from("product_variants").insert(vr);
        if (error) throw new Error(`${v.sku}: ${errorMessage(error)}`);
      }
      onClose(true);
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!p.id || !confirm(`ลบสินค้า “${p.name}” และรหัสสินค้าทั้งหมดในนี้?`)) return;
    const { error } = await supabase.from("products").delete().eq("id", p.id);
    if (error) return setErr(errorMessage(error) + " (ถ้ารหัสนี้เคยถูกจอง ให้ปิดการขายแทนการลบ)");
    onClose(true);
  }

  /** "+ ดึงจากแพ็กเกจ": a new SKU row filled from a package (code, name, price, its items as detail) */
  function addFromPackage(id: string) {
    const pk = pkgs.rows.find((x) => x.id === id);
    if (!pk) return;
    const sku = (pk.code || slugify(pk.slug || pk.name).toUpperCase()).slice(0, 40);
    if (variants.some((v) => v.sku.trim().toUpperCase() === sku.toUpperCase())) return setErr(`รหัส ${sku} มีอยู่ในรุ่นนี้แล้ว`);
    const detail = [...(pk.package_items ?? [])]
      .sort((a, b) => a.sort - b.sort)
      .map((i) => `${i.product_variants?.products?.name ?? i.product_variants?.sku ?? ""} ×${formatQty(i.qty)}`)
      .join(", ");
    setErr("");
    setVariants((vs) => [...vs, { ...newVariant(vs.length), sku, name: pk.name, unit: "ชุด", base_price: pk.price != null ? Number(pk.price) : null, detail: pk.summary ? `${pk.summary} (${detail})` : detail }]);
    setMsg(`ดึงแพ็กเกจ ${pk.name} เป็นรหัส ${sku} แล้ว ตรวจราคา/รายละเอียด แล้วกดบันทึก`);
  }

  async function moveIn() {
    if (!p.id) return setErr("บันทึกสินค้านี้ก่อน แล้วจึงดึงรหัสจากสินค้าอื่นเข้ามา");
    const sku = moveSku.trim();
    const { data, error } = await supabase.from("product_variants").select("*").eq("sku", sku).maybeSingle();
    if (error || !data) return setErr(`ไม่พบรหัส ${sku}`);
    const { error: e2 } = await supabase.rpc("move_variant", { p_variant_id: data.id, p_product_id: p.id });
    if (e2) return setErr(errorMessage(e2));
    setVariants((vs) => [...vs.filter((v) => v.id !== data.id), { ...(data as Variant), _key: data.id }]);
    setMoveSku("");
    setMsg(`ย้าย ${sku} เข้ามาแล้ว (ใช้รูปของสินค้านี้)`);
  }

  return (
    <Card className="mb-6">
      <form onSubmit={save} className="space-y-6">
        {initial._copyOf && (
          <Alert tone="green">
            ทำซ้ำจาก “{initial._copyOf}” แล้ว: รูป สเปก รายละเอียด ราคา และประกันถูกคัดลอกมาครบ แก้ชื่อ ใส่รหัสสินค้า (SKU) ใหม่ แล้วกดบันทึก สินค้าใหม่จะยังซ่อนอยู่จนกว่าจะติ๊ก “แสดงบนหน้าเว็บ”
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2"><Field label="ชื่อสินค้า / รุ่น" required><Input value={p.name} onChange={(e) => set("name", e.target.value)} required /></Field></div>
          <Field label="แบรนด์">
            <Select value={p.brand_id ?? ""} onChange={(e) => set("brand_id", e.target.value)}>
              <option value="">-</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label="หมวดหมู่">
            <Select value={p.category_id ?? ""} onChange={(e) => set("category_id", e.target.value)}>
              <option value="">-</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <div className="sm:col-span-2"><Field label="ลิงก์หน้า (slug)" hint="อังกฤษตัวเล็ก ตัวเลข และ - เว้นว่างให้ระบบสร้าง"><Input value={p.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} placeholder={slugify(p.name || "product")} pattern="[a-z0-9][a-z0-9-]*" /></Field></div>
          <div className="sm:col-span-2"><Field label="แท็ก" hint="คั่นด้วย ,"><Input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="hybrid, 3 เฟส" /></Field></div>
          <div className="sm:col-span-2 lg:col-span-4"><Field label="คำอธิบายสั้น"><Input value={p.summary ?? ""} onChange={(e) => set("summary", e.target.value)} /></Field></div>
          <div className="sm:col-span-2 lg:col-span-4"><Field label="รายละเอียด"><Textarea rows={4} value={p.description ?? ""} onChange={(e) => set("description", e.target.value)} /></Field></div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="รูปหลัก (ใช้ร่วมกันทุกรหัส)"><ImageUpload folder="products" upload={uploadProductFile} size={IMAGE_SIZES.product} value={p.cover_url ?? ""} onChange={(v) => set("cover_url", v)} /></Field>
          <Field label="รูปเพิ่มเติม"><GalleryUpload folder="products" upload={uploadProductFile} size={IMAGE_SIZES.product} value={p.images} onChange={(v) => set("images", v)} /></Field>
          <Field label="Datasheet (PDF)"><FileUpload folder="docs" upload={uploadProductFile} value={p.datasheet_url ?? ""} onChange={(v) => set("datasheet_url", v)} /></Field>
          <Field label="คู่มือ (PDF)"><FileUpload folder="docs" upload={uploadProductFile} value={p.manual_url ?? ""} onChange={(v) => set("manual_url", v)} /></Field>
          <Field label="ลิงก์วิดีโอ"><Input value={p.video_url ?? ""} onChange={(e) => set("video_url", e.target.value)} placeholder="https://youtube.com/..." /></Field>
          <Field label="การรับประกัน (เดือน)" hint={`เริ่มนับจากวันที่ใน PI ที่ขายออกจากคลัง${p.warranty_months ? ` · ${fmtWarranty(Number(p.warranty_months))}` : ""} · ใช้กับทุกรหัส เว้นแต่ตั้งแยกที่รหัส`}><Input type="number" min="0" max="600" step="1" value={p.warranty_months ?? ""} onChange={(e) => set("warranty_months", (e.target.value === "" ? null : Number(e.target.value)) as Product["warranty_months"])} placeholder="เช่น 144 = 12 ปี" /></Field>
          <Field label="ประกันประสิทธิภาพ (เดือน)" hint={`ถ้ามี เช่น แผงโซลาร์ 15/30 ปี ใส่ 360${p.warranty_months || p.perf_warranty_months ? ` · แสดงเป็น "ประกัน ${fmtWarrantyPair(p.warranty_months != null ? Number(p.warranty_months) : null, p.perf_warranty_months != null ? Number(p.perf_warranty_months) : null)}"` : ""}`}><Input type="number" min="0" max="600" step="1" value={p.perf_warranty_months ?? ""} onChange={(e) => set("perf_warranty_months", (e.target.value === "" ? null : Number(e.target.value)) as Product["perf_warranty_months"])} placeholder="ว่าง = ไม่มี" /></Field>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="สเปกของสินค้า (ทุกรหัสเหมือนกัน)"><SpecEditor value={p.specs} onChange={(v) => set("specs", v)} /></Field>
          <Field label="วางสเปกทีละบรรทัด" hint='รูปแบบ "หัวข้อ: ค่า" แล้วกด เพิ่ม'>
            <Textarea rows={4} value={specPaste} onChange={(e) => setSpecPaste(e.target.value)} placeholder={"กำลังไฟ: 10 kW\nแรงดัน: 400 V"} />
            <button type="button" className="mt-1 text-sm font-semibold text-navy-700 hover:underline" onClick={() => { set("specs", [...p.specs, ...specsFromText(specPaste)]); setSpecPaste(""); }}>เพิ่ม</button>
          </Field>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="font-semibold text-navy-900">รหัสสินค้า (SKU) ในรุ่นนี้</h3>
              <p className="text-xs text-slate-500">รหัสต้องตรงกับคอลัมน์ “รหัสสินค้า” ในไฟล์สต๊อก ทุกรหัสใช้รูปเดียวกัน แต่รายละเอียดและราคาแยกกัน</p>
            </div>
            <div className="flex gap-2">
              <Input className="!w-44" placeholder="ดึงรหัสจากสินค้าอื่น" value={moveSku} onChange={(e) => setMoveSku(e.target.value)} />
              <Button type="button" variant="secondary" onClick={moveIn} disabled={!moveSku.trim()}>ดึงเข้า</Button>
            </div>
          </div>
          <div className="space-y-3">
            {variants.map((v) => (
              <div key={v._key} className="grid gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-8">
                <Field label="รหัสสินค้า" required hint={!v.id && !v.sku.trim() ? <button type="button" className="font-semibold text-navy-700 hover:underline" onClick={() => autoSku(v._key)}>สร้างรหัสให้ (ยังไม่มีในสต๊อก)</button> : undefined}><Input value={v.sku} onChange={(e) => setV(v._key, { sku: e.target.value })} className="font-mono" placeholder="ตามไฟล์สต๊อก" /></Field>
                <div className="lg:col-span-2"><Field label="ชื่อรุ่นย่อย"><Input value={v.name} placeholder={v.sku} onChange={(e) => setV(v._key, { name: e.target.value })} /></Field></div>
                <Field label="ราคาปกติ (บาท)" hint="ว่าง = สอบถามราคา"><Input type="number" min="0" step="0.01" value={v.base_price ?? ""} onChange={(e) => setV(v._key, { base_price: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
                <Field label="หน่วย"><Input value={v.unit} onChange={(e) => setV(v._key, { unit: e.target.value })} /></Field>
                <Field label="ประกันรหัสนี้ (เดือน)" hint={v.warranty_months != null && String(v.warranty_months) !== "" ? fmtWarranty(Number(v.warranty_months)) : "ว่าง = ตามสินค้า"}><Input type="number" min="0" max="600" step="1" value={v.warranty_months ?? ""} onChange={(e) => setV(v._key, { warranty_months: e.target.value === "" ? null : Number(e.target.value) })} placeholder={p.warranty_months ? String(p.warranty_months) : ""} /></Field>
                <Field label="ประสิทธิภาพรหัสนี้ (เดือน)" hint="ว่าง = ตามสินค้า"><Input type="number" min="0" max="600" step="1" value={v.perf_warranty_months ?? ""} onChange={(e) => setV(v._key, { perf_warranty_months: e.target.value === "" ? null : Number(e.target.value) })} placeholder={p.perf_warranty_months ? String(p.perf_warranty_months) : ""} /></Field>
                <div className="flex items-end gap-3 pb-2">
                  <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={v.is_active} onChange={(e) => setV(v._key, { is_active: e.target.checked })} /> เปิดขาย</label>
                  <button type="button" className="ml-auto text-sm text-red-600 hover:underline" onClick={() => { if (v.id) setRemoved((r) => [...r, v.id as string]); setVariants((vs) => vs.filter((x) => x._key !== v._key)); }}>ลบ</button>
                </div>
                <div className="sm:col-span-2 lg:col-span-7"><Field label="รายละเอียดเฉพาะรหัสนี้"><Input value={v.detail ?? ""} onChange={(e) => setV(v._key, { detail: e.target.value })} /></Field></div>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => setVariants((vs) => [...vs, newVariant(vs.length)])} className="text-sm font-semibold text-navy-700 hover:underline">+ เพิ่มรหัสสินค้า</button>
              {pkgs.rows.length > 0 && (
                <Select className="!w-auto max-w-xs !py-1 text-sm" value="" aria-label="ดึงจากแพ็กเกจ" onChange={(e) => addFromPackage(e.target.value)}>
                  <option value="">+ ดึงจากแพ็กเกจที่สร้างไว้…</option>
                  {pkgs.rows.map((pk) => (
                    <option key={pk.id} value={pk.id} disabled={variants.some((v) => v.sku.trim().toUpperCase() === (pk.code ?? "").toUpperCase())}>
                      {pk.code ? `${pk.code} · ` : ""}{pk.name} — {formatBaht(pk.price)}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
        </div>

        <RelatedPicker value={related} onChange={setRelated} products={allProducts.filter((x) => x.id !== p.id)} />

        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.is_published} onChange={(e) => set("is_published", e.target.checked)} /> แสดงบนหน้าเว็บ</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.is_featured} onChange={(e) => set("is_featured", e.target.checked)} /> สินค้าแนะนำ (แสดงก่อน)</label>
          <label className="flex items-center gap-2 text-sm">ลำดับ <Input type="number" className="!w-20" value={p.sort} onChange={(e) => set("sort", Number(e.target.value) || 0)} /></label>
        </div>
        {msg && <Alert tone="green">{msg}</Alert>}
        {err && <Alert>{err}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>บันทึก</Button>
          <Button type="button" variant="ghost" onClick={() => onClose(false)}>ยกเลิก</Button>
          {p.id && <Button type="button" variant="danger" className="ml-auto" onClick={remove}>ลบสินค้า</Button>}
        </div>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Brands & categories
// ---------------------------------------------------------------------------
function BrandsTab() {
  const list = useRows<Brand>(() => supabase.from("brands").select("*").order("sort").order("name"));
  const [edit, setEdit] = useState<Partial<Brand> | null>(null);
  const [groups, setGroups] = useState("");
  const [err, setErr] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!edit) return;
    setErr("");
    const row = {
      name: (edit.name ?? "").trim(),
      // typed slugs are cleaned (Thai, spaces, capitals made the save fail); a taken one gets -2, -3 …
      slug: pickSlug(edit.slug, edit.name ?? "", list.rows.filter((b) => b.id !== edit.id).map((b) => b.slug)),
      logo_url: edit.logo_url || null,
      description: edit.description || null,
      stock_groups: groups.split(",").map((g) => g.trim()).filter(Boolean),
      is_published: edit.is_published ?? true,
      sort: edit.sort ?? 0,
    };
    const { error } = edit.id ? await supabase.from("brands").update(row).eq("id", edit.id) : await supabase.from("brands").insert(row);
    if (error) return setErr(errorMessage(error));
    setEdit(null);
    list.reload();
  }
  async function remove(b: Partial<Brand>) {
    if (!b.id) return;
    const { count } = await supabase.from("products").select("id", { count: "exact", head: true }).eq("brand_id", b.id);
    const warn = count ? `\nสินค้า ${count} รายการของแบรนด์นี้จะกลายเป็น “ไม่มีแบรนด์” (สินค้าไม่ถูกลบ)` : "";
    if (!confirm(`ลบแบรนด์ “${b.name}”?${warn}\nกฎแต้มและรุ่นเคลมของแบรนด์นี้จะถูกลบด้วย ถ้าไม่แน่ใจให้ติ๊กซ่อนแทน`)) return;
    const { error } = await supabase.from("brands").delete().eq("id", b.id);
    if (error) return setErr(errorMessage(error));
    setEdit(null);
    list.reload();
  }
  return (
    <>
      {edit ? (
        <Card className="mb-4">
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="ชื่อแบรนด์" required><Input required value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="slug" hint="อังกฤษตัวเล็ก ตัวเลข - · เว้นว่างได้"><Input value={edit.slug ?? ""} placeholder={slugify(edit.name ?? "brand")} onChange={(e) => setEdit({ ...edit, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} /></Field>
            <Field label="กลุ่มในไฟล์สต๊อก" hint="เช่น SLE-IVT, SLE-SPP"><Input value={groups} onChange={(e) => setGroups(e.target.value)} /></Field>
            <Field label="ลำดับ"><Input type="number" value={edit.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) || 0 })} /></Field>
            <div className="sm:col-span-2"><Field label="โลโก้"><ImageUpload folder="brands" upload={uploadProductFile} size={IMAGE_SIZES.brandLogo} value={edit.logo_url ?? ""} onChange={(v) => setEdit({ ...edit, logo_url: v })} /></Field></div>
            <div className="sm:col-span-2"><Field label="คำอธิบาย"><Textarea rows={2} value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.is_published ?? true} onChange={(e) => setEdit({ ...edit, is_published: e.target.checked })} /> แสดงบนหน้าเว็บ</label>
            {err && <div className="sm:col-span-2 lg:col-span-4"><Alert>{err}</Alert></div>}
            <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><Button type="submit">บันทึก</Button><Button type="button" variant="ghost" onClick={() => setEdit(null)}>ยกเลิก</Button>{edit.id && <Button type="button" variant="danger" className="ml-auto" onClick={() => remove(edit)}>ลบแบรนด์</Button>}</div>
          </form>
        </Card>
      ) : (
        <div className="mb-4"><Button onClick={() => { setEdit({}); setGroups(""); setErr(""); }}>+ เพิ่มแบรนด์</Button></div>
      )}
      {list.loading ? <Loading /> : (
        <Card className="!p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-3">แบรนด์</th><th className="p-3">กลุ่มในไฟล์สต๊อก</th><th className="p-3">สถานะ</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.rows.map((b) => (
                <tr key={b.id}>
                  <td className="p-3 font-medium">{b.name}</td>
                  <td className="p-3 font-mono text-xs">{b.stock_groups.join(", ")}</td>
                  <td className="p-3">{b.is_published ? <Badge tone="green">แสดง</Badge> : <Badge>ซ่อน</Badge>}</td>
                  <td className="p-3 text-right"><button className="font-semibold text-navy-700 hover:underline" onClick={() => { setEdit(b); setGroups(b.stock_groups.join(", ")); setErr(""); }}>แก้ไข</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

function CategoriesTab() {
  const list = useRows<Category>(() => supabase.from("product_categories").select("*").order("sort").order("name"));
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  async function add(e: FormEvent) {
    e.preventDefault();
    setErr("");
    const { error } = await supabase.from("product_categories").insert({ name: name.trim(), slug: pickSlug("", name, list.rows.map((c) => c.slug)), sort: (list.rows.at(-1)?.sort ?? 0) + 10 });
    if (error) return setErr(errorMessage(error));
    setName("");
    list.reload();
  }
  async function rename(c: Category) {
    const n = prompt("ชื่อหมวดหมู่", c.name);
    if (!n || n === c.name) return;
    const { error } = await supabase.from("product_categories").update({ name: n.trim() }).eq("id", c.id);
    if (error) return setErr(errorMessage(error));
    list.reload();
  }
  async function remove(c: Category) {
    if (!confirm(`ลบหมวด “${c.name}”? สินค้าในหมวดนี้จะไม่มีหมวด`)) return;
    const { error } = await supabase.from("product_categories").delete().eq("id", c.id);
    if (error) return setErr(errorMessage(error));
    list.reload();
  }
  return (
    <Card>
      <form onSubmit={add} className="mb-4 flex gap-2">
        <Input placeholder="ชื่อหมวดหมู่ใหม่ (ใช้ภาษาอังกฤษบางส่วนเพื่อให้ได้ slug)" value={name} onChange={(e) => setName(e.target.value)} required />
        <Button type="submit">เพิ่ม</Button>
      </form>
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      <ul className="divide-y divide-slate-100">
        {list.rows.map((c) => (
          <li key={c.id} className="flex items-center justify-between py-2 text-sm">
            <span>{c.name} <span className="font-mono text-xs text-slate-400">{c.slug}</span></span>
            <span className="flex gap-3"><button className="text-navy-700 hover:underline" onClick={() => rename(c)}>เปลี่ยนชื่อ</button><button className="text-red-600 hover:underline" onClick={() => remove(c)}>ลบ</button></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function ProductsAdmin() {
  const { can } = useAuth();
  const [tab, setTab] = useState<"products" | "brands" | "categories">("products");
  const brands = useRows<Brand>(() => supabase.from("brands").select("*").order("sort").order("name"), [tab]);
  const categories = useRows<Category>(() => supabase.from("product_categories").select("*").order("sort").order("name"), [tab]);
  const list = useRows<Product>(() => supabase.from("products").select("*, brands(id, name, slug), product_categories(id, name, slug), product_variants(*)").order("sort").order("name"));
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState("");
  const [params] = useSearchParams();
  const [state, setState] = useState<"" | "published" | "draft" | "nosku" | "noprice">(params.get("nosku") ? "nosku" : "");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return list.rows.filter(
      (p) =>
        (!brand || p.brand_id === brand) &&
        (!state ||
          (state === "nosku" ? !(p.product_variants ?? []).length
            : state === "noprice" ? (p.product_variants ?? []).some((v) => v.base_price == null)
            : (state === "published") === p.is_published)) &&
        (!n || [p.name, p.summary, ...(p.product_variants ?? []).map((v) => v.sku)].join(" ").toLowerCase().includes(n)),
    );
  }, [list.rows, q, brand, state]);

  const [picking, setPicking] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const knownSkus = useMemo(() => new Set(list.rows.flatMap((p) => (p.product_variants ?? []).map((v) => v.sku))), [list.rows]);
  const selling = (p: Product) => (p.product_variants ?? []).some((v) => v.is_active);
  const priceShown = (p: Product) => (p.product_variants ?? []).some((v) => v.show_price !== false);
  const [pricing, setPricing] = useState<Product | null>(null);
  const [importing, setImporting] = useState(false);
  async function excel(kind: string) {
    setErr("");
    if (kind === "import") { setImporting(true); setEditing(null); setPicking(false); return; }
    try { await exportProductSheet(list.rows, brands.rows, categories.rows, kind === "blank"); } catch (x) { setErr(errorMessage(x)); }
  }

  /** แสดง/ซ่อน on the website (products.is_published) and เปิด/ปิดขาย (every SKU's is_active) for one or many products. */
  async function setFlag(ids: string[], what: "publish" | "sell" | "price", on: boolean) {
    if (!ids.length) return;
    setBulkBusy(true);
    setErr("");
    const { error } =
      what === "publish"
        ? await supabase.from("products").update({ is_published: on }).in("id", ids)
        : await supabase.from("product_variants").update(what === "sell" ? { is_active: on } : { show_price: on }).in("product_id", ids);
    setBulkBusy(false);
    if (error) return setErr(errorMessage(error));
    const label = { publish: on ? "แสดงบนเว็บ" : "ซ่อนจากเว็บ", sell: on ? "เปิดขาย" : "ปิดขาย", price: on ? "แสดงราคา" : "ซ่อนราคา" }[what];
    setMsg(`${label} ${ids.length.toLocaleString("th-TH")} รายการแล้ว`);
    list.reload();
  }
  /** set the warranty (months) of many products at once; codes with their own months keep them */
  async function setWarranty(ids: string[]) {
    const v = prompt(`ระยะประกัน (เดือน) ของสินค้า ${ids.length} รายการที่เลือก\nเช่น 144 = 12 ปี · มีประกันประสิทธิภาพด้วยใส่ 180/360 (= 15/30 ปี) · เว้นว่าง = ล้างค่า`);
    if (v === null) return;
    const parts = v.trim() === "" ? [] : v.split("/").map((x) => Math.round(Number(x.trim())));
    if (parts.length > 2 || parts.some((m) => !Number.isFinite(m) || m < 0 || m > 600)) return setErr("กรุณาใส่จำนวนเดือน 0–600 หรือแบบ 180/360");
    const m = parts[0] ?? null, perf = parts[1] ?? null;
    setBulkBusy(true); setErr("");
    const { error } = await supabase.from("products").update({ warranty_months: m, perf_warranty_months: perf }).in("id", ids);
    setBulkBusy(false);
    if (error) return setErr(errorMessage(error));
    setMsg(`ตั้งประกัน ${m == null && perf == null ? "ว่าง" : fmtWarrantyPair(m, perf)} ให้ ${ids.length.toLocaleString("th-TH")} รายการแล้ว`);
    list.reload();
  }
  const toggleCheck = (id: string) => setChecked((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const allChecked = rows.length > 0 && rows.every((p) => checked.has(p.id));
  const ids = rows.filter((p) => checked.has(p.id)).map((p) => p.id);

  return (
    <Gate allow={can("products")}>
      <PageTitle
        title="สินค้า"
        subtitle="แคตตาล็อก รูป สเปก ราคาปกติ และรหัสสินค้าที่ผูกกับสต๊อก"
        actions={tab === "products" && !editing && (
          <>
            <Select className="!h-10 !w-auto" value="" onChange={(e) => { const v = e.target.value; e.target.value = ""; if (v) excel(v); }} aria-label="Excel">
              <option value="">Excel / Template…</option>
              <option value="all">ส่งออกสินค้าทั้งหมด (.xlsx)</option>
              <option value="blank">ดาวน์โหลด Template เปล่า</option>
              <option value="import">นำเข้าจากไฟล์ Excel…</option>
            </Select>
            <Link to="/app/admin/products-grid" className="inline-flex h-10 items-center rounded-xl px-3 text-sm font-semibold text-navy-700 ring-1 ring-slate-300 hover:bg-slate-50">แก้แบบตาราง</Link>
            <Button variant="secondary" onClick={() => { setPicking(true); setMsg(""); }}>+ เพิ่มจากสต๊อก</Button>
            <Button onClick={() => setEditing({})}>+ เพิ่มสินค้า</Button>
          </>
        )}
      />
      <Tabs value={tab} onChange={(t) => { setTab(t); setEditing(null); }} tabs={[{ key: "products", label: "สินค้า" }, { key: "brands", label: "แบรนด์" }, { key: "categories", label: "หมวดหมู่" }]} />
      {tab === "brands" && <BrandsTab />}
      {tab === "categories" && <CategoriesTab />}
      {tab === "products" && (
        <>
          {msg && <div className="mb-4"><Alert tone="green">{msg}</Alert></div>}
          {err && <div className="mb-4"><Alert>{err}</Alert></div>}
          {pricing && <PriceDialog product={pricing} onClose={(saved) => { setPricing(null); if (saved) { setMsg(`บันทึกราคา ${pricing.name} แล้ว`); list.reload(); } }} />}
          {importing && <ProductImport products={list.rows} brands={brands.rows} categories={categories.rows} onClose={(changed) => { setImporting(false); if (changed) { list.reload(); brands.reload(); categories.reload(); setMsg("นำเข้าจาก Excel แล้ว"); } }} />}
          {picking && !editing && (
            <StockPicker
              brands={brands.rows}
              categories={categories.rows}
              knownSkus={knownSkus}
              onClose={() => setPicking(false)}
              onDone={(n) => { setPicking(false); setMsg(`สร้างสินค้า ${n.toLocaleString("th-TH")} รายการแล้ว กด “แก้ไข” เพื่อใส่รูป รายละเอียด และราคา รหัสที่เป็นรุ่นเดียวกันรวมได้ด้วยปุ่ม “ดึงเข้า”`); list.reload(); brands.reload(); }}
            />
          )}
          {editing && (
            <ProductEditor key={editing.id ?? ("_copyOf" in editing ? `copy:${editing.name}` : "new")} initial={editing} brands={brands.rows} categories={categories.rows} takenSlugs={list.rows.map((x) => x.slug)} allProducts={list.rows} onClose={(saved) => { setEditing(null); if (saved) list.reload(); }} />
          )}
          <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <Input type="search" placeholder="ค้นหาชื่อหรือรหัสสินค้า" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">ทุกแบรนด์</option>
              {brands.rows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <Select value={state} onChange={(e) => setState(e.target.value as typeof state)}>
              <option value="">ทุกสถานะ</option>
              <option value="published">แสดงบนเว็บ</option>
              <option value="draft">ซ่อนอยู่</option>
              <option value="nosku">ยังไม่มีรหัสสินค้า</option>
              <option value="noprice">มีรหัสที่ยังไม่มีราคา</option>
            </Select>
          </div>
          {list.loading ? (
            <Loading />
          ) : rows.length ? (
            <Card className="!p-0">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
                <label className="flex items-center gap-2 font-medium text-slate-600">
                  <input type="checkbox" checked={allChecked} onChange={() => setChecked(allChecked ? new Set() : new Set(rows.map((p) => p.id)))} />
                  {ids.length ? `เลือก ${ids.length.toLocaleString("th-TH")} รายการ` : `${rows.length.toLocaleString("th-TH")} รายการ`}
                </label>
                {ids.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "publish", true)}>แสดงบนเว็บ</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "publish", false)}>ซ่อน</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "sell", true)}>เปิดขาย</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "sell", false)}>ปิดขาย</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "price", true)}>แสดงราคา</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setFlag(ids, "price", false)}>ซ่อนราคา</Button>
                    <Button variant="secondary" disabled={bulkBusy} onClick={() => setWarranty(ids)}>ตั้งประกัน…</Button>
                    <button type="button" onClick={() => setChecked(new Set())} className="px-2 text-slate-500 hover:text-navy-800">ยกเลิก</button>
                  </div>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {rows.map((p) => {
                  const vs = p.product_variants ?? [];
                  const prices = vs.map((v) => v.base_price).filter((x): x is number => x != null);
                  const on = selling(p);
                  const sp = vs.map((v) => specialPrice(v)).filter((x): x is number => x != null);
                  return (
                    <li key={p.id} className={cx("flex items-center gap-3 p-3", checked.has(p.id) && "bg-navy-50/60")}>
                      <input type="checkbox" checked={checked.has(p.id)} onChange={() => toggleCheck(p.id)} aria-label={p.name} />
                      <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
                        {productImage(p) ? <img src={productImage(p)} alt="" className="h-full w-full object-contain" /> : <BoxIcon className="text-slate-300" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={cx("truncate font-semibold", p.is_published ? "text-navy-900" : "text-slate-400")}>{p.name}</p>
                        {vs.length ? <p className="truncate font-mono text-xs text-slate-500">{vs.map((v) => v.sku).join(" · ")}</p> : <p className="text-xs font-semibold text-amber-700">ยังไม่มีรหัสสินค้า: ตั้งราคา/โปร/แพ็กเกจไม่ได้ กด “แก้ไข” → “+ เพิ่มรหัสสินค้า”</p>}
                        <p className="text-xs text-slate-500">
                          {p.brands?.name ?? "ไม่มีแบรนด์"}{p.product_categories && ` · ${p.product_categories.name}`} ·{" "}
                          <span className={cx(sp.length > 0 && "text-slate-400 line-through")}>{prices.length ? formatBaht(Math.min(...prices)) : "ไม่มีราคา"}</span>
                          {sp.length > 0 && <span className="ml-1 font-semibold text-red-600">ราคาพิเศษ {formatBaht(Math.min(...sp))}</span>}
                          {!priceShown(p) && vs.length > 0 && <span className="ml-1 font-semibold text-amber-700">· ซ่อนราคา</span>}
                          {" · "}{p.warranty_months != null || p.perf_warranty_months != null ? <span>ประกัน {fmtWarrantyPair(p.warranty_months, p.perf_warranty_months)}</span> : <span className="text-amber-700">ยังไม่ตั้งประกัน</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                        <Toggle on={p.is_published} disabled={bulkBusy} onChange={(v) => setFlag([p.id], "publish", v)} label={p.is_published ? "แสดง" : "ซ่อน"} />
                        {vs.length > 0 && <Toggle on={on} disabled={bulkBusy} onChange={(v) => setFlag([p.id], "sell", v)} label={on ? "เปิดขาย" : "ปิดขาย"} />}
                        {vs.length > 0 && (
                          <button type="button" onClick={() => setPricing(p)} className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-100 hover:bg-red-100 sm:ml-1">
                            ราคา / ส่วนลด
                          </button>
                        )}
                        <button onClick={() => { setEditing(p); setPicking(false); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="text-sm font-semibold text-navy-700 hover:underline sm:ml-2">แก้ไข</button>
                        <button onClick={() => { setEditing(duplicateOf(p)); setPicking(false); setMsg(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} title="สร้างสินค้าใหม่โดยคัดลอกจากสินค้านี้" className="text-sm font-semibold text-slate-600 hover:text-navy-700 hover:underline sm:ml-2">ทำซ้ำ</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : (
            <Empty>{list.rows.length ? "ไม่พบสินค้าตามเงื่อนไข" : "ยังไม่มีสินค้า ซิงก์สต๊อกก่อน แล้วกด “เพิ่มจากสต๊อก” หรือเพิ่มสินค้าเอง"}</Empty>
          )}
        </>
      )}
    </Gate>
  );
}

/** Small on/off switch with its current state as the label. */
function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 disabled:opacity-50">
      <span className={cx("relative h-5 w-9 rounded-full transition", on ? "bg-emerald-500" : "bg-slate-300")}>
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", on ? "left-[1.125rem]" : "left-0.5")} />
      </span>
      <span className="w-12">{label}</span>
    </button>
  );
}
