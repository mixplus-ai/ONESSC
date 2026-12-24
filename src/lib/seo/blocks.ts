// SEO / GEO / AEO content blocks for the page builder (round 2).
// One pure HTML generator is used by the editor canvas, the public page AND the Netlify edge, so what visitors
// see, what crawlers read and what the JSON-LD says are always the same content. Everything is escaped.
// No imports except core.ts so the Deno edge can load it.
import { clean, escapeHtml, fmtMonths, stripHtml, type Faq } from "./core.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export type SeoKind =
  | "heading" | "richtext" | "answer" | "facts" | "faq" | "specs" | "compare" | "product" | "brand" | "expert"
  | "author" | "references" | "datasheet" | "related" | "related_products" | "breadcrumb" | "toc" | "glossary" | "updated" | "cta";

export type FieldType = "text" | "textarea" | "md" | "select" | "date" | "url" | "list" | "product" | "products" | "brand" | "expert" | "refs" | "category" | "color";
export interface FieldDef { key: string; label: string; type: FieldType; hint?: string; options?: [string, string][]; item?: FieldDef[] }
export interface KindDef { label: string; desc: string; fields: FieldDef[]; defaults: Row }

const TITLE: FieldDef = { key: "title", label: "หัวข้อ", type: "text" };
const ACCENT: FieldDef = { key: "accent", label: "สีเน้น (ปุ่ม/เส้น)", type: "color" };

export const KINDS: Record<SeoKind, KindDef> = {
  heading: { label: "SEO Heading", desc: "หัวข้อ H1/H2/H3 พร้อมคำโปรย ใส่คำค้นหลักได้", fields: [{ key: "text", label: "ข้อความหัวข้อ", type: "text" }, { key: "level", label: "ระดับ", type: "select", options: [["h1", "H1 (1 ครั้งต่อหน้า)"], ["h2", "H2"], ["h3", "H3"]] }, { key: "subtitle", label: "คำโปรย", type: "textarea" }], defaults: { text: "หัวข้อหลักของหน้า", level: "h2", subtitle: "" } },
  richtext: { label: "Rich Text", desc: "เนื้อหายาว มีหัวข้อ รายการ ตัวหนา ลิงก์", fields: [{ key: "md", label: "เนื้อหา", type: "md", hint: "## หัวข้อ · ### หัวข้อย่อย · - รายการ · 1. ลำดับ · **ตัวหนา** · [ข้อความ](/ลิงก์)" }], defaults: { md: "## หัวข้อ\n\nพิมพ์เนื้อหาที่นี่ แบ่งย่อหน้าด้วยบรรทัดว่าง\n\n- ข้อดีข้อที่ 1\n- ข้อดีข้อที่ 2" } },
  answer: { label: "Direct Answer", desc: "คำถาม + คำตอบสั้นที่ตอบตรงประเด็น (AEO)", fields: [{ key: "question", label: "คำถาม", type: "text" }, { key: "answer", label: "คำตอบสั้น 1–2 ประโยค", type: "textarea" }, { key: "more", label: "รายละเอียดเพิ่มเติม", type: "textarea" }, ACCENT], defaults: { question: "โซลาร์เซลล์ 5 kW ผลิตไฟได้วันละกี่หน่วย?", answer: "", more: "", accent: "#f5a524" } },
  facts: { label: "Key Facts", desc: "ข้อเท็จจริงสำคัญแบบหัวข้อ-ค่า", fields: [TITLE, { key: "items", label: "รายการ", type: "list", item: [{ key: "label", label: "หัวข้อ", type: "text" }, { key: "value", label: "ค่า", type: "text" }] }], defaults: { title: "ข้อมูลสำคัญ", items: [{ label: "รับประกัน", value: "" }, { label: "มาตรฐาน", value: "" }] } },
  faq: { label: "FAQ Accordion", desc: "คำถามที่พบบ่อย กดเปิด-ปิด สร้าง FAQPage Schema", fields: [TITLE, { key: "items", label: "คำถาม", type: "list", item: [{ key: "q", label: "คำถาม", type: "text" }, { key: "a", label: "คำตอบ", type: "textarea" }] }, { key: "topic", label: "ดึง Q&A ที่เผยแพร่แล้วตามหัวข้อ (ไม่บังคับ)", type: "text", hint: "ตรงกับช่อง หัวข้อ ในคลัง Q&A" }], defaults: { title: "คำถามที่พบบ่อย", items: [{ q: "คำถาม", a: "คำตอบ" }], topic: "" } },
  specs: { label: "Specification Table", desc: "ตารางสเปก ดึงจากสินค้าหรือกรอกเอง", fields: [TITLE, { key: "product", label: "ดึงจากสินค้า", type: "product" }, { key: "rows", label: "แถวเพิ่มเติม", type: "list", item: [{ key: "label", label: "หัวข้อ", type: "text" }, { key: "value", label: "ค่า", type: "text" }] }], defaults: { title: "ข้อมูลทางเทคนิค", product: "", rows: [] } },
  compare: { label: "Product Comparison", desc: "เทียบสเปกหลายรุ่นในตารางเดียว", fields: [TITLE, { key: "products", label: "สินค้าที่เปรียบเทียบ", type: "products" }], defaults: { title: "เปรียบเทียบรุ่น", products: [] } },
  product: { label: "Product Card", desc: "การ์ดสินค้า 1 รายการ จากระบบสินค้า", fields: [{ key: "product", label: "สินค้า", type: "product" }, ACCENT], defaults: { product: "", accent: "#102f57" } },
  brand: { label: "Brand Profile", desc: "ข้อมูลแบรนด์จากระบบสินค้า", fields: [{ key: "brand", label: "แบรนด์", type: "brand" }, ACCENT], defaults: { brand: "", accent: "#102f57" } },
  expert: { label: "Expert Profile", desc: "โปรไฟล์ผู้เชี่ยวชาญจากคลังผู้เชี่ยวชาญ", fields: [{ key: "expert", label: "ผู้เชี่ยวชาญ", type: "expert" }], defaults: { expert: "" } },
  author: { label: "Author Information", desc: "ผู้เขียน ผู้ตรวจ และวันที่ตรวจข้อมูล", fields: [{ key: "author", label: "ผู้เขียน", type: "expert" }, { key: "reviewer", label: "ผู้ตรวจข้อมูล", type: "expert" }, { key: "date", label: "วันที่ตรวจข้อมูล", type: "date" }], defaults: { author: "", reviewer: "", date: "" } },
  references: { label: "Reference & Citation", desc: "แหล่งอ้างอิง จากคลังอ้างอิงหรือกรอกเอง", fields: [TITLE, { key: "refs", label: "จากคลังแหล่งอ้างอิง", type: "refs" }, { key: "items", label: "เพิ่มเอง", type: "list", item: [{ key: "title", label: "ชื่อ", type: "text" }, { key: "url", label: "ลิงก์", type: "url" }, { key: "publisher", label: "ผู้เผยแพร่", type: "text" }] }], defaults: { title: "แหล่งอ้างอิง", refs: [], items: [] } },
  datasheet: { label: "Datasheet Download", desc: "ปุ่มดาวน์โหลด Datasheet / คู่มือของสินค้า", fields: [{ key: "product", label: "สินค้า", type: "product" }, { key: "url", label: "หรือลิงก์ไฟล์", type: "url" }, { key: "label", label: "ข้อความปุ่ม", type: "text" }, ACCENT], defaults: { product: "", url: "", label: "ดาวน์โหลด Datasheet", accent: "#102f57" } },
  related: { label: "Related Content", desc: "ลิงก์บทความ/หน้าที่เกี่ยวข้อง", fields: [TITLE, { key: "items", label: "ลิงก์", type: "list", item: [{ key: "title", label: "ชื่อ", type: "text" }, { key: "href", label: "ลิงก์", type: "url" }, { key: "text", label: "คำอธิบาย", type: "text" }] }], defaults: { title: "อ่านเพิ่มเติม", items: [{ title: "", href: "", text: "" }] } },
  related_products: { label: "Related Products", desc: "การ์ดสินค้าหลายรายการ เลือกเองหรือตามหมวดหมู่", fields: [TITLE, { key: "products", label: "เลือกสินค้า", type: "products" }, { key: "category", label: "หรือทั้งหมวดหมู่", type: "category" }, ACCENT], defaults: { title: "สินค้าที่เกี่ยวข้อง", products: [], category: "", accent: "#102f57" } },
  breadcrumb: { label: "Breadcrumb", desc: "เส้นทางนำทาง หน้าแรก > … > หน้านี้", fields: [{ key: "items", label: "ลำดับ", type: "list", item: [{ key: "label", label: "ชื่อ", type: "text" }, { key: "href", label: "ลิงก์ (รายการสุดท้ายเว้นว่าง)", type: "url" }] }], defaults: { items: [{ label: "หน้าแรก", href: "/" }, { label: "หน้านี้", href: "" }] } },
  toc: { label: "Table of Contents", desc: "สารบัญอัตโนมัติจากหัวข้อ H2/H3 ในหน้า", fields: [TITLE], defaults: { title: "สารบัญ" } },
  glossary: { label: "Glossary", desc: "อภิธานศัพท์ คำศัพท์และความหมาย", fields: [TITLE, { key: "items", label: "คำศัพท์", type: "list", item: [{ key: "term", label: "คำศัพท์", type: "text" }, { key: "definition", label: "ความหมาย", type: "textarea" }] }], defaults: { title: "คำศัพท์ที่ควรรู้", items: [{ term: "kWp", definition: "กำลังผลิตสูงสุดของแผงโซลาร์ภายใต้สภาวะมาตรฐาน" }] } },
  updated: { label: "Last Updated", desc: "วันที่อัปเดตเนื้อหาล่าสุด", fields: [{ key: "date", label: "วันที่", type: "date" }, { key: "label", label: "ข้อความ", type: "text" }], defaults: { date: "", label: "อัปเดตล่าสุด" } },
  cta: { label: "Call to Action", desc: "กล่องชวนติดต่อพร้อมปุ่ม", fields: [TITLE, { key: "text", label: "ข้อความ", type: "textarea" }, { key: "label", label: "ข้อความปุ่ม", type: "text" }, { key: "href", label: "ลิงก์ปุ่ม", type: "url" }, ACCENT], defaults: { title: "ปรึกษาทีมวิศวกรฟรี", text: "บอกขนาดระบบที่ต้องการ เราช่วยเลือกอุปกรณ์ให้", label: "ขอใบเสนอราคา", href: "/contact?topic=quotation", accent: "#f5a524" } },
};
export const KIND_ORDER = Object.keys(KINDS) as SeoKind[];

// ---------------------------------------------------------------------------
// Data the blocks need (from existing tables, public rows only)
// ---------------------------------------------------------------------------
export interface BlockData { products: Map<string, Row>; brands: Map<string, Row>; experts: Map<string, Row>; refs: Map<string, Row>; categories: Map<string, Row[]>; qa: Map<string, Faq[]> }
export const emptyData = (): BlockData => ({ products: new Map(), brands: new Map(), experts: new Map(), refs: new Map(), categories: new Map(), qa: new Map() });

export interface SeoNodeLike { id: string; type: string; props: Row; children?: SeoNodeLike[]; hidden?: boolean }
export function seoNodes(root: SeoNodeLike | undefined): SeoNodeLike[] {
  const out: SeoNodeLike[] = [];
  const walk = (n?: SeoNodeLike) => { if (!n || n.hidden) return; if (n.type === "seo") out.push(n); (n.children ?? []).forEach(walk); };
  walk(root);
  return out;
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const UUID = /^[0-9a-f-]{36}$/i;
const P_COLS = "id,name,slug,summary,specs,cover_url,images,datasheet_url,manual_url,warranty_months,perf_warranty_months,brands(name,slug),product_categories(name,slug)";

/** One round of queries for every block on the page. */
export async function loadBlockData(f: (q: string) => Promise<Row[]>, nodes: SeoNodeLike[]): Promise<BlockData> {
  const d = emptyData();
  const slugs = new Set<string>(), brands = new Set<string>(), experts = new Set<string>(), refs = new Set<string>(), cats = new Set<string>(), topics = new Set<string>();
  for (const n of nodes) {
    const p = n.props ?? {};
    for (const s of [p.product, ...(Array.isArray(p.products) ? p.products : [])]) if (typeof s === "string" && SLUG.test(s)) slugs.add(s);
    if (typeof p.brand === "string" && SLUG.test(p.brand)) brands.add(p.brand);
    for (const e of [p.expert, p.author, p.reviewer]) if (typeof e === "string" && UUID.test(e)) experts.add(e);
    for (const r of Array.isArray(p.refs) ? p.refs : []) if (typeof r === "string" && UUID.test(r)) refs.add(r);
    if (p.kind === "related_products" && typeof p.category === "string" && SLUG.test(p.category)) cats.add(p.category);
    if (p.kind === "faq" && clean(p.topic)) topics.add(clean(p.topic));
  }
  const list = (s: Set<string>) => [...s].map((x) => `"${x.replace(/"/g, "")}"`).join(",");
  await Promise.all([
    slugs.size ? f(`products?select=${P_COLS}&is_published=eq.true&slug=in.(${list(slugs)})`).then((r) => r.forEach((x) => d.products.set(x.slug, x))) : null,
    brands.size ? f(`brands?select=name,slug,logo_url,description&is_published=eq.true&slug=in.(${list(brands)})`).then((r) => r.forEach((x) => d.brands.set(x.slug, x))) : null,
    experts.size ? f(`seo_experts?select=id,full_name,full_name_en,job_title,bio,expertise,credentials,photo_url,same_as&is_published=eq.true&id=in.(${[...experts].join(",")})`).then((r) => r.forEach((x) => d.experts.set(x.id, x))) : null,
    refs.size ? f(`seo_references?select=id,title,url,publisher,kind,verified_at&is_public=eq.true&id=in.(${[...refs].join(",")})`).then((r) => r.forEach((x) => d.refs.set(x.id, x))) : null,
    ...[...cats].map((c) => f(`products?select=${P_COLS},product_categories!inner(slug)&is_published=eq.true&product_categories.slug=eq.${c}&order=is_featured.desc,sort&limit=12`).then((r) => d.categories.set(c, r))),
    ...[...topics].map((t) => f(`seo_qa?select=question,short_answer,detailed_answer&status=eq.published&topic=eq.${encodeURIComponent(t)}&order=sort,created_at`).then((r) => d.qa.set(t, r.map((q) => ({ q: q.question, a: q.detailed_answer ? `${q.short_answer}\n\n${q.detailed_answer}` : q.short_answer }))))),
  ]);
  return d;
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------
const e = escapeHtml;
const s = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
export function safeUrl(v: unknown): string {
  const u = s(v).trim();
  return /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(u) ? u : "";
}
// product Datasheet / คู่มือ → the watermarked copy (netlify/functions/product-doc.mts)
const docUrl = (pr: Row, kind: "datasheet" | "manual") => `/doc/${encodeURIComponent(String(pr.slug))}/${kind}.pdf`;
const link = (href: string, text: string, cls = "") => (safeUrl(href) ? `<a href="${e(safeUrl(href))}"${cls ? ` class="${cls}"` : ""}${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ""}>${e(text)}</a>` : e(text));
const h = (tag: string, id: string, text: string) => (clean(text) ? `<${tag} id="h-${e(id)}">${e(text)}</${tag}>` : "");
const thaiDate = (d: string) => {
  const t = Date.parse(d);
  return Number.isNaN(t) ? d : new Date(t).toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Bangkok" });
};

/** Small, safe Markdown: ## ### headings, - and 1. lists, blank-line paragraphs, **bold**, [text](url). */
export function mdToHtml(md: string, idBase = "md"): string {
  const inline = (t: string) =>
    e(t)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, a, u) => {
        const href = safeUrl(u.replace(/&amp;/g, "&"));
        return href ? `<a href="${e(href)}">${a}</a>` : a;
      });
  const out: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  let para: string[] = [];
  let hn = 0;
  const flush = () => {
    if (para.length) { out.push(`<p>${para.map(inline).join("<br />")}</p>`); para = []; }
    if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`); list = null; }
  };
  for (const raw of String(md ?? "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) { flush(); continue; }
    if ((m = line.match(/^(#{2,4})\s+(.+)/))) { flush(); const tag = `h${m[1].length}`; out.push(`<${tag} id="h-${e(idBase)}-${hn++}">${inline(m[2])}</${tag}>`); continue; }
    if ((m = line.match(/^\s*[-*]\s+(.+)/))) { if (para.length) flush(); if (list?.tag !== "ul") { flush(); list = { tag: "ul", items: [] }; } list!.items.push(m[1]); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.+)/))) { if (para.length) flush(); if (list?.tag !== "ol") { flush(); list = { tag: "ol", items: [] }; } list!.items.push(m[1]); continue; }
    if (list) flush();
    para.push(line);
  }
  flush();
  return out.join("");
}
/** headings written in Markdown (for the table of contents) */
export function mdHeadings(md: string, idBase: string): { id: string; text: string; level: number }[] {
  let hn = 0;
  const out: { id: string; text: string; level: number }[] = [];
  for (const line of String(md ?? "").split(/\r?\n/)) {
    const m = line.match(/^(#{2,4})\s+(.+)/);
    if (m) { const id = `h-${idBase}-${hn++}`; if (m[1].length <= 3) out.push({ id, text: stripHtml(m[2].replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")), level: m[1].length }); }
  }
  return out;
}

const imgOf = (p: Row) => p.cover_url || (p.images ?? [])[0] || "";
function productCard(p: Row): string {
  const img = imgOf(p);
  const alt = [p.name, p.brands?.name].filter(Boolean).join(" ");
  return `<article class="sb-card">${img ? `<img src="${e(img)}" alt="${e(alt)}" loading="lazy" />` : ""}<div class="sb-card-body"><h3><a href="/products/${e(p.slug)}">${e(p.name)}</a></h3>${p.brands ? `<p class="sb-muted">${e(p.brands.name)}${p.product_categories ? ` · ${e(p.product_categories.name)}` : ""}</p>` : ""}${p.summary ? `<p>${e(stripHtml(p.summary))}</p>` : ""}<a class="sb-link" href="/products/${e(p.slug)}">ดูรายละเอียด →</a></div></article>`;
}
function personCard(x: Row): string {
  return `<div class="sb-person">${x.photo_url ? `<img src="${e(x.photo_url)}" alt="${e(x.full_name)}" loading="lazy" />` : ""}<div><p class="sb-person-name">${e(x.full_name)}</p>${x.job_title ? `<p class="sb-muted">${e(x.job_title)}</p>` : ""}${x.bio ? `<p>${e(x.bio)}</p>` : ""}${(x.expertise ?? []).length ? `<p class="sb-muted">ความเชี่ยวชาญ: ${e((x.expertise as string[]).join(", "))}</p>` : ""}${x.credentials ? `<p class="sb-muted">${e(x.credentials)}</p>` : ""}</div></div>`;
}

export interface BlockCtx { editing: boolean; toc?: { id: string; text: string; level: number }[] }

/** HTML for one block. Data-backed blocks render nothing for visitors until their data exists (editor shows a hint). */
export function seoBlockHtml(id: string, kind: SeoKind, props: Row, d: BlockData, ctx: BlockCtx): string {
  const p = { ...(KINDS[kind]?.defaults ?? {}), ...props };
  const hint = (t: string) => (ctx.editing ? `<p class="sb-hint">${e(t)}</p>` : "");
  switch (kind) {
    case "heading": {
      const tag = ["h1", "h2", "h3"].includes(p.level) ? p.level : "h2";
      return `<header class="sb-heading">${h(tag, id, s(p.text))}${clean(p.subtitle) ? `<p class="sb-sub">${e(p.subtitle)}</p>` : ""}</header>`;
    }
    case "richtext":
      return `<div class="sb-rich">${mdToHtml(s(p.md), id)}</div>`;
    case "answer":
      if (!clean(p.question) && !clean(p.answer)) return hint("ใส่คำถามและคำตอบสั้น");
      return `<section class="sb-answer">${h("h2", id, s(p.question))}${clean(p.answer) ? `<p class="sb-answer-text"><strong>${e(p.answer)}</strong></p>` : hint("ใส่คำตอบสั้น")}${clean(p.more) ? `<p>${e(p.more)}</p>` : ""}</section>`;
    case "facts": {
      const items = arr(p.items).filter((x) => clean(x.label) && clean(x.value));
      if (!items.length) return hint("ใส่หัวข้อและค่าของข้อเท็จจริง");
      return `<section class="sb-facts">${h("h2", id, s(p.title))}<dl>${items.map((x) => `<div><dt>${e(x.label)}</dt><dd>${e(x.value)}</dd></div>`).join("")}</dl></section>`;
    }
    case "faq": {
      const items = faqItems(p, d);
      if (!items.length) return hint("ใส่คำถามและคำตอบ หรือหัวข้อ Q&A ที่เผยแพร่แล้ว");
      return `<section class="sb-faq">${h("h2", id, s(p.title))}${items.map((x, i) => `<details${i === 0 ? " open" : ""}><summary>${e(x.q)}</summary><div>${e(stripHtml(x.a)).replace(/\n/g, "<br />")}</div></details>`).join("")}</section>`;
    }
    case "specs": {
      const prod = d.products.get(s(p.product));
      const rows = [...arr(prod?.specs), ...arr(p.rows)].filter((x) => clean(x.label) && clean(x.value));
      if (prod?.warranty_months) rows.push({ label: "รับประกันสินค้า", value: fmtMonths(prod.warranty_months) });
      if (prod?.perf_warranty_months) rows.push({ label: "รับประกันประสิทธิภาพ", value: fmtMonths(prod.perf_warranty_months) });
      if (!rows.length) return hint("เลือกสินค้าที่มีสเปก หรือเพิ่มแถวเอง");
      return `<section class="sb-specs">${h("h2", id, s(p.title) || (prod ? `สเปก ${prod.name}` : ""))}<div class="sb-scroll"><table><tbody>${rows.map((x) => `<tr><th scope="row">${e(x.label)}</th><td>${e(x.value)}</td></tr>`).join("")}</tbody></table></div></section>`;
    }
    case "compare": {
      const prods = (Array.isArray(p.products) ? p.products : []).map((x: string) => d.products.get(x)).filter(Boolean) as Row[];
      if (prods.length < 2) return hint("เลือกสินค้าอย่างน้อย 2 รายการ");
      const labels: string[] = [];
      for (const pr of prods) for (const sp of arr(pr.specs)) if (clean(sp.label) && !labels.includes(clean(sp.label))) labels.push(clean(sp.label));
      const val = (pr: Row, l: string) => clean(arr(pr.specs).find((x) => clean(x.label) === l)?.value) || "–";
      const rows: [string, (pr: Row) => string][] = [
        ["แบรนด์", (pr) => e(pr.brands?.name ?? "–")],
        ...labels.map((l) => [l, (pr: Row) => e(val(pr, l))] as [string, (pr: Row) => string]),
        ["รับประกัน", (pr) => e(fmtMonths(pr.warranty_months) || "–")],
        ["Datasheet", (pr) => (pr.datasheet_url ? link(docUrl(pr, "datasheet"), "ดาวน์โหลด") : "–")],
      ];
      return `<section class="sb-compare">${h("h2", id, s(p.title))}<div class="sb-scroll"><table><thead><tr><th scope="col">รุ่น</th>${prods.map((pr) => `<th scope="col"><a href="/products/${e(pr.slug)}">${e(pr.name)}</a></th>`).join("")}</tr></thead><tbody>${rows.map(([l, f]) => `<tr><th scope="row">${e(l)}</th>${prods.map((pr) => `<td>${f(pr)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
    }
    case "product": {
      const pr = d.products.get(s(p.product));
      return pr ? productCard(pr) : hint("เลือกสินค้า (เฉพาะที่แสดงบนเว็บ)");
    }
    case "related_products": {
      const fromList = (Array.isArray(p.products) ? p.products : []).map((x: string) => d.products.get(x)).filter(Boolean) as Row[];
      const prods = fromList.length ? fromList : d.categories.get(s(p.category)) ?? [];
      if (!prods.length) return hint("เลือกสินค้า หรือหมวดหมู่");
      return `<section class="sb-related-products">${h("h2", id, s(p.title))}<div class="sb-grid">${prods.map(productCard).join("")}</div></section>`;
    }
    case "brand": {
      const b = d.brands.get(s(p.brand));
      if (!b) return hint("เลือกแบรนด์");
      return `<section class="sb-brand">${b.logo_url ? `<img src="${e(b.logo_url)}" alt="โลโก้ ${e(b.name)}" loading="lazy" />` : ""}<div>${h("h2", id, b.name)}${b.description ? `<p>${e(stripHtml(b.description))}</p>` : ""}<a class="sb-link" href="/products?brand=${e(b.slug)}">ดูสินค้า ${e(b.name)} ทั้งหมด →</a></div></section>`;
    }
    case "expert": {
      const x = d.experts.get(s(p.expert));
      return x ? `<section class="sb-expert">${personCard(x)}</section>` : hint("เลือกผู้เชี่ยวชาญที่เผยแพร่แล้ว");
    }
    case "author": {
      const a = d.experts.get(s(p.author));
      const r = d.experts.get(s(p.reviewer));
      if (!a && !r && !clean(p.date)) return hint("เลือกผู้เขียน / ผู้ตรวจ หรือวันที่");
      return `<aside class="sb-author">${a ? `<p>เขียนโดย <strong>${e(a.full_name)}</strong>${a.job_title ? ` · ${e(a.job_title)}` : ""}</p>` : ""}${r ? `<p>ตรวจสอบข้อมูลโดย <strong>${e(r.full_name)}</strong>${r.job_title ? ` · ${e(r.job_title)}` : ""}</p>` : ""}${clean(p.date) ? `<p>ตรวจสอบข้อมูลล่าสุด <time datetime="${e(p.date)}">${e(thaiDate(p.date))}</time></p>` : ""}</aside>`;
    }
    case "references": {
      const fromLib = (Array.isArray(p.refs) ? p.refs : []).map((x: string) => d.refs.get(x)).filter(Boolean) as Row[];
      const items = [...fromLib, ...arr(p.items).filter((x) => clean(x.title) && safeUrl(x.url))];
      if (!items.length) return hint("เลือกจากคลังแหล่งอ้างอิง หรือเพิ่มเอง");
      return `<section class="sb-refs">${h("h2", id, s(p.title))}<ol>${items.map((x) => `<li>${link(x.url, x.title)}${x.publisher ? ` <span class="sb-muted">· ${e(x.publisher)}</span>` : ""}${x.verified_at ? ` <span class="sb-muted">· ตรวจสอบ ${e(String(x.verified_at).slice(0, 10))}</span>` : ""}</li>`).join("")}</ol></section>`;
    }
    case "datasheet": {
      const pr = d.products.get(s(p.product));
      const files = [
        pr?.datasheet_url ? { url: docUrl(pr, "datasheet"), label: s(p.label) || `Datasheet ${pr.name}` } : null,
        pr?.manual_url ? { url: docUrl(pr, "manual"), label: `คู่มือ ${pr.name}` } : null,
        !pr && safeUrl(p.url) ? { url: p.url, label: s(p.label) || "ดาวน์โหลด" } : null,
      ].filter(Boolean) as { url: string; label: string }[];
      if (!files.length) return hint("เลือกสินค้าที่มี Datasheet หรือใส่ลิงก์ไฟล์");
      return `<div class="sb-downloads">${files.map((f) => link(f.url, f.label, "sb-btn")).join("")}</div>`;
    }
    case "related": {
      const items = arr(p.items).filter((x) => clean(x.title) && safeUrl(x.href));
      if (!items.length) return hint("เพิ่มลิงก์ที่เกี่ยวข้อง");
      return `<section class="sb-related">${h("h2", id, s(p.title))}<ul>${items.map((x) => `<li>${link(x.href, x.title)}${clean(x.text) ? `<br /><span class="sb-muted">${e(x.text)}</span>` : ""}</li>`).join("")}</ul></section>`;
    }
    case "breadcrumb": {
      const items = arr(p.items).filter((x) => clean(x.label));
      if (!items.length) return hint("เพิ่มลำดับหน้า");
      return `<nav class="sb-crumbs" aria-label="breadcrumb"><ol>${items.map((x, i) => (i === items.length - 1 || !safeUrl(x.href) ? `<li aria-current="${i === items.length - 1 ? "page" : "false"}">${e(x.label)}</li>` : `<li>${link(x.href, x.label)}</li>`)).join("")}</ol></nav>`;
    }
    case "toc": {
      const items = (ctx.toc ?? []).filter((x) => x.id !== `h-${id}`);
      if (!items.length) return hint("สารบัญจะแสดงหัวข้อ H2/H3 ที่มีในหน้านี้");
      return `<nav class="sb-toc" aria-label="สารบัญ">${clean(p.title) ? `<p class="sb-toc-title">${e(p.title)}</p>` : ""}<ol>${items.map((x) => `<li class="sb-toc-${x.level}"><a href="#${e(x.id)}">${e(x.text)}</a></li>`).join("")}</ol></nav>`;
    }
    case "glossary": {
      const items = arr(p.items).filter((x) => clean(x.term) && clean(x.definition));
      if (!items.length) return hint("เพิ่มคำศัพท์และความหมาย");
      return `<section class="sb-glossary">${h("h2", id, s(p.title))}<dl>${items.map((x) => `<div><dt>${e(x.term)}</dt><dd>${e(x.definition)}</dd></div>`).join("")}</dl></section>`;
    }
    case "updated":
      if (!clean(p.date)) return hint("เลือกวันที่อัปเดต");
      return `<p class="sb-updated">${e(s(p.label) || "อัปเดตล่าสุด")} <time datetime="${e(p.date)}">${e(thaiDate(p.date))}</time></p>`;
    case "cta":
      return `<section class="sb-cta">${h("h2", id, s(p.title))}${clean(p.text) ? `<p>${e(p.text)}</p>` : ""}${clean(p.label) ? link(s(p.href) || "/contact", s(p.label), "sb-btn") : ""}</section>`;
  }
  return "";
}

export function faqItems(p: Row, d: BlockData): Faq[] {
  const own = arr(p.items).filter((x) => clean(x.q) && clean(x.a)).map((x) => ({ q: s(x.q), a: s(x.a) }));
  return [...own, ...(d.qa.get(clean(p.topic)) ?? [])];
}

/** Headings of the whole page (text H2/H3, heading blocks, block titles, Markdown headings) for the TOC. */
export function pageHeadings(root: SeoNodeLike | undefined): { id: string; text: string; level: number }[] {
  const out: { id: string; text: string; level: number }[] = [];
  const walk = (n?: SeoNodeLike) => {
    if (!n || n.hidden) return;
    const p = n.props ?? {};
    if (n.type === "text" && (p.tag === "h2" || p.tag === "h3") && clean(p.text)) out.push({ id: `h-${n.id}`, text: clean(p.text), level: p.tag === "h2" ? 2 : 3 });
    if (n.type === "seo") {
      if (p.kind === "heading" && (p.level === "h2" || p.level === "h3") && clean(p.text)) out.push({ id: `h-${n.id}`, text: clean(p.text), level: p.level === "h2" ? 2 : 3 });
      else if (p.kind === "richtext") out.push(...mdHeadings(s(p.md), n.id));
      else if (p.kind === "answer" && clean(p.question)) out.push({ id: `h-${n.id}`, text: clean(p.question), level: 2 });
      else if (["facts", "faq", "specs", "compare", "related_products", "references", "related", "glossary", "cta"].includes(p.kind) && clean(p.title)) out.push({ id: `h-${n.id}`, text: clean(p.title), level: 2 });
    }
    (n.children ?? []).forEach(walk);
  };
  walk(root);
  return out;
}

/** FAQ entries and glossary terms on a page, for JSON-LD (same text as shown). */
export function blockStructured(root: SeoNodeLike | undefined, d: BlockData): { faqs: Faq[]; terms: { term: string; definition: string }[]; products: Row[] } {
  const faqs: Faq[] = [];
  const terms: { term: string; definition: string }[] = [];
  const products: Row[] = [];
  for (const n of seoNodes(root)) {
    const p = { ...(KINDS[n.props.kind as SeoKind]?.defaults ?? {}), ...n.props };
    if (p.kind === "faq") faqs.push(...faqItems(p, d));
    if (p.kind === "answer" && clean(p.question) && clean(p.answer)) faqs.push({ q: s(p.question), a: [s(p.answer), s(p.more)].filter(clean).join("\n\n") });
    if (p.kind === "glossary") terms.push(...arr(p.items).filter((x) => clean(x.term) && clean(x.definition)).map((x) => ({ term: s(x.term), definition: s(x.definition) })));
    if (p.kind === "related_products" || p.kind === "compare" || p.kind === "product") {
      const list = [p.product, ...(Array.isArray(p.products) ? p.products : [])].map((x) => d.products.get(x)).filter(Boolean) as Row[];
      products.push(...(list.length ? list : p.kind === "related_products" ? d.categories.get(s(p.category)) ?? [] : []));
    }
  }
  return { faqs, terms, products };
}

export const SEO_BLOCK_CSS = `
.sn-seo{box-sizing:border-box;--sb-accent:#102f57}
.sn-seo h1,.sn-seo h2,.sn-seo h3{margin:0 0 .5em;line-height:1.25;color:inherit}
.sn-seo h1{font-size:2.4em}.sn-seo h2{font-size:1.6em}.sn-seo h3{font-size:1.2em}
.sn-seo p{margin:0 0 .6em}.sn-seo a{color:var(--sb-accent)}
.sn-seo table{width:100%;border-collapse:collapse;font-size:.95em}
.sn-seo th,.sn-seo td{border:1px solid #e2e8f0;padding:.5em .75em;text-align:left;vertical-align:top}
.sn-seo thead th,.sn-seo tbody th{background:#f8fafc;font-weight:600}
.sb-scroll{overflow-x:auto}
.sb-muted{opacity:.7;font-size:.9em}
.sb-hint{padding:1em;border:1px dashed #94a3b8;border-radius:.6em;color:#64748b;font-size:.9em;text-align:center}
.sb-sub{font-size:1.15em;opacity:.8}
.sb-rich ul,.sb-rich ol,.sb-refs ol,.sb-related ul{padding-left:1.4em;margin:0 0 .8em}
.sb-rich li{margin:.2em 0}
.sb-answer{border-left:.3em solid var(--sb-accent);background:rgba(245,165,36,.08);padding:1em 1.25em;border-radius:.5em}
.sb-answer-text{font-size:1.1em}
.sb-facts dl,.sb-glossary dl{margin:0;display:grid;gap:.5em}
.sb-facts dl{grid-template-columns:repeat(auto-fit,minmax(12em,1fr))}
.sb-facts dl>div{background:#f8fafc;border-radius:.6em;padding:.75em 1em}
.sb-facts dt{font-size:.85em;opacity:.7}.sb-facts dd{margin:0;font-weight:700;font-size:1.15em}
.sb-glossary dt{font-weight:700}.sb-glossary dd{margin:0 0 .6em}
.sb-faq details{border:1px solid #e2e8f0;border-radius:.6em;margin:0 0 .5em;background:#fff}
.sb-faq summary{cursor:pointer;padding:.8em 1em;font-weight:600;list-style-position:inside}
.sb-faq details>div{padding:0 1em 1em}
.sb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(14em,1fr));gap:1em}
.sb-card{border:1px solid #e2e8f0;border-radius:.8em;overflow:hidden;background:#fff;display:flex;flex-direction:column}
.sb-card img{width:100%;aspect-ratio:4/3;object-fit:contain;background:#f8fafc}
.sb-card-body{padding:.9em 1em}.sb-card h3{font-size:1.05em;margin:0 0 .3em}.sb-card h3 a{color:inherit;text-decoration:none}
.sb-link{font-weight:600;text-decoration:none}
.sb-brand{display:flex;gap:1.25em;align-items:center;flex-wrap:wrap}.sb-brand img{width:8em;max-height:6em;object-fit:contain}
.sb-person{display:flex;gap:1em;align-items:flex-start}.sb-person img{width:5.5em;height:5.5em;border-radius:999px;object-fit:cover}
.sb-person-name{font-weight:700;font-size:1.1em;margin:0}
.sb-author{border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;padding:.75em 0;font-size:.95em}.sb-author p{margin:.15em 0}
.sb-downloads{display:flex;flex-wrap:wrap;gap:.6em}
.sb-btn{display:inline-block;background:var(--sb-accent);color:#fff!important;padding:.7em 1.4em;border-radius:.6em;font-weight:600;text-decoration:none}
.sb-cta{text-align:center;padding:2em 1.5em;border-radius:1em;background:#0b2545;color:#fff}.sb-cta .sb-btn{color:#071830!important}
.sb-crumbs ol{display:flex;flex-wrap:wrap;gap:.4em;list-style:none;padding:0;margin:0;font-size:.9em}
.sb-crumbs li+li::before{content:"›";margin-right:.4em;opacity:.6}
.sb-toc{background:#f8fafc;border-radius:.8em;padding:1em 1.25em}.sb-toc-title{font-weight:700}
.sb-toc ol{margin:0;padding-left:1.3em}.sb-toc .sb-toc-3{margin-left:1em;list-style:circle}
.sb-updated{font-size:.9em;opacity:.75}
`;
