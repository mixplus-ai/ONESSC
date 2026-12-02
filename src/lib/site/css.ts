// Turns node styles into one stylesheet. Device overrides use container queries on the page
// wrapper, so the editor canvas (any width) and the real site respond the same way.
import { DEVICE_MAX, type Box, type SiteNode, type Style } from "./model";

const SHADOW: Record<NonNullable<Style["shadow"]>, string> = {
  none: "none",
  sm: "0 1px 3px rgba(15,23,42,.12)",
  md: "0 6px 16px rgba(15,23,42,.14)",
  lg: "0 18px 40px rgba(15,23,42,.18)",
};

const px = (v: number | undefined) => (v === undefined ? undefined : `${v}px`);
const box = (b: Box | undefined) =>
  b && [b.t, b.r, b.b, b.l].some((x) => x !== undefined) ? `${b.t ?? 0}px ${b.r ?? 0}px ${b.b ?? 0}px ${b.l ?? 0}px` : undefined;
const safe = (v: string) => v.replace(/[;{}<>]/g, "");
const safeUrl = (v: string) => v.replace(/["\\\n\r]/g, "");

function decls(s: Style, type: SiteNode["type"]): string {
  const d: [string, string | number | undefined][] = [];
  if (s.hide) return "display:none !important;";
  d.push(["width", s.width && safe(s.width)], ["height", s.height && safe(s.height)], ["min-height", s.minHeight && safe(s.minHeight)], ["max-width", s.maxWidth && safe(s.maxWidth)]);
  if (s.display) d.push(["display", s.display]);
  if (s.display === "grid") d.push(["grid-template-columns", s.gridColumns ? `repeat(${s.gridColumns}, minmax(0, 1fr))` : undefined]);
  d.push(["flex-direction", s.flexDirection], ["flex-wrap", s.flexWrap], ["justify-content", s.justifyContent], ["align-items", s.alignItems], ["align-self", s.alignSelf]);
  if (s.flex) d.push(["flex", s.flex === "1" ? "1 1 0%" : "none"]);
  d.push(["gap", px(s.gap)]);
  const pad = box(s.padding);
  if (type === "section" && s.contentWidth) {
    // full-width strip, content kept to contentWidth: side padding grows on wide screens
    const p = s.padding ?? {};
    d.push(["padding", `${p.t ?? 0}px 0 ${p.b ?? 0}px`]);
    d.push(["padding-left", `max(${p.l ?? 0}px, calc((100% - ${safe(s.contentWidth)}) / 2))`]);
    d.push(["padding-right", `max(${p.r ?? 0}px, calc((100% - ${safe(s.contentWidth)}) / 2))`]);
  } else d.push(["padding", pad]);
  d.push(["margin", box(s.margin)]);
  if (s.backgroundImage) {
    const ov = s.overlay ? `linear-gradient(rgba(7,24,48,${s.overlay / 100}), rgba(7,24,48,${s.overlay / 100})), ` : "";
    d.push(["background", `${ov}url("${safeUrl(s.backgroundImage)}") center / cover no-repeat`]);
    if (s.background) d.push(["background-color", safe(s.background)]);
  } else d.push(["background", s.background && safe(s.background)]);
  d.push(["color", s.color && safe(s.color)]);
  d.push(["font-size", px(s.fontSize)], ["font-weight", s.fontWeight], ["line-height", s.lineHeight], ["letter-spacing", px(s.letterSpacing)], ["text-align", s.textAlign]);
  d.push(["border-radius", px(s.radius)]);
  if (s.borderWidth) d.push(["border", `${s.borderWidth}px solid ${safe(s.borderColor || "#cbd5e1")}`]);
  d.push(["box-shadow", s.shadow && SHADOW[s.shadow]], ["opacity", s.opacity === undefined ? undefined : s.opacity / 100]);
  d.push(["object-fit", s.objectFit]);
  return d.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}:${v};`).join("");
}

function walk(n: SiteNode, out: { base: string[]; tablet: string[]; mobile: string[] }) {
  if (n.type !== "page") {
    const sel = `.sn-${n.id}`;
    const b = decls(n.styles, n.type);
    if (b) out.base.push(`${sel}{${b}}`);
    const t = n.responsive?.tablet && decls(n.responsive.tablet, n.type);
    if (t) out.tablet.push(`${sel}{${t}}`);
    const m = n.responsive?.mobile && decls(n.responsive.mobile, n.type);
    if (m) out.mobile.push(`${sel}{${m}}`);
  }
  n.children?.forEach((c) => walk(c, out));
}

export function buildCss(root: SiteNode): string {
  const out = { base: [] as string[], tablet: [] as string[], mobile: [] as string[] };
  walk(root, out);
  return [
    out.base.join("\n"),
    out.tablet.length ? `@container sn-page (max-width: ${DEVICE_MAX.tablet}px){${out.tablet.join("\n")}}` : "",
    out.mobile.length ? `@container sn-page (max-width: ${DEVICE_MAX.mobile}px){${out.mobile.join("\n")}}` : "",
  ].join("\n");
}

/** Shared base rules for every builder page (public and editor). */
export const BASE_CSS = `
.sn-page{container-type:inline-size;container-name:sn-page;width:100%}
.sn-root{display:flex;flex-direction:column;min-height:100%}
.sn-section,.sn-box{box-sizing:border-box;position:relative}
.sn-text{white-space:pre-line;overflow-wrap:anywhere;margin:0}
.sn-image{display:block;max-width:100%}
.sn-button{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;transition:filter .15s}
.sn-button:hover{filter:brightness(1.08)}
`;
