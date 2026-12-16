// SEO per page: every public URL (existing pages, products, brands, packages, courses, portfolio, builder pages)
// with an editor for its SEO settings, live Google / social preview, SEO Analyzer, AI Citation Readiness and JSON-LD.
import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, Select, Textarea, cx } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { analyzeSeo, citationReadiness, validateJsonLd, type PageModel, type SeoOverride } from "../../../../lib/seo/core";
import { listPublicUrls, resolvePage, type SiteCtx, type UrlEntry } from "../../../../lib/seo/resolve";
import { askAi, pageText, type AiResult, type MetaSuggestion } from "../../../../lib/seo/monitor";
import { deleteOverride, entityCompleteness, fetchServedHtml, loadCtx, loadOverride, publicFetch, saveOverride, withDraft, type ScanResult } from "../../../../lib/seo/admin";

const GROUP_LABEL: Record<UrlEntry["group"], string> = { pages: "หน้าหลัก / หน้าที่สร้าง", products: "สินค้า แบรนด์ แพ็กเกจ", training: "หลักสูตรอบรม", portfolio: "ผลงาน" };
const scoreTone = (n: number) => (n >= 80 ? "green" : n >= 60 ? "amber" : "red") as "green" | "amber" | "red";

export function PagesTab({ scan }: { scan: ScanResult | null }) {
  const [urls, setUrls] = useState<UrlEntry[] | null>(null);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [open, setOpen] = useState<UrlEntry | null>(null);
  const [overrides, setOverrides] = useState<Set<string>>(new Set());
  const loadList = () => {
    listPublicUrls(publicFetch).then(setUrls);
    supabase.from("seo_pages").select("path").then(({ data }) => setOverrides(new Set((data ?? []).map((r) => r.path as string))));
  };
  useEffect(loadList, []);
  const byPath = useMemo(() => new Map((scan?.rows ?? []).map((r) => [r.path, r])), [scan]);
  if (!urls) return <Loading />;
  const list = urls.filter((u) => (!group || u.group === group) && (!q || (u.label + u.path).toLowerCase().includes(q.toLowerCase())));
  return (
    <Card className="p-0">
      <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
        <Input placeholder="ค้นหาชื่อหน้า หรือ URL" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={group} onChange={(e) => setGroup(e.target.value)} className="max-w-xs">
          <option value="">ทุกกลุ่ม ({urls.length})</option>
          {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v} ({urls.filter((u) => u.group === k).length})</option>)}
        </Select>
        {!scan && <p className="self-center text-xs text-slate-500">กด “เริ่มสแกน” ในแท็บภาพรวมเพื่อดูคะแนนของทุกหน้า</p>}
      </div>
      {list.length === 0 ? <div className="p-6"><Empty>ไม่พบหน้า</Empty></div> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr><th className="px-4 py-2">หน้า</th><th className="px-2 py-2">SEO</th><th className="px-2 py-2">AI</th><th className="px-2 py-2">สถานะ</th><th className="px-4 py-2" /></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((u) => {
                const s = byPath.get(u.path);
                return (
                  <tr key={u.path} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <p className="font-medium text-slate-800">{u.label}</p>
                      <p className="text-xs text-slate-500">{u.path}{overrides.has(u.path) && <span className="ml-2 text-navy-600">· ตั้งค่า SEO แล้ว</span>}</p>
                    </td>
                    <td className="px-2 py-2">{s ? <Badge tone={scoreTone(s.seo)}>{s.seo}</Badge> : "-"}</td>
                    <td className="px-2 py-2">{s ? <Badge tone={scoreTone(s.ai)}>{s.ai}</Badge> : "-"}</td>
                    <td className="px-2 py-2 text-xs">{s ? (s.index ? <span className="text-emerald-700">Index</span> : <span className="text-amber-700">Noindex</span>) : ""}{s && s.problems.length > 0 && <span className="ml-1 text-slate-500">· {s.problems.length} จุดควรแก้</span>}</td>
                    <td className="px-4 py-2 text-right"><Button variant="secondary" className="px-3 py-1.5" onClick={() => setOpen(u)}>แก้ SEO</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {open && <PageEditor entry={open} onClose={() => { setOpen(null); loadList(); }} />}
    </Card>
  );
}

// ---------------------------------------------------------------------------
type Form = Required<Pick<SeoOverride, "path">> & Omit<SeoOverride, "path">;
const EMPTY = (path: string): Form => ({ path, title: "", description: "", primary_keyword: "", keywords: [], canonical_url: "", robots_index: true, robots_follow: true, og_title: "", og_description: "", og_image: "", image_alt: "", breadcrumb_label: "", hreflang: [], in_sitemap: true, sitemap_priority: null, sitemap_changefreq: null, author_id: null, reviewer_id: null, reviewed_at: null, review_due: null });
const n = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
function toRow(f: Form): SeoOverride {
  return {
    ...f, title: n(f.title), description: n(f.description), primary_keyword: n(f.primary_keyword), canonical_url: n(f.canonical_url),
    og_title: n(f.og_title), og_description: n(f.og_description), og_image: n(f.og_image), image_alt: n(f.image_alt), breadcrumb_label: n(f.breadcrumb_label),
    keywords: (f.keywords ?? []).map((k) => k.trim()).filter(Boolean), reviewed_at: n(f.reviewed_at), review_due: n(f.review_due), updated_at: undefined,
  };
}

function PageEditor({ entry, onClose }: { entry: UrlEntry; onClose: () => void }) {
  const { can } = useAuth();
  const editable = can("seo") && !entry.path.includes("?");
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState(false);
  const [ctx, setCtx] = useState<SiteCtx | null>(null);
  const [model, setModel] = useState<PageModel | null>(null);
  const [experts, setExperts] = useState<{ id: string; full_name: string }[]>([]);
  const [view, setView] = useState<"google" | "social" | "analyzer" | "ai" | "jsonld" | "html">("google");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([loadCtx(), entry.path.includes("?") ? null : loadOverride(entry.path), supabase.from("seo_experts").select("id, full_name").order("sort")])
      .then(([c, ov, ex]) => { setCtx(c); setForm({ ...EMPTY(entry.path), ...(ov ?? {}) } as Form); setSaved(!!ov); setExperts((ex.data ?? []) as { id: string; full_name: string }[]); })
      .catch((e) => setErr(errorMessage(e)));
  }, [entry.path]);
  // live preview with the unsaved form
  useEffect(() => {
    if (!ctx || !form) return;
    const t = setTimeout(() => {
      resolvePage(withDraft(publicFetch, entry.path, toRow(form)), ctx, new URL(entry.path, ctx.siteUrl)).then(setModel).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [ctx, form, entry.path]);
  if (err) return <Modal open onClose={onClose} title={entry.label}><Alert>{err}</Alert></Modal>;
  if (!form || !ctx) return <Modal open onClose={onClose} title={entry.label}><Loading /></Modal>;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm({ ...form, [k]: v });
  const save = async () => {
    setBusy(true); setErr("");
    try { await saveOverride(toRow(form)); setSaved(true); onClose(); } catch (e) { setErr(errorMessage(e)); }
    setBusy(false);
  };
  const reset = async () => {
    setBusy(true);
    try { await deleteOverride(entry.path); onClose(); } catch (e) { setErr(errorMessage(e)); }
    setBusy(false);
  };
  const tl = (model?.fullTitle ?? "").length;
  const dl = (model?.description ?? "").length;
  return (
    <Modal open onClose={onClose} title={`SEO: ${entry.label}`} wide="full"
      footer={editable && <>
        {saved && <Button variant="ghost" onClick={reset} loading={busy}>ล้างค่า (ใช้ค่าอัตโนมัติ)</Button>}
        <Button variant="secondary" onClick={onClose}>ยกเลิก</Button>
        <Button onClick={save} loading={busy}>บันทึก</Button>
      </>}>
      {err && <div className="mb-3"><Alert>{err}</Alert></div>}
      {entry.path.includes("?") && <div className="mb-3"><Alert tone="navy">หน้านี้สร้างจากข้อมูลแบรนด์/หมวดหมู่ แก้ชื่อและคำอธิบายได้ที่เมนูสินค้า (ข้อมูลจากฐานข้อมูลเดิมเป็นแหล่งเดียว)</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <fieldset disabled={!editable} className="space-y-3">
          <p className="text-xs text-slate-500">เว้นว่าง = ใช้ค่าที่ระบบสร้างจากข้อมูลจริงของหน้า · URL: <a className="text-navy-700 underline" href={entry.path} target="_blank" rel="noreferrer">{entry.path}</a></p>
          {model && <AiMeta path={entry.path} model={model} keyword={form.primary_keyword ?? ""} onApply={(x) => setForm({ ...form, title: x.title, description: x.description, primary_keyword: form.primary_keyword || x.primary_keyword, keywords: form.keywords?.length ? form.keywords : x.keywords })} />}
          <Field label={`SEO Title (${tl} ตัวอักษรหลังเติมชื่อเว็บ)`} hint="แนะนำ 15–65 ตัวอักษร"><Input value={form.title ?? ""} onChange={(e) => set("title", e.target.value)} placeholder={model?.title} /></Field>
          <Field label={`Meta Description (${dl})`} hint="แนะนำ 60–160 ตัวอักษร"><Textarea rows={3} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder={model?.description} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Primary Keyword"><Input value={form.primary_keyword ?? ""} onChange={(e) => set("primary_keyword", e.target.value)} /></Field>
            <Field label="Related Keywords" hint="คั่นด้วย ,"><Input value={(form.keywords ?? []).join(", ")} onChange={(e) => set("keywords", e.target.value.split(","))} /></Field>
          </div>
          <details className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200" open>
            <summary className="cursor-pointer text-sm font-medium text-navy-800">Index, Canonical และ Sitemap</summary>
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.robots_index !== false} onChange={(e) => set("robots_index", e.target.checked)} /> อนุญาตให้ Index</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.robots_follow !== false} onChange={(e) => set("robots_follow", e.target.checked)} /> Follow ลิงก์</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.in_sitemap !== false} onChange={(e) => set("in_sitemap", e.target.checked)} /> อยู่ใน Sitemap</label>
              </div>
              <Field label="Canonical URL" hint="เว้นว่าง = URL ของหน้านี้ ใส่เมื่อหน้านี้ซ้ำกับหน้าอื่น"><Input value={form.canonical_url ?? ""} onChange={(e) => set("canonical_url", e.target.value)} placeholder={model?.canonical} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Sitemap Priority"><Select value={form.sitemap_priority ?? ""} onChange={(e) => set("sitemap_priority", e.target.value === "" ? null : Number(e.target.value))}><option value="">อัตโนมัติ</option>{[1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1].map((v) => <option key={v} value={v}>{v}</option>)}</Select></Field>
                <Field label="Change frequency"><Select value={form.sitemap_changefreq ?? ""} onChange={(e) => set("sitemap_changefreq", e.target.value || null)}><option value="">อัตโนมัติ</option>{["daily", "weekly", "monthly", "yearly"].map((v) => <option key={v}>{v}</option>)}</Select></Field>
              </div>
              <Field label="Hreflang (ภาษาอื่นของหน้านี้)" hint="บรรทัดละ 1 ภาษา เช่น en https://…/en/products/x (ภาษาไทยใส่ให้อัตโนมัติ)">
                <Textarea rows={2} value={(form.hreflang ?? []).map((h) => `${h.lang} ${h.href}`).join("\n")} onChange={(e) => set("hreflang", e.target.value.split("\n").map((l) => l.trim().split(/\s+/)).filter((p) => p.length === 2).map(([lang, href]) => ({ lang, href })))} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="SEO Title ภาษาอังกฤษ"><Input value={form.title_en ?? ""} onChange={(e) => set("title_en", e.target.value)} /></Field>
                <Field label="Description ภาษาอังกฤษ"><Input value={form.description_en ?? ""} onChange={(e) => set("description_en", e.target.value)} /></Field>
              </div>
            </div>
          </details>
          <details className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
            <summary className="cursor-pointer text-sm font-medium text-navy-800">Social Preview, รูปภาพ และ Breadcrumb</summary>
            <div className="mt-3 space-y-3">
              <Field label="OG Title"><Input value={form.og_title ?? ""} onChange={(e) => set("og_title", e.target.value)} placeholder={model?.ogTitle} /></Field>
              <Field label="OG Description"><Textarea rows={2} value={form.og_description ?? ""} onChange={(e) => set("og_description", e.target.value)} /></Field>
              <Field label="OG Image URL" hint="1200×630 px · เว้นว่าง = รูปหลักของหน้า"><Input value={form.og_image ?? ""} onChange={(e) => set("og_image", e.target.value)} placeholder={model?.ogImage} /></Field>
              <Field label="Image Alt Text (รูปหลัก)"><Input value={form.image_alt ?? ""} onChange={(e) => set("image_alt", e.target.value)} placeholder={model?.imageAlt} /></Field>
              <Field label="ชื่อใน Breadcrumb"><Input value={form.breadcrumb_label ?? ""} onChange={(e) => set("breadcrumb_label", e.target.value)} /></Field>
            </div>
          </details>
          <details className="rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200" open>
            <summary className="cursor-pointer text-sm font-medium text-navy-800">ความน่าเชื่อถือ (ผู้เขียน ผู้ตรวจ วันที่ตรวจข้อมูล)</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="ผู้เขียน"><Select value={form.author_id ?? ""} onChange={(e) => set("author_id", e.target.value || null)}><option value="">-</option>{experts.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</Select></Field>
              <Field label="ผู้ตรวจข้อมูล"><Select value={form.reviewer_id ?? ""} onChange={(e) => set("reviewer_id", e.target.value || null)}><option value="">-</option>{experts.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</Select></Field>
              <Field label="ตรวจสอบข้อมูลล่าสุด"><div className="flex gap-2"><Input type="date" value={form.reviewed_at ?? ""} onChange={(e) => set("reviewed_at", e.target.value)} /><Button type="button" variant="secondary" className="px-3" onClick={() => set("reviewed_at", new Date().toISOString().slice(0, 10))}>วันนี้</Button></div></Field>
              <Field label="กำหนดทบทวนครั้งถัดไป"><Input type="date" value={form.review_due ?? ""} onChange={(e) => set("review_due", e.target.value)} /></Field>
            </div>
            {experts.length === 0 && <p className="mt-2 text-xs text-slate-500">เพิ่มรายชื่อผู้เชี่ยวชาญได้ที่แท็บ “ผู้เชี่ยวชาญและแหล่งอ้างอิง”</p>}
          </details>
        </fieldset>

        <div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {([["google", "Google Preview"], ["social", "Social Preview"], ["analyzer", "SEO Analyzer"], ["ai", "AI Citation Readiness"], ["jsonld", "JSON-LD"], ["html", "HTML ที่ Crawler เห็น"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setView(k)} className={cx("rounded-full px-3 py-1 text-xs font-medium", view === k ? "bg-navy-800 text-white" : "bg-slate-100 text-slate-600")}>{l}</button>
            ))}
          </div>
          {!model ? <Loading /> : <Preview view={view} model={model} ctx={ctx} />}
        </div>
      </div>
    </Modal>
  );
}

function Preview({ view, model: m, ctx }: { view: string; model: PageModel; ctx: SiteCtx }) {
  if (view === "google") {
    const url = m.canonical.replace(/^https?:\/\//, "").replace(/\//g, " › ").replace(/ › $/, "");
    return (
      <div className="space-y-4">
        {[["คอมพิวเตอร์", "max-w-[600px]"], ["มือถือ", "max-w-[360px]"]].map(([l, w]) => (
          <div key={l}>
            <p className="mb-1 text-xs text-slate-500">{l}</p>
            <div className={cx("rounded-xl bg-white p-4 shadow ring-1 ring-slate-200", w)}>
              <p className="truncate text-xs text-slate-600">{ctx.siteName} · {url}</p>
              <p className="mt-1 line-clamp-2 text-lg leading-snug text-[#1a0dab]">{m.fullTitle}</p>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{m.description || <i className="text-red-500">ไม่มี Description: Google จะดึงข้อความในหน้ามาแทน</i>}</p>
            </div>
          </div>
        ))}
        {!m.index && <Alert tone="amber">หน้านี้เป็น Noindex จะไม่แสดงในผลค้นหา</Alert>}
      </div>
    );
  }
  if (view === "social") {
    return (
      <div className="max-w-[500px] overflow-hidden rounded-xl bg-white shadow ring-1 ring-slate-200">
        {m.ogImage ? <img src={m.ogImage} alt={m.imageAlt} className="aspect-[1.91/1] w-full bg-slate-100 object-cover" /> : <div className="grid aspect-[1.91/1] place-items-center bg-slate-100 text-sm text-slate-400">ไม่มีรูป OG Image</div>}
        <div className="bg-slate-50 p-3">
          <p className="text-xs uppercase text-slate-500">{m.canonical.replace(/^https?:\/\//, "").split("/")[0]}</p>
          <p className="font-semibold text-slate-900">{m.ogTitle}</p>
          <p className="line-clamp-2 text-sm text-slate-600">{m.ogDescription}</p>
        </div>
      </div>
    );
  }
  if (view === "analyzer") {
    const a = analyzeSeo(m);
    return <Checks title={`SEO Score ${a.score}/100`} checks={a.checks} />;
  }
  if (view === "ai") {
    const r = citationReadiness(m, { crawlers: ctx.cfg.crawlers, entityComplete: entityCompleteness(ctx.company, ctx.entity).complete });
    return (
      <div className="space-y-3">
        <p className="text-sm"><b className="text-2xl text-navy-900">{r.score}</b>/100 <span className="text-xs text-slate-500">คะแนนประเมินภายในระบบ ไม่ใช่คะแนนจาก ChatGPT, Gemini, Copilot หรือ Perplexity</span></p>
        {r.parts.map((p) => <Checks key={p.key} title={`${p.label} ${p.score}/25`} checks={p.checks} />)}
      </div>
    );
  }
  if (view === "jsonld") {
    const issues = validateJsonLd(m.jsonLd);
    return (
      <div className="space-y-2">
        {issues.length === 0 ? <Alert tone="green">ไม่พบข้อผิดพลาดของ Structured Data</Alert> : issues.map((i, k) => <p key={k} className={cx("text-sm", i.level === "error" ? "text-red-600" : "text-amber-700")}>{i.level === "error" ? "✕" : "!"} {i.msg}</p>)}
        <p className="text-xs text-slate-500">ตรวจกับ Google ได้หลังเผยแพร่: <a className="text-navy-700 underline" target="_blank" rel="noreferrer" href={`https://search.google.com/test/rich-results?url=${encodeURIComponent(m.canonical)}`}>Rich Results Test</a> · <a className="text-navy-700 underline" target="_blank" rel="noreferrer" href={`https://validator.schema.org/#url=${encodeURIComponent(m.canonical)}`}>Schema.org Validator</a></p>
        <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(m.jsonLd, null, 2)}</pre>
      </div>
    );
  }
  return <ServedHtml path={m.path} />;
}

function ServedHtml({ path }: { path: string }) {
  const [r, setR] = useState<Awaited<ReturnType<typeof fetchServedHtml>> | null>(null);
  useEffect(() => { fetchServedHtml(path).then(setR); }, [path]);
  if (!r) return <Loading />;
  const head = r.html.split("</head>")[0] ?? "";
  return (
    <div className="space-y-2">
      <p className="text-sm">HTTP {r.status} · {r.edge ? <Badge tone="green">Server-rendered โดย SEO Center</Badge> : <Badge tone="amber">ยังไม่ผ่าน Edge (ดูได้บน Netlify เท่านั้น)</Badge>}</p>
      <p className="text-xs text-slate-500">ฉบับที่ Crawler ได้รับจริงจากเว็บไซต์ (ข้อมูลที่บันทึกแล้วเท่านั้น อาจช้ากว่าการบันทึกไม่เกิน 5 นาทีเพราะแคช)</p>
      <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{head}</pre>
    </div>
  );
}

function Checks({ title, checks }: { title: string; checks: { id: string; ok: boolean; label: string; tip: string; level: string }[] }) {
  return (
    <div className="rounded-lg ring-1 ring-slate-200">
      <p className="border-b border-slate-100 px-3 py-2 text-sm font-semibold text-navy-900">{title}</p>
      <ul className="divide-y divide-slate-100">
        {checks.map((c) => (
          <li key={c.id} className="flex gap-2 px-3 py-2 text-sm">
            <span className={c.ok ? "text-emerald-600" : c.level === "info" ? "text-slate-400" : "text-amber-600"}>{c.ok ? "✓" : "!"}</span>
            <span><span className="text-slate-800">{c.label}</span>{!c.ok && <span className="block text-xs text-slate-500">{c.tip}</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// AI writing assistant: drafts a title + description from the page's own public content.
// It only fills the form; a person reads it and presses บันทึก.
function AiMeta({ path, model, keyword, onApply }: { path: string; model: PageModel; keyword: string; onApply: (x: MetaSuggestion) => void }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AiResult<MetaSuggestion> | null>(null);
  const run = async () => {
    setBusy(true);
    setRes(await askAi<MetaSuggestion>("meta", path, `${model.h1}\n${pageText(model.bodyHtml)}`, { keyword }));
    setBusy(false);
  };
  return (
    <div className="rounded-lg bg-violet-50 p-3 text-sm ring-1 ring-violet-200">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-violet-900">ผู้ช่วย AI ร่าง Title และ Description จากเนื้อหาจริงของหน้านี้ (ร่างเท่านั้น ตรวจก่อนบันทึก)</span>
        <Button type="button" variant="secondary" className="px-3 py-1" loading={busy} onClick={run}>✨ ให้ AI ร่าง</Button>
      </div>
      {res && !res.ok && <p className={res.notConnected ? "mt-2 text-amber-700" : "mt-2 text-red-700"}>{res.notConnected ? `Not Connected: ${res.error}` : res.error}</p>}
      {res?.ok && (
        <div className="mt-2 space-y-1 rounded-md bg-white p-2.5 ring-1 ring-violet-100">
          <p><b>Title:</b> {res.result.title} <span className="text-xs text-slate-400">({res.result.title.length})</span></p>
          <p><b>Description:</b> {res.result.description} <span className="text-xs text-slate-400">({res.result.description.length})</span></p>
          <p className="text-xs text-slate-500">Keyword: {res.result.primary_keyword} · {res.result.keywords.join(", ")}</p>
          {res.result.notes && <p className="text-xs text-slate-500">หมายเหตุจาก AI: {res.result.notes}</p>}
          <Button type="button" className="mt-1 px-3 py-1" onClick={() => onApply(res.result)}>ใช้ร่างนี้ในฟอร์ม</Button>
        </div>
      )}
    </div>
  );
}
