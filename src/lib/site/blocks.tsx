// Block registry: each node type says how it renders. The "Add elements" panel lists presets
// built from these types, so a new block type is added here without touching the editor.
import type { HTMLAttributes, ReactNode } from "react";
import { Slider } from "../../components/site/Slider";
import { SeoBlock } from "../../components/site/SeoBlock";
import { KINDS, KIND_ORDER, type SeoKind } from "../seo/blocks";
import { uid, type NodeType, type SiteNode, type Style } from "./model";

export interface RenderCtx {
  /** Extra attributes on the block's own element (editor: selection, drag; public: nothing). */
  attrs: HTMLAttributes<HTMLElement> & Record<string, unknown>;
  children: ReactNode;
  editing: boolean;
}

export const TEXT_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6", "p"] as const;
export type TextTag = (typeof TEXT_TAGS)[number];

const cls = (n: SiteNode, kind: string) => `sn-${kind} sn-${n.id}`;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Links typed by editors: allow site paths, http(s), mailto, tel, #anchors only. */
export function safeHref(v: unknown): string | undefined {
  const s = str(v).trim();
  if (!s) return undefined;
  if (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(s)) return s;
  if (/^[\w.-]+\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return undefined;
}

export const RENDER: Record<NodeType, (n: SiteNode, ctx: RenderCtx) => ReactNode> = {
  page: (_n, { children }) => <div className="sn-root">{children}</div>,
  section: (n, { attrs, children }) => <section id={str(n.props.anchor) || undefined} className={cls(n, "section")} {...attrs}>{children}</section>,
  box: (n, { attrs, children }) => <div id={str(n.props.anchor) || undefined} className={cls(n, "box")} {...attrs}>{children}</div>,
  text: (n, { attrs }) => {
    const Tag = (TEXT_TAGS as readonly string[]).includes(str(n.props.tag)) ? (n.props.tag as TextTag) : "p";
    return <Tag id={Tag === "h2" || Tag === "h3" ? `h-${n.id}` : undefined} className={cls(n, "text")} {...attrs}>{str(n.props.text)}</Tag>;
  },
  image: (n, { attrs, editing }) => {
    const src = str(n.props.src);
    if (!src)
      return editing ? (
        <div className={cls(n, "image")} {...attrs} style={{ display: "grid", placeItems: "center", background: "#e2e8f0", color: "#64748b", minHeight: 160, fontSize: 14 }}>เลือกรูปที่แผงด้านขวา</div>
      ) : null;
    const img = <img src={src} alt={str(n.props.alt)} loading="lazy" className={cls(n, "image")} {...attrs} />;
    const href = safeHref(n.props.href);
    if (href && !editing) return <a href={href} target={n.props.newTab ? "_blank" : undefined} rel={n.props.newTab ? "noreferrer" : undefined} style={{ display: "contents" }}>{img}</a>;
    return img;
  },
  button: (n, { attrs, editing }) => {
    const href = safeHref(n.props.href);
    return (
      <a className={cls(n, "button")} href={editing ? undefined : href} target={!editing && n.props.newTab ? "_blank" : undefined} rel={n.props.newTab ? "noreferrer" : undefined} {...attrs}>
        {str(n.props.label) || "ปุ่ม"}
      </a>
    );
  },
  slider: (n, { attrs, editing }) => <Slider n={n} attrs={attrs} editing={editing} />,
  seo: (n, { attrs, editing }) => <SeoBlock n={n} attrs={attrs} editing={editing} />,
};

export const TYPE_LABEL: Record<NodeType, string> = {
  page: "หน้า", section: "Section", box: "กล่อง", text: "ข้อความ", image: "รูปภาพ", button: "ปุ่ม", slider: "สไลด์ภาพ", seo: "บล็อก SEO",
};

export const nodeLabel = (n: SiteNode) =>
  n.name ||
  (n.type === "text" ? `${str(n.props.tag).toUpperCase() || "P"} · ${str(n.props.text).slice(0, 24) || "ข้อความ"}`
    : n.type === "button" ? `ปุ่ม · ${str(n.props.label).slice(0, 24)}`
    : n.type === "image" && str(n.props.alt) ? `รูป · ${str(n.props.alt).slice(0, 24)}`
    : n.type === "seo" ? KINDS[n.props.kind as SeoKind]?.label ?? "บล็อก SEO"
    : TYPE_LABEL[n.type]);

// ---------------------------------------------------------------------------- presets
const node = (type: NodeType, props: Record<string, unknown>, styles: Style, children?: SiteNode[], extra: Partial<SiteNode> = {}): SiteNode => ({
  id: uid(), type, props, styles, ...(children ? { children } : {}), ...extra,
});

const TEXT_STYLE: Record<TextTag, Style> = {
  h1: { fontSize: 48, fontWeight: 800, lineHeight: 1.15, color: "#0b2545" },
  h2: { fontSize: 36, fontWeight: 700, lineHeight: 1.2, color: "#0b2545" },
  h3: { fontSize: 26, fontWeight: 700, lineHeight: 1.3, color: "#0b2545" },
  h4: { fontSize: 20, fontWeight: 700, lineHeight: 1.4, color: "#0b2545" },
  h5: { fontSize: 18, fontWeight: 600, lineHeight: 1.4, color: "#0b2545" },
  h6: { fontSize: 16, fontWeight: 600, lineHeight: 1.4, color: "#0b2545" },
  p: { fontSize: 16, fontWeight: 400, lineHeight: 1.7, color: "#334155" },
};
const TEXT_MOBILE: Partial<Record<TextTag, Style>> = { h1: { fontSize: 34 }, h2: { fontSize: 28 }, h3: { fontSize: 22 } };

export const textNode = (tag: TextTag, text: string, style: Style = {}) =>
  node("text", { tag, text }, { ...TEXT_STYLE[tag], ...style }, undefined, TEXT_MOBILE[tag] ? { responsive: { mobile: TEXT_MOBILE[tag] } } : {});

const BTN: Record<string, Style> = {
  primary: { background: "#102f57", color: "#ffffff", padding: { t: 12, r: 24, b: 12, l: 24 }, radius: 10, fontWeight: 600, fontSize: 15 },
  sun: { background: "#f5a524", color: "#071830", padding: { t: 12, r: 24, b: 12, l: 24 }, radius: 10, fontWeight: 600, fontSize: 15 },
  outline: { background: "transparent", color: "#102f57", borderWidth: 2, borderColor: "#102f57", padding: { t: 10, r: 22, b: 10, l: 22 }, radius: 10, fontWeight: 600, fontSize: 15 },
};
export const buttonNode = (variant: keyof typeof BTN, label = "ปุ่ม") => node("button", { label, href: "" }, { ...BTN[variant], alignSelf: "flex-start" });

const imageNode = (style: Style = {}) => node("image", { src: "", alt: "" }, { width: "100%", objectFit: "cover", radius: 12, ...style });

const slides = (n: number) => Array.from({ length: n }, () => ({ id: uid(), src: "", alt: "", caption: "" }));
const sliderNode = (props: Record<string, unknown>, style: Style = {}, name?: string) =>
  node("slider", { slides: slides(4), ...props }, { height: "420px", radius: 12, ...style }, undefined, { ...(name ? { name } : {}), responsive: { mobile: { height: style.height === "160px" ? "120px" : style.height === "280px" ? "240px" : "300px" } } });

const box = (styles: Style, children: SiteNode[] = [], extra: Partial<SiteNode> = {}) =>
  node("box", {}, { display: "flex", flexDirection: "column", gap: 16, ...styles }, children, extra);

const section = (styles: Style, children: SiteNode[], name?: string) =>
  node("section", {}, { display: "flex", flexDirection: "column", gap: 24, padding: { t: 64, r: 24, b: 64, l: 24 }, contentWidth: "1200px", background: "#ffffff", ...styles }, children, name ? { name } : {});

/** n equal columns side by side; they stack on mobile. */
const columns = (n: number, make: (i: number) => SiteNode[]) =>
  box({ flexDirection: "row", gap: 24, alignItems: "stretch" }, Array.from({ length: n }, (_, i) => box({ flex: "1" }, make(i))), { name: `${n} คอลัมน์`, responsive: { mobile: { flexDirection: "column" } } });

const card = () =>
  box({ background: "#ffffff", radius: 16, shadow: "md", padding: { t: 20, r: 20, b: 24, l: 20 }, gap: 12 }, [
    imageNode({ height: "180px" }),
    textNode("h4", "หัวข้อการ์ด"),
    textNode("p", "คำอธิบายสั้น ๆ ของบริการหรือสินค้า"),
    buttonNode("outline", "ดูรายละเอียด"),
  ], { name: "การ์ด" });

export type Category = "โครงสร้าง" | "ข้อความ" | "รูปภาพ" | "ปุ่ม" | "SEO / AEO";

/** SEO / GEO / AEO blocks: content props come from the kind's defaults; padding so they breathe in a section. */
export const seoNode = (kind: SeoKind) => node("seo", { kind, ...structuredClone(KINDS[kind].defaults) }, { margin: { t: 12, b: 12 }, ...(kind === "heading" ? { color: "#0b2545" } : {}) }, undefined, { name: KINDS[kind].label });
export interface Preset { key: string; label: string; desc: string; category: Category; make: () => SiteNode }

export const PRESETS: Preset[] = [
  { key: "section", category: "โครงสร้าง", label: "Section ว่าง", desc: "แถบเต็มความกว้าง เนื้อหากว้างไม่เกิน 1200px", make: () => section({}, [], "Section") },
  { key: "section-2", category: "โครงสร้าง", label: "Section 2 คอลัมน์", desc: "ซ้าย-ขวา เรียงต่อกันบนมือถือ", make: () => section({}, [columns(2, (i) => [textNode("h3", `คอลัมน์ ${i + 1}`), textNode("p", "ใส่ข้อความที่นี่")])], "2 คอลัมน์") },
  { key: "section-3", category: "โครงสร้าง", label: "Section 3 คอลัมน์", desc: "การ์ด 3 ใบ", make: () => section({ background: "#f8fafc" }, [textNode("h2", "บริการของเรา", { textAlign: "center" }), columns(3, () => [card()])], "3 คอลัมน์") },
  { key: "hero", category: "โครงสร้าง", label: "Hero แบนเนอร์", desc: "ภาพพื้นหลัง หัวข้อใหญ่ และปุ่ม", make: () => section({ minHeight: "560px", justifyContent: "center", background: "#0b2545", overlay: 45, padding: { t: 96, r: 24, b: 96, l: 24 } }, [
      textNode("h1", "หัวข้อหลักของหน้า", { color: "#ffffff", maxWidth: "720px" }),
      textNode("p", "คำอธิบายสั้น ๆ ที่บอกว่าเราทำอะไร และทำไมลูกค้าควรเลือกเรา", { color: "#e2e8f0", fontSize: 18, maxWidth: "640px" }),
      box({ flexDirection: "row", gap: 12, flexWrap: "wrap" }, [buttonNode("sun", "ติดต่อเรา"), { ...buttonNode("outline", "ดูสินค้า"), styles: { ...BTN.outline, color: "#ffffff", borderColor: "#ffffff", alignSelf: "flex-start" } }], { name: "ปุ่ม" }),
    ], "Hero") },
  { key: "split", category: "โครงสร้าง", label: "ภาพคู่ข้อความ", desc: "ภาพด้านซ้าย ข้อความและปุ่มด้านขวา", make: () => section({}, [
      box({ flexDirection: "row", gap: 40, alignItems: "center" }, [
        box({ flex: "1" }, [imageNode({ height: "360px" })]),
        box({ flex: "1" }, [textNode("h2", "เกี่ยวกับเรา"), textNode("p", "เล่าเรื่องบริษัท ประสบการณ์ และจุดเด่นของเรา"), buttonNode("primary", "อ่านต่อ")]),
      ], { name: "ภาพ + ข้อความ", responsive: { mobile: { flexDirection: "column" } } }),
    ], "ภาพคู่ข้อความ") },
  { key: "cta", category: "โครงสร้าง", label: "แถบชวนติดต่อ (CTA)", desc: "ข้อความเด่นกลางจอพร้อมปุ่ม", make: () => section({ background: "#102f57", alignItems: "center", textAlign: "center" }, [
      textNode("h2", "พร้อมเริ่มโครงการของคุณหรือยัง?", { color: "#ffffff", textAlign: "center" }),
      textNode("p", "ปรึกษาทีมงานฟรี ตอบกลับภายใน 1 วันทำการ", { color: "#cbd5e1", textAlign: "center" }),
      { ...buttonNode("sun", "ติดต่อเรา"), styles: { ...BTN.sun, alignSelf: "center" } },
    ], "CTA") },
  { key: "box", category: "โครงสร้าง", label: "กล่อง (แนวตั้ง)", desc: "จัดกลุ่มองค์ประกอบเรียงบนลงล่าง", make: () => box({ padding: { t: 16, r: 16, b: 16, l: 16 } }, [], { name: "กล่อง" }) },
  { key: "row", category: "โครงสร้าง", label: "กล่อง (แนวนอน)", desc: "เรียงซ้ายไปขวา ขึ้นบรรทัดใหม่อัตโนมัติ", make: () => box({ flexDirection: "row", flexWrap: "wrap", alignItems: "center", padding: { t: 16, r: 16, b: 16, l: 16 } }, [], { name: "แถวแนวนอน" }) },
  { key: "columns-2", category: "โครงสร้าง", label: "2 คอลัมน์", desc: "แบ่งครึ่งซ้าย-ขวาในกล่องเดิม", make: () => columns(2, () => []) },
  { key: "columns-3", category: "โครงสร้าง", label: "3 คอลัมน์", desc: "แบ่ง 3 ช่องเท่ากัน", make: () => columns(3, () => []) },
  { key: "card", category: "โครงสร้าง", label: "การ์ด", desc: "รูป หัวข้อ ข้อความ ปุ่ม", make: card },
  { key: "h1", category: "ข้อความ", label: "หัวข้อ H1", desc: "หัวข้อใหญ่สุด ใช้ 1 ครั้งต่อหน้า", make: () => textNode("h1", "หัวข้อหลัก") },
  { key: "h2", category: "ข้อความ", label: "หัวข้อ H2", desc: "หัวข้อของแต่ละ Section", make: () => textNode("h2", "หัวข้อ") },
  { key: "h3", category: "ข้อความ", label: "หัวข้อ H3", desc: "หัวข้อย่อย", make: () => textNode("h3", "หัวข้อย่อย") },
  { key: "p", category: "ข้อความ", label: "ย่อหน้า", desc: "ข้อความเนื้อหา", make: () => textNode("p", "พิมพ์ข้อความที่นี่ ดับเบิลคลิกเพื่อแก้ไข") },
  { key: "image", category: "รูปภาพ", label: "รูปภาพ", desc: "อัปโหลดหรือวางลิงก์รูป", make: () => imageNode() },
  { key: "image-round", category: "รูปภาพ", label: "รูปวงกลม", desc: "รูปโปรไฟล์ หรือโลโก้", make: () => imageNode({ width: "160px", height: "160px", radius: 999 }) },
  { key: "slider", category: "รูปภาพ", label: "สไลด์ภาพ", desc: "ภาพเลื่อนอัตโนมัติ มีลูกศร จุด และขยายเต็มจอเมื่อคลิก", make: () => sliderNode({ mode: "slide", direction: "right" }, { height: "560px", radius: 0 }, "สไลด์ภาพ") },
  { key: "slider-fade", category: "รูปภาพ", label: "สไลด์ภาพ (จางเปลี่ยน)", desc: "ภาพค่อย ๆ จางเปลี่ยนเป็นภาพถัดไป เหมาะกับแบนเนอร์", make: () => sliderNode({ mode: "fade", hover: "none", click: "link" }, { height: "480px", radius: 0 }, "แบนเนอร์สไลด์") },
  { key: "slider-3", category: "รูปภาพ", label: "แกลเลอรีสไลด์ 3 ภาพ", desc: "เห็นทีละ 3 ภาพ (มือถือ 1 ภาพ) เลื่อนทีละภาพ", make: () => sliderNode({ perView: 3, perViewMobile: 1, gap: 16, direction: "left", hover: "lift", dots: false }, { height: "280px", radius: 12 }, "แกลเลอรีสไลด์") },
  { key: "slider-marquee", category: "รูปภาพ", label: "ภาพวิ่งต่อเนื่อง", desc: "แถบภาพ/โลโก้ วิ่งไม่หยุด หยุดเมื่อเอาเมาส์ชี้", make: () => sliderNode({ mode: "marquee", perView: 5, perViewMobile: 2, gap: 24, interval: 3, hover: "gray", click: "none", captions: false }, { height: "160px", radius: 0 }, "ภาพวิ่ง") },
  { key: "btn-primary", category: "ปุ่ม", label: "ปุ่มหลัก", desc: "สีน้ำเงิน", make: () => buttonNode("primary", "ปุ่มหลัก") },
  { key: "btn-sun", category: "ปุ่ม", label: "ปุ่มเด่น", desc: "สีส้มแบรนด์", make: () => buttonNode("sun", "ติดต่อเรา") },
  { key: "btn-outline", category: "ปุ่ม", label: "ปุ่มเส้นขอบ", desc: "พื้นใส มีขอบ", make: () => buttonNode("outline", "ดูเพิ่มเติม") },
];

PRESETS.push(...KIND_ORDER.map((k): Preset => ({ key: `seo-${k}`, category: "SEO / AEO", label: KINDS[k].label, desc: KINDS[k].desc, make: () => seoNode(k) })));

export const CATEGORIES: Category[] = ["โครงสร้าง", "ข้อความ", "รูปภาพ", "ปุ่ม", "SEO / AEO"];

/** Non-section blocks dropped on the page itself get wrapped in a new section. */
export const wrapInSection = (n: SiteNode) => section({}, [n], "Section");
