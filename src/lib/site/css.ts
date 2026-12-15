// Turns node styles into one stylesheet. Device overrides use container queries on the page
// wrapper, so the editor canvas (any width) and the real site respond the same way.
import { DEVICE_MAX, effectiveStyle, type AnimType, type Box, type SiteNode, type Style } from "./model";

const SHADOW: Record<NonNullable<Style["shadow"]>, string> = {
  none: "none",
  sm: "0 1px 3px rgba(15,23,42,.12)",
  md: "0 6px 16px rgba(15,23,42,.14)",
  lg: "0 18px 40px rgba(15,23,42,.18)",
};
const TEXT_SHADOW: Record<NonNullable<Style["textShadow"]>, string> = {
  none: "none",
  sm: "0 1px 2px rgba(0,0,0,.25)",
  md: "0 2px 6px rgba(0,0,0,.35)",
  lg: "0 4px 14px rgba(0,0,0,.45)",
};

/** Fonts editors can pick (Google Fonts, Thai + English). "" = the website's own font. */
export const FONTS: { family: string; label: string; weights: string }[] = [
  { family: "Sarabun", label: "Sarabun (ไทย อ่านง่าย)", weights: "300;400;500;600;700;800" },
  { family: "Prompt", label: "Prompt (ไทย ทันสมัย)", weights: "300;400;500;600;700;800" },
  { family: "Kanit", label: "Kanit (ไทย หัวข้อ)", weights: "300;400;500;600;700;800" },
  { family: "Mitr", label: "Mitr (ไทย มน)", weights: "300;400;500;600;700" },
  { family: "Noto Sans Thai", label: "Noto Sans Thai", weights: "300;400;500;600;700;800" },
  { family: "IBM Plex Sans Thai", label: "IBM Plex Sans Thai", weights: "300;400;500;600;700" },
  { family: "Bai Jamjuree", label: "Bai Jamjuree (ไทย เทคโนโลยี)", weights: "300;400;500;600;700" },
  { family: "Chakra Petch", label: "Chakra Petch (ไทย เหลี่ยม)", weights: "300;400;500;600;700" },
  { family: "Inter", label: "Inter (อังกฤษ)", weights: "300;400;500;600;700;800" },
  { family: "Montserrat", label: "Montserrat (อังกฤษ หัวข้อ)", weights: "300;400;500;600;700;800" },
  { family: "Playfair Display", label: "Playfair Display (อังกฤษ คลาสสิก)", weights: "400;500;600;700;800" },
];
const FONT_SET = new Map(FONTS.map((f) => [f.family, f]));

const px = (v: number | undefined) => (v === undefined ? undefined : `${v}px`);
const box = (b: Box | undefined) =>
  b && [b.t, b.r, b.b, b.l].some((x) => x !== undefined) ? `${b.t ?? 0}px ${b.r ?? 0}px ${b.b ?? 0}px ${b.l ?? 0}px` : undefined;
const safe = (v: string) => v.replace(/[;{}<>"'\\]/g, "");
const safeUrl = (v: string) => v.replace(/["\\\n\r]/g, "");

/** "#rrggbb" + alpha 0–100 → rgba(); anything else falls back to navy. */
export function rgba(hex: string | undefined, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  const n = m ? parseInt(m[1], 16) : 0x071830;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha / 100})`;
}

function background(s: Style): [string, string | undefined][] {
  const layers: string[] = [];
  if (s.backgroundImage && s.overlay) { const c = rgba(s.overlayColor, s.overlay); layers.push(`linear-gradient(${c}, ${c})`); }
  if (s.backgroundImage) layers.push(`url("${safeUrl(s.backgroundImage)}") ${safe(s.bgPosition || "center")} / ${s.bgSize || "cover"} ${s.bgRepeat ? "repeat" : "no-repeat"}`);
  if (s.gradient) {
    const g = s.gradient;
    layers.push(g.type === "radial" ? `radial-gradient(circle, ${safe(g.from)}, ${safe(g.to)})` : `linear-gradient(${g.angle}deg, ${safe(g.from)}, ${safe(g.to)})`);
  }
  if (!layers.length) return [["background", s.background && safe(s.background)]];
  return [["background", layers.join(", ")], ["background-color", s.background && safe(s.background)]];
}

function decls(s: Style, type: SiteNode["type"]): string {
  const d: [string, string | number | undefined][] = [];
  d.push(["width", s.width && safe(s.width)], ["height", s.height && safe(s.height)], ["min-width", s.minWidth && safe(s.minWidth)], ["min-height", s.minHeight && safe(s.minHeight)], ["max-width", s.maxWidth && safe(s.maxWidth)], ["max-height", s.maxHeight && safe(s.maxHeight)]);
  if (s.display) d.push(["display", s.display]);
  if (s.display === "grid") d.push(["grid-template-columns", s.gridColumns ? `repeat(${s.gridColumns}, minmax(0, 1fr))` : undefined]);
  d.push(["flex-direction", s.flexDirection], ["flex-wrap", s.flexWrap], ["justify-content", s.justifyContent], ["align-items", s.alignItems], ["align-self", s.alignSelf]);
  if (s.flex) d.push(["flex", s.flex === "1" ? "1 1 0%" : "none"]);
  d.push(["gap", px(s.gap)], ["order", s.order], ["overflow", s.overflow]);
  if (type === "section" && s.contentWidth) {
    // full-width strip, content kept to contentWidth: side padding grows on wide screens
    const p = s.padding ?? {};
    d.push(["padding", `${p.t ?? 0}px 0 ${p.b ?? 0}px`]);
    d.push(["padding-left", `max(${p.l ?? 0}px, calc((100% - ${safe(s.contentWidth)}) / 2))`]);
    d.push(["padding-right", `max(${p.r ?? 0}px, calc((100% - ${safe(s.contentWidth)}) / 2))`]);
  } else d.push(["padding", box(s.padding)]);
  d.push(["margin", box(s.margin)]);
  d.push(["position", s.position], ["top", s.top && safe(s.top)], ["right", s.right && safe(s.right)], ["bottom", s.bottom && safe(s.bottom)], ["left", s.left && safe(s.left)], ["z-index", s.zIndex]);
  d.push(...background(s));
  d.push(["color", s.color && safe(s.color)]);
  const font = s.fontFamily && FONT_SET.get(s.fontFamily);
  if (font) d.push(["font-family", `"${font.family}", sans-serif`]);
  d.push(["font-size", px(s.fontSize)], ["font-weight", s.fontWeight], ["font-style", s.fontStyle], ["line-height", s.lineHeight], ["letter-spacing", px(s.letterSpacing)], ["word-spacing", px(s.wordSpacing)], ["text-align", s.textAlign]);
  d.push(["text-decoration", s.textDecoration], ["text-transform", s.textTransform], ["text-shadow", s.textShadow && TEXT_SHADOW[s.textShadow]]);
  const rc = s.radiusCorners;
  if (rc && [rc.t, rc.r, rc.b, rc.l].some((x) => x !== undefined)) {
    const r = s.radius ?? 0;
    d.push(["border-radius", `${rc.t ?? r}px ${rc.r ?? r}px ${rc.b ?? r}px ${rc.l ?? r}px`]);
  } else d.push(["border-radius", px(s.radius)]);
  if (s.borderWidth) d.push(["border", `${s.borderWidth}px ${s.borderStyle ?? "solid"} ${safe(s.borderColor || "#cbd5e1")}`]);
  d.push(["box-shadow", s.shadow && SHADOW[s.shadow]], ["opacity", s.opacity === undefined ? undefined : s.opacity / 100]);
  d.push(["filter", s.blur ? `blur(${s.blur}px)` : undefined], ["backdrop-filter", s.backdropBlur ? `blur(${s.backdropBlur}px)` : undefined]);
  // individual transform properties, so entrance animations (which use `transform`) still compose
  d.push(["rotate", s.rotate ? `${s.rotate}deg` : undefined], ["scale", s.scale !== undefined && s.scale !== 100 ? s.scale / 100 : undefined]);
  if (s.translateX || s.translateY) d.push(["translate", `${s.translateX ?? 0}px ${s.translateY ?? 0}px`]);
  d.push(["object-fit", s.objectFit]);
  return d.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}:${v};`).join("");
}

type Out = { base: string[]; tablet: string[]; mobile: string[]; fonts: Set<string>; hide: Record<"desktop" | "tablet" | "mobile", string[]> };
function walk(n: SiteNode, out: Out) {
  if (n.type !== "page") {
    const sel = `.sn-${n.id}`;
    let b = decls(n.styles, n.type);
    if (n.anim) b += `animation-duration:${Math.max(0, n.anim.duration)}ms;animation-delay:${Math.max(0, n.anim.delay)}ms;animation-timing-function:${n.anim.easing};`;
    if (b) out.base.push(`${sel}{${b}}`);
    const t = n.responsive?.tablet && decls(n.responsive.tablet, n.type);
    if (t) out.tablet.push(`${sel}{${t}}`);
    const m = n.responsive?.mobile && decls(n.responsive.mobile, n.type);
    if (m) out.mobile.push(`${sel}{${m}}`);
    // "hide on device" is emitted per exact device range, so un-hiding on a smaller device works
    for (const d of ["desktop", "tablet", "mobile"] as const) if (effectiveStyle(n, d).hide) out.hide[d].push(sel);
    for (const st of [n.styles, n.responsive?.tablet, n.responsive?.mobile]) if (st?.fontFamily && FONT_SET.has(st.fontFamily)) out.fonts.add(st.fontFamily);
  }
  n.children?.forEach((c) => walk(c, out));
}

export function buildCss(root: SiteNode): { css: string; fonts: string[] } {
  const out: Out = { base: [], tablet: [], mobile: [], fonts: new Set<string>(), hide: { desktop: [], tablet: [], mobile: [] } };
  walk(root, out);
  const hide = (q: string, sels: string[]) => (sels.length ? `@container sn-page ${q}{${sels.join(",")}{display:none !important}}` : "");
  return {
    css: [
      out.base.join("\n"),
      out.tablet.length ? `@container sn-page (max-width: ${DEVICE_MAX.tablet}px){${out.tablet.join("\n")}}` : "",
      out.mobile.length ? `@container sn-page (max-width: ${DEVICE_MAX.mobile}px){${out.mobile.join("\n")}}` : "",
      hide(`(min-width: ${DEVICE_MAX.tablet + 1}px)`, out.hide.desktop),
      hide(`(min-width: ${DEVICE_MAX.mobile + 1}px) and (max-width: ${DEVICE_MAX.tablet}px)`, out.hide.tablet),
      hide(`(max-width: ${DEVICE_MAX.mobile}px)`, out.hide.mobile),
    ].join("\n"),
    fonts: [...out.fonts],
  };
}

/** Google Fonts stylesheet URL for the fonts a page uses, or "" when none. */
export function fontsHref(families: string[]): string {
  const fams = families.map((f) => FONT_SET.get(f)).filter(Boolean) as typeof FONTS;
  if (!fams.length) return "";
  return `https://fonts.googleapis.com/css2?${fams.map((f) => `family=${encodeURIComponent(f.family).replace(/%20/g, "+")}:wght@${f.weights}`).join("&")}&display=swap`;
}

export const ANIM_LABEL: Record<AnimType, string> = {
  "fade-in": "ค่อย ๆ ปรากฏ", "slide-up": "เลื่อนขึ้น", "slide-down": "เลื่อนลง", "slide-left": "เลื่อนจากขวาไปซ้าย", "slide-right": "เลื่อนจากซ้ายไปขวา",
  "zoom-in": "ซูมเข้า", "zoom-out": "ซูมออก", rotate: "หมุนเข้า", bounce: "เด้ง",
};

/** Shared base rules for every builder page (public and editor). */
export const BASE_CSS = `
.sn-page{container-type:inline-size;container-name:sn-page;width:100%}
.sn-root{display:flex;flex-direction:column;min-height:100%}
.sn-section,.sn-box{box-sizing:border-box;position:relative}
.sn-text{white-space:pre-line;overflow-wrap:anywhere;margin:0}
.sn-image{display:block;max-width:100%}
.sn-button{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;transition:filter .15s}
.sn-button:hover{filter:brightness(1.08)}
[data-sn-anim]:not(.sn-in){opacity:0}
[data-sn-anim].sn-in{animation-fill-mode:both}
[data-sn-anim="fade-in"].sn-in{animation-name:sn-fade}
[data-sn-anim="slide-up"].sn-in{animation-name:sn-up}
[data-sn-anim="slide-down"].sn-in{animation-name:sn-down}
[data-sn-anim="slide-left"].sn-in{animation-name:sn-left}
[data-sn-anim="slide-right"].sn-in{animation-name:sn-right}
[data-sn-anim="zoom-in"].sn-in{animation-name:sn-zin}
[data-sn-anim="zoom-out"].sn-in{animation-name:sn-zout}
[data-sn-anim="rotate"].sn-in{animation-name:sn-rot}
[data-sn-anim="bounce"].sn-in{animation-name:sn-bounce}
@keyframes sn-fade{from{opacity:0}to{opacity:1}}
@keyframes sn-up{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
@keyframes sn-down{from{opacity:0;transform:translateY(-40px)}to{opacity:1;transform:none}}
@keyframes sn-left{from{opacity:0;transform:translateX(60px)}to{opacity:1;transform:none}}
@keyframes sn-right{from{opacity:0;transform:translateX(-60px)}to{opacity:1;transform:none}}
@keyframes sn-zin{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
@keyframes sn-zout{from{opacity:0;transform:scale(1.15)}to{opacity:1;transform:none}}
@keyframes sn-rot{from{opacity:0;transform:rotate(-12deg) scale(.95)}to{opacity:1;transform:none}}
@keyframes sn-bounce{0%{opacity:0;transform:translateY(40px)}60%{opacity:1;transform:translateY(-10px)}80%{transform:translateY(4px)}100%{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){[data-sn-anim]{opacity:1 !important;animation:none !important}}
`;
