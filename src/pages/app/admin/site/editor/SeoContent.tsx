// Content form for the "บล็อก SEO" node type. Driven entirely by KINDS[kind].fields, so adding a field to a
// kind in lib/seo/blocks.ts shows up here with no extra code.
import { useEffect, useState } from "react";
import { supabase } from "../../../../../lib/supabase";
import { KINDS, type FieldDef, type SeoKind } from "../../../../../lib/seo/blocks";
import type { SiteNode } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Opt = [string, string];
interface Options { products: Opt[]; brands: Opt[]; experts: Opt[]; refs: Opt[]; categories: Opt[] }
let cache: Promise<Options> | null = null;
function loadOptions(): Promise<Options> {
  cache ??= Promise.all([
    supabase.from("products").select("slug,name,is_published").order("name"),
    supabase.from("brands").select("slug,name").order("name"),
    supabase.from("seo_experts").select("id,full_name,is_published").order("sort"),
    supabase.from("seo_references").select("id,title,is_public").order("title"),
    supabase.from("product_categories").select("slug,name").order("sort"),
  ]).then(([p, b, x, r, c]) => ({
    products: (p.data ?? []).map((v: any) => [v.slug, v.name + (v.is_published ? "" : " (ยังไม่เผยแพร่)")]),
    brands: (b.data ?? []).map((v: any) => [v.slug, v.name]),
    experts: (x.data ?? []).map((v: any) => [v.id, v.full_name + (v.is_published ? "" : " (ไม่แสดงบนเว็บ)")]),
    refs: (r.data ?? []).map((v: any) => [v.id, v.title + (v.is_public ? "" : " (ภายใน)")]),
    categories: (c.data ?? []).map((v: any) => [v.slug, v.name]),
  }));
  return cache;
}

const field = "block w-full rounded-md border-0 px-2.5 py-1.5 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600";
const setP = (id: string, patch: Record<string, unknown>) => useEditor.getState().updateProps(id, patch);

export function SeoContent({ n }: { n: SiteNode }) {
  const kind = n.props.kind as SeoKind;
  const def = KINDS[kind];
  const [opts, setOpts] = useState<Options | null>(null);
  useEffect(() => { loadOptions().then(setOpts).catch(() => setOpts({ products: [], brands: [], experts: [], refs: [], categories: [] })); }, []);
  if (!def) return <p className="text-slate-500">ไม่รู้จักบล็อกชนิดนี้</p>;
  return (
    <>
      <div className="rounded-lg bg-sky-50 p-2.5 text-xs text-sky-900">
        <p className="font-semibold">{def.label}</p>
        <p>{def.desc}</p>
        <p className="mt-1 text-sky-700">เนื้อหานี้จะแสดงเหมือนกันทั้งบนเว็บและใน HTML ที่ Google/AI อ่าน ห้ามใส่ข้อมูลที่ยังไม่ได้ตรวจสอบ</p>
      </div>
      {def.fields.map((f) => (
        <FieldInput key={f.key} f={f} value={n.props[f.key]} opts={opts} onChange={(v) => setP(n.id, { [f.key]: v })} />
      ))}
    </>
  );
}

function FieldInput({ f, value, onChange, opts }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; opts: Options | null }) {
  const sv = typeof value === "string" ? value : "";
  const av = Array.isArray(value) ? value : [];
  let input: React.ReactNode;
  const pick = (list: Opt[] | undefined, empty = "— ไม่เลือก —") => (
    <select value={sv} onChange={(e) => onChange(e.target.value)} className={field}>
      <option value="">{opts ? empty : "กำลังโหลด…"}</option>
      {(list ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      {sv && !(list ?? []).some(([v]) => v === sv) && <option value={sv}>{sv} (ไม่พบ)</option>}
    </select>
  );
  const multi = (list: Opt[] | undefined) => (
    <div className="space-y-1.5">
      {av.map((v: string, k: number) => (
        <div key={`${v}-${k}`} className="flex items-center gap-1.5 rounded bg-slate-50 px-2 py-1 text-xs">
          <span className="flex-1 truncate">{(list ?? []).find(([x]) => x === v)?.[1] ?? v}</span>
          <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => onChange(av.filter((_: unknown, i: number) => i !== k))}>×</button>
        </div>
      ))}
      <select value="" onChange={(e) => e.target.value && onChange([...av, e.target.value])} className={field}>
        <option value="">+ เพิ่ม…</option>
        {(list ?? []).filter(([v]) => !av.includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
  switch (f.type) {
    case "textarea": input = <textarea rows={3} value={sv} onChange={(e) => onChange(e.target.value)} className={field} />; break;
    case "md": input = <textarea rows={10} value={sv} onChange={(e) => onChange(e.target.value)} className={`${field} font-mono text-xs`} />; break;
    case "select": input = (
      <select value={sv} onChange={(e) => onChange(e.target.value)} className={field}>
        {(f.options ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ); break;
    case "date": input = <input type="date" value={sv} onChange={(e) => onChange(e.target.value)} className={field} />; break;
    case "color": input = (
      <div className="flex items-center gap-2">
        <input type="color" value={sv || "#102f57"} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 rounded" />
        <input value={sv} onChange={(e) => onChange(e.target.value)} className={field} placeholder="#102f57" />
      </div>
    ); break;
    case "product": input = pick(opts?.products); break;
    case "brand": input = pick(opts?.brands); break;
    case "expert": input = pick(opts?.experts); break;
    case "category": input = pick(opts?.categories); break;
    case "products": input = multi(opts?.products); break;
    case "refs": input = multi(opts?.refs); break;
    case "list": input = <ListInput f={f} value={av} onChange={onChange} />; break;
    default: input = <input value={sv} onChange={(e) => onChange(e.target.value)} className={field} placeholder={f.type === "url" ? "/ลิงก์ หรือ https://…" : ""} />;
  }
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{f.label}</span>
      {input}
      {f.hint && <span className="block text-[11px] text-slate-400">{f.hint}</span>}
    </label>
  );
}

function ListInput({ f, value, onChange }: { f: FieldDef; value: any[]; onChange: (v: unknown) => void }) {
  const items = value.filter((x) => x && typeof x === "object");
  const patch = (k: number, p: Record<string, unknown>) => onChange(items.map((x, i) => (i === k ? { ...x, ...p } : x)));
  const move = (k: number, d: number) => { const a = [...items]; const [x] = a.splice(k, 1); a.splice(k + d, 0, x); onChange(a); };
  const btn = "grid h-6 w-6 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30";
  return (
    <div className="space-y-2">
      {items.map((it, k) => (
        <div key={k} className="space-y-1.5 rounded-lg p-2 ring-1 ring-slate-200">
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <span className="flex-1">#{k + 1}</span>
            <button type="button" className={btn} disabled={k === 0} onClick={() => move(k, -1)}>↑</button>
            <button type="button" className={btn} disabled={k === items.length - 1} onClick={() => move(k, 1)}>↓</button>
            <button type="button" className={`${btn} hover:text-red-600`} onClick={() => onChange(items.filter((_, i) => i !== k))}>×</button>
          </div>
          {(f.item ?? []).map((sf) =>
            sf.type === "textarea" ? (
              <textarea key={sf.key} rows={2} placeholder={sf.label} value={typeof it[sf.key] === "string" ? it[sf.key] : ""} onChange={(e) => patch(k, { [sf.key]: e.target.value })} className={field} />
            ) : (
              <input key={sf.key} placeholder={sf.label} value={typeof it[sf.key] === "string" ? it[sf.key] : ""} onChange={(e) => patch(k, { [sf.key]: e.target.value })} className={field} />
            ),
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, Object.fromEntries((f.item ?? []).map((sf) => [sf.key, ""]))])} className="w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-xs font-medium text-navy-700 hover:bg-slate-50">+ เพิ่มรายการ</button>
    </div>
  );
}
