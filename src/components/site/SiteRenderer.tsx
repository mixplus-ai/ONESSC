// Renders a builder page. The editor canvas and the public site use this same component;
// only the editor passes `attrsFor` (selection, drag & drop) and `editing`.
import { useMemo, type HTMLAttributes } from "react";
import { RENDER } from "../../lib/site/blocks";
import { BASE_CSS, buildCss } from "../../lib/site/css";
import type { SiteDoc, SiteNode } from "../../lib/site/model";

type Attrs = HTMLAttributes<HTMLElement> & Record<string, unknown>;

function RenderNode({ n, attrsFor, editing, editingId }: { n: SiteNode; attrsFor?: (n: SiteNode) => Attrs; editing: boolean; editingId?: string | null }) {
  if (n.hidden && !editing) return null;
  // a text being typed into remounts when typing ends, so React never fights the browser over its DOM
  const children = n.children?.map((c) => <RenderNode key={c.id === editingId ? `${c.id}:edit` : c.id} n={c} attrsFor={attrsFor} editing={editing} editingId={editingId} />);
  return <>{RENDER[n.type](n, { attrs: attrsFor?.(n) ?? {}, children, editing })}</>;
}

export function SiteRenderer({ doc, attrsFor, editing = false, editingId, extraCss = "" }: { doc: SiteDoc; attrsFor?: (n: SiteNode) => Attrs; editing?: boolean; editingId?: string | null; extraCss?: string }) {
  const css = useMemo(() => BASE_CSS + buildCss(doc.root) + extraCss, [doc.root, extraCss]);
  return (
    <div className={editing ? "sn-page sn-editing" : "sn-page"}>
      <style>{css}</style>
      <RenderNode n={doc.root} attrsFor={attrsFor} editing={editing} editingId={editingId} />
    </div>
  );
}
