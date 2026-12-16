// Renders a builder page. The editor canvas and the public site use this same component;
// only the editor passes `attrsFor` (selection, drag & drop) and `editing`.
import { useEffect, useMemo, useRef, type HTMLAttributes } from "react";
import { RENDER } from "../../lib/site/blocks";
import { BASE_CSS, buildCss, fontsHref } from "../../lib/site/css";
import { SLIDER_CSS } from "./Slider";
import { SeoDataProvider } from "./SeoBlock";
import { SEO_BLOCK_CSS } from "../../lib/seo/blocks";
import type { SiteDoc, SiteNode } from "../../lib/site/model";

type Attrs = HTMLAttributes<HTMLElement> & Record<string, unknown>;

function RenderNode({ n, attrsFor, editing, editingId }: { n: SiteNode; attrsFor?: (n: SiteNode) => Attrs; editing: boolean; editingId?: string | null }) {
  if (n.hidden && !editing) return null;
  // a text being typed into remounts when typing ends, so React never fights the browser over its DOM
  const children = n.children?.map((c) => <RenderNode key={c.id === editingId ? `${c.id}:edit` : c.id} n={c} attrsFor={attrsFor} editing={editing} editingId={editingId} />);
  const attrs: Attrs = { ...attrsFor?.(n) };
  if (n.anim && !editing) {
    attrs["data-sn-anim"] = n.anim.type;
    attrs["data-sn-trigger"] = n.anim.trigger;
    if (n.anim.repeat) attrs["data-sn-repeat"] = "";
  }
  return <>{RENDER[n.type](n, { attrs, children, editing })}</>;
}

export function SiteRenderer({ doc, attrsFor, editing = false, editingId, extraCss = "" }: { doc: SiteDoc; attrsFor?: (n: SiteNode) => Attrs; editing?: boolean; editingId?: string | null; extraCss?: string }) {
  const { css, fonts } = useMemo(() => buildCss(doc.root), [doc.root]);
  const href = fontsHref(fonts);
  const ref = useRef<HTMLDivElement>(null);

  // entrance animations: play on load or when scrolled into view
  useEffect(() => {
    const el = ref.current;
    if (editing || !el) return;
    const items = [...el.querySelectorAll<HTMLElement>("[data-sn-anim]")];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const t = e.target as HTMLElement;
        if (e.isIntersecting) { t.classList.add("sn-in"); if (!t.hasAttribute("data-sn-repeat")) io.unobserve(t); }
        else if (t.hasAttribute("data-sn-repeat")) t.classList.remove("sn-in");
      }
    }, { threshold: 0.15 });
    for (const t of items) {
      if (t.dataset.snTrigger === "load") t.classList.add("sn-in");
      else io.observe(t);
    }
    return () => io.disconnect();
  }, [doc.root, editing]);

  return (
    <div ref={ref} className={editing ? "sn-page sn-editing" : "sn-page"}>
      {href && <link rel="stylesheet" href={href} />}
      <style>{BASE_CSS + SLIDER_CSS + SEO_BLOCK_CSS + css + extraCss}</style>
      <SeoDataProvider root={doc.root}>
        <RenderNode n={doc.root} attrsFor={attrsFor} editing={editing} editingId={editingId} />
      </SeoDataProvider>
    </div>
  );
}
