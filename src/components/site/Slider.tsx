// Image slider block: slide / fade / continuous strip, auto-play left or right, arrows, dots,
// swipe on touch, hover effects and click actions (full-screen view, link, next image).
import { useCallback, useEffect, useRef, useState, type HTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { safeHref } from "../../lib/site/blocks";
import type { SiteNode } from "../../lib/site/model";

export interface Slide { id: string; src: string; alt?: string; caption?: string; href?: string }
export type SliderMode = "slide" | "fade" | "marquee";
export type SliderHover = "none" | "zoom" | "lift" | "darken" | "gray" | "caption";
export type SliderClick = "none" | "lightbox" | "link" | "next";

export interface SliderProps {
  slides: Slide[];
  mode: SliderMode;
  direction: "left" | "right"; // which way the images travel
  perView: number; perViewMobile: number;
  gap: number;
  autoplay: boolean; interval: number; // seconds per image (marquee: seconds per image to cross)
  speed: number; // ms of the slide/fade transition
  pauseOnHover: boolean;
  arrows: boolean; dots: boolean; captions: boolean;
  hover: SliderHover; click: SliderClick; press: boolean;
  newTab?: boolean;
}

export const SLIDER_DEFAULTS: SliderProps = {
  slides: [], mode: "slide", direction: "right", perView: 1, perViewMobile: 1, gap: 0,
  autoplay: true, interval: 4, speed: 600, pauseOnHover: true,
  arrows: true, dots: true, captions: true, hover: "zoom", click: "lightbox", press: true,
};

export const sliderProps = (n: SiteNode): SliderProps => {
  const p = { ...SLIDER_DEFAULTS, ...(n.props as Partial<SliderProps>) };
  p.slides = Array.isArray(p.slides) ? p.slides.filter((s) => s && typeof s === "object") : [];
  p.perView = clamp(Math.round(+p.perView || 1), 1, 6);
  p.perViewMobile = clamp(Math.round(+p.perViewMobile || 1), 1, 3);
  p.interval = clamp(+p.interval || 4, 1, 60);
  p.speed = clamp(+p.speed || 600, 100, 3000);
  p.gap = clamp(+p.gap || 0, 0, 80);
  return p;
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const PLACEHOLDER = ["#0b2545", "#13315c", "#1d4e89", "#f5a524"];

export function Slider({ n, attrs, editing }: { n: SiteNode; attrs: HTMLAttributes<HTMLElement> & Record<string, unknown>; editing: boolean }) {
  const p = sliderProps(n);
  const slides = editing ? p.slides : p.slides.filter((s) => s.src);
  const rootRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const narrow = width > 0 && width < 640;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const touch = useRef<number | null>(null);
  useEffect(() => { if (editing) setLightbox(null); }, [editing]);

  // per-view follows the block's own width, so the editor's device preview matches the real site
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = slides.length;
  const per = p.mode === "fade" ? 1 : Math.min(narrow ? p.perViewMobile : p.perView, Math.max(count, 1));
  const last = Math.max(0, count - per);
  const i = Math.min(index, last);
  const go = useCallback((to: number) => setIndex(to > last ? 0 : to < 0 ? last : to), [last]);
  const next = () => go(i + 1);
  const prev = () => go(i - 1);

  useEffect(() => {
    if (editing || !p.autoplay || paused || p.mode === "marquee" || last === 0 || lightbox !== null) return;
    const t = setTimeout(() => go(i + 1), p.interval * 1000);
    return () => clearTimeout(t);
  }, [editing, p.autoplay, paused, p.mode, p.interval, last, i, go, lightbox]);

  const right = p.direction === "right";
  const onSlideClick = (k: number, e: React.MouseEvent) => {
    if (editing) return;
    if (p.click === "lightbox") { e.preventDefault(); setLightbox(k % count); }
    else if (p.click === "next") { e.preventDefault(); next(); }
  };

  const slideEl = (s: Slide, k: number, extra?: React.CSSProperties) => {
    const href = p.click === "link" && !editing ? safeHref(s.href) : undefined;
    const body = (
      <>
        {s.src ? <img src={s.src} alt={s.alt ?? ""} loading="lazy" draggable={false} /> : <div className="sn-slide-ph" style={{ background: PLACEHOLDER[k % PLACEHOLDER.length] }}>ภาพที่ {k + 1}<small>เพิ่มรูปที่แผงด้านขวา</small></div>}
        {p.captions && s.caption && <span className="sn-slide-cap">{s.caption}</span>}
      </>
    );
    const style: React.CSSProperties = { ...extra };
    return href ? (
      <a key={`${s.id}:${k}`} className="sn-slide" style={style} href={href} target={p.newTab ? "_blank" : undefined} rel={p.newTab ? "noreferrer" : undefined}>{body}</a>
    ) : (
      <div key={`${s.id}:${k}`} className="sn-slide" style={{ ...style, cursor: !editing && p.click !== "none" && p.click !== "link" ? "pointer" : undefined }} onClick={(e) => onSlideClick(k, e)}>{body}</div>
    );
  };

  const basis = `calc((100% - ${(per - 1) * p.gap}px) / ${per})`;
  let track;
  if (!count) {
    track = editing ? <div className="sn-slide-ph" style={{ background: "#e2e8f0", color: "#64748b" }}>สไลด์ภาพ<small>เพิ่มรูปที่แผงด้านขวา</small></div> : null;
  } else if (p.mode === "fade") {
    track = <div className="sn-fade">{slides.map((s, k) => slideEl(s, k, { opacity: k === i ? 1 : 0, zIndex: k === i ? 1 : 0, transition: `opacity ${p.speed}ms ease`, pointerEvents: k === i ? "auto" : "none" }))}</div>;
  } else if (p.mode === "marquee") {
    const dur = p.interval * count;
    // two copies side by side; the strip moves by exactly one copy and starts over, so it never jumps
    const w = width ? (width - (per - 1) * p.gap) / per : 0;
    track = w ? (
      <div className="sn-marquee" data-dir={p.direction} style={{ animationDuration: `${dur}s`, animationPlayState: editing ? "paused" : undefined }}>
        {[...slides, ...slides].map((s, k) => slideEl(s, k, { width: w, marginRight: p.gap }))}
      </div>
    ) : null;
  } else {
    // "right": items are laid out right-to-left and the strip moves right, so images travel rightwards
    const shift = `calc(${right ? "" : "-"}${i} * (${basis} + ${p.gap}px))`;
    track = (
      <div className="sn-track" style={{ gap: p.gap, flexDirection: right ? "row-reverse" : "row", transform: `translateX(${shift})`, transition: `transform ${p.speed}ms cubic-bezier(.4,0,.2,1)` }}>
        {slides.map((s, k) => slideEl(s, k, { flex: `0 0 ${basis}` }))}
      </div>
    );
  }

  const { className: extraClass, ...rest } = attrs as { className?: string };
  const arrowPrev = right ? next : prev; // the left arrow always shows what is on the left
  const arrowNext = right ? prev : next;
  return (
    <div
      ref={rootRef}
      {...rest}
      className={`sn-slider sn-${n.id}${extraClass ? ` ${extraClass}` : ""}`}
      data-hover={p.hover}
      data-press={p.press ? "" : undefined}
      onMouseEnter={() => p.pauseOnHover && setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current === null || p.mode === "marquee") return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 40) (dx < 0 ? arrowNext : arrowPrev)();
      }}
      style={{ ...(rest as { style?: React.CSSProperties }).style, ["--sn-pause" as string]: p.pauseOnHover ? "paused" : "running" }}
    >
      {track}
      {p.mode !== "marquee" && last > 0 && p.arrows && (
        <>
          <button type="button" className="sn-arrow sn-arrow-l" aria-label="ภาพก่อนหน้า" onClick={arrowPrev}>‹</button>
          <button type="button" className="sn-arrow sn-arrow-r" aria-label="ภาพถัดไป" onClick={arrowNext}>›</button>
        </>
      )}
      {p.mode !== "marquee" && last > 0 && p.dots && (
        <div className="sn-dots">
          {Array.from({ length: last + 1 }, (_, k) => <button key={k} type="button" aria-label={`ไปภาพที่ ${k + 1}`} className={k === i ? "on" : ""} onClick={() => go(k)} />)}
        </div>
      )}
      {lightbox !== null && !editing && createPortal(<Lightbox slides={slides} start={lightbox} onClose={() => setLightbox(null)} />, document.body)}
    </div>
  );
}

function Lightbox({ slides, start, onClose }: { slides: Slide[]; start: number; onClose: () => void }) {
  const [k, setK] = useState(start);
  const n = slides.length;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } // close only the viewer, not the editor preview
      if (e.key === "ArrowRight") setK((x) => (x + 1) % n);
      if (e.key === "ArrowLeft") setK((x) => (x - 1 + n) % n);
    };
    window.addEventListener("keydown", h, true);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h, true); document.body.style.overflow = o; };
  }, [n, onClose]);
  const s = slides[k];
  const btn: React.CSSProperties = { position: "absolute", top: "50%", transform: "translateY(-50%)", width: 48, height: 48, borderRadius: 999, border: 0, background: "rgba(255,255,255,.15)", color: "#fff", fontSize: 30, cursor: "pointer" };
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} className="sn-lightbox" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(2,8,23,.9)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, gap: 12 }}>
      <img key={k} src={s.src} alt={s.alt ?? ""} onClick={(e) => e.stopPropagation()} style={{ maxWidth: "100%", maxHeight: "82vh", objectFit: "contain", borderRadius: 8, animation: "sn-zin .3s ease-out" }} />
      {s.caption && <p style={{ color: "#e2e8f0", margin: 0, textAlign: "center" }}>{s.caption}</p>}
      <p style={{ color: "#94a3b8", margin: 0, fontSize: 13 }}>{k + 1} / {n}</p>
      {n > 1 && <button type="button" aria-label="ภาพก่อนหน้า" style={{ ...btn, left: 16 }} onClick={(e) => { e.stopPropagation(); setK((k - 1 + n) % n); }}>‹</button>}
      {n > 1 && <button type="button" aria-label="ภาพถัดไป" style={{ ...btn, right: 16 }} onClick={(e) => { e.stopPropagation(); setK((k + 1) % n); }}>›</button>}
      <button type="button" aria-label="ปิด" onClick={onClose} style={{ ...btn, top: 32, right: 16, transform: "none", fontSize: 24 }}>×</button>
    </div>
  );
}

/** Slider rules, appended to the builder's base CSS. */
export const SLIDER_CSS = `
.sn-slider{position:relative;overflow:hidden;box-sizing:border-box;width:100%;height:420px;max-width:100%;-webkit-user-select:none;user-select:none}
.sn-track,.sn-marquee{display:flex;height:100%;will-change:transform}
.sn-fade{position:relative;height:100%}
.sn-fade>.sn-slide{position:absolute;inset:0}
.sn-slide{position:relative;display:block;height:100%;overflow:hidden;border-radius:inherit;color:inherit;text-decoration:none;transition:translate .3s ease,box-shadow .3s ease,scale .15s ease}
.sn-slide img{display:block;width:100%;height:100%;object-fit:cover;transition:scale .6s ease,filter .4s ease}
.sn-slide-ph{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;width:100%;height:100%;color:#fff;font-size:20px;font-weight:600}
.sn-slide-ph small{font-size:12px;font-weight:400;opacity:.8}
.sn-slide-cap{position:absolute;left:0;right:0;bottom:0;padding:28px 16px 14px;color:#fff;font-size:15px;background:linear-gradient(transparent,rgba(0,0,0,.65));transition:opacity .3s ease,translate .3s ease}
.sn-slider[data-hover=zoom] .sn-slide:hover img{scale:1.08}
.sn-slider[data-hover=lift] .sn-slide:hover{translate:0 -6px;box-shadow:0 12px 24px rgba(0,0,0,.25)}
.sn-slider[data-hover=lift] .sn-track,.sn-slider[data-hover=lift] .sn-marquee{padding-top:8px;box-sizing:border-box}
.sn-slider[data-hover=darken] .sn-slide::after{content:"";position:absolute;inset:0;background:#000;opacity:0;transition:opacity .3s;pointer-events:none}
.sn-slider[data-hover=darken] .sn-slide:hover::after{opacity:.35}
.sn-slider[data-hover=gray] .sn-slide img{filter:grayscale(1)}
.sn-slider[data-hover=gray] .sn-slide:hover img{filter:none}
.sn-slider[data-hover=caption] .sn-slide-cap{opacity:0;translate:0 12px}
.sn-slider[data-hover=caption] .sn-slide:hover .sn-slide-cap{opacity:1;translate:0 0}
.sn-slider[data-press] .sn-slide:active{scale:.97}
.sn-arrow{position:absolute;top:50%;translate:0 -50%;z-index:2;width:40px;height:40px;border-radius:999px;border:0;background:rgba(255,255,255,.85);color:#0b2545;font-size:26px;line-height:1;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.2);transition:background .2s,scale .15s}
.sn-arrow:hover{background:#fff;scale:1.08}
.sn-arrow:active{scale:.92}
.sn-arrow-l{left:12px}.sn-arrow-r{right:12px}
.sn-dots{position:absolute;left:0;right:0;bottom:12px;z-index:2;display:flex;justify-content:center;gap:6px}
.sn-dots button{width:9px;height:9px;padding:0;border-radius:999px;border:0;background:rgba(255,255,255,.6);cursor:pointer;transition:width .3s,background .3s}
.sn-dots button.on{width:24px;background:#fff}
.sn-marquee{animation:sn-marquee linear infinite;width:max-content}
.sn-marquee>.sn-slide{flex-shrink:0}
.sn-marquee[data-dir=right]{animation-direction:reverse}
.sn-slider:hover .sn-marquee{animation-play-state:var(--sn-pause)}
@keyframes sn-marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion: reduce){.sn-track,.sn-fade>.sn-slide{transition:none !important}.sn-marquee{animation:none}}
`;
