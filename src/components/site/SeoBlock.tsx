// Renders an SEO / AEO block of the page builder. The HTML comes from the same pure generator the
// Netlify edge uses (src/lib/seo/blocks.ts), so visitors and crawlers always get identical content.
import { createContext, useContext, useEffect, useMemo, useState, type HTMLAttributes } from "react";
import { KINDS, emptyData, loadBlockData, pageHeadings, seoBlockHtml, seoNodes, type BlockData, type SeoKind, type SeoNodeLike } from "../../lib/seo/blocks";
import { publicFetch } from "../../lib/seo/public";
import type { SiteNode } from "../../lib/site/model";

interface Ctx { data: BlockData; toc: { id: string; text: string; level: number }[] }
const SeoCtx = createContext<Ctx>({ data: emptyData(), toc: [] });

/** Loads everything the page's SEO blocks need in one go (public rows only). */
export function SeoDataProvider({ root, children }: { root: SiteNode; children: React.ReactNode }) {
  const nodes = useMemo(() => seoNodes(root as unknown as SeoNodeLike), [root]);
  // reload only when a block's data references change, not on every style edit
  const key = JSON.stringify(nodes.map((n) => [n.props.kind, n.props.product, n.props.products, n.props.brand, n.props.expert, n.props.author, n.props.reviewer, n.props.refs, n.props.category, n.props.topic]));
  const [data, setData] = useState<BlockData>(emptyData);
  useEffect(() => {
    let alive = true;
    if (!nodes.length) return;
    loadBlockData(publicFetch, nodes).then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const toc = useMemo(() => pageHeadings(root as unknown as SeoNodeLike), [root]);
  return <SeoCtx.Provider value={{ data, toc }}>{children}</SeoCtx.Provider>;
}

export function SeoBlock({ n, attrs, editing }: { n: SiteNode; attrs: HTMLAttributes<HTMLElement> & Record<string, unknown>; editing: boolean }) {
  const { data, toc } = useContext(SeoCtx);
  const html = seoBlockHtml(n.id, n.props.kind as SeoKind, n.props, data, { editing, toc });
  if (!html) return null;
  const rawAccent = n.props.accent ?? KINDS[n.props.kind as SeoKind]?.defaults.accent;
  const accent = typeof rawAccent === "string" && /^#[0-9a-f]{3,8}$/i.test(rawAccent) ? rawAccent : undefined;
  return (
    <div
      className={`sn-seo sn-seo-${String(n.props.kind)} sn-${n.id}`}
      {...attrs}
      style={{ ...(attrs.style as object), ...(accent ? ({ "--sb-accent": accent } as React.CSSProperties) : {}) }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
