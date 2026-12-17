// Public route for pages built in the drag-and-drop editor (only the published copy is ever shown).
// Pages added in เนื้อหาเว็บ → เมนูและหน้าเว็บ (block pages) are checked first.
// Any other unknown URL falls through to the 404 page.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { SiteRenderer } from "../../components/site/SiteRenderer";
import { Loading } from "../../components/ui";
import { normalizeDoc, type SiteDoc } from "../../lib/site/model";
import { SLUG_RE } from "../../lib/site/api";
import { supabase, supabaseConfigured } from "../../lib/supabase";
import NotFound from "./NotFound";
import { HomeSections } from "../../components/home/Sections";
import { loadSettings } from "../../lib/content";
import { findCustomPage } from "../../lib/nav";
import type { CustomPage } from "../../lib/types";

export default function BuilderPage() {
  const { pathname } = useLocation();
  const slug = pathname.replace(/^\/+|\/+$/g, "");
  const [doc, setDoc] = useState<SiteDoc | null | undefined>(undefined);
  const [custom, setCustom] = useState<CustomPage | null>(null);
  useEffect(() => {
    if (!SLUG_RE.test(slug)) { setDoc(null); return; }
    let alive = true;
    setDoc(undefined);
    setCustom(null);
    (async () => {
      const page = findCustomPage(await loadSettings(), slug);
      if (!alive) return;
      if (page) { setCustom(page); setDoc(null); return; }
      if (!supabaseConfigured) { setDoc(null); return; }
      const { data } = await supabase.from("site_published_pages").select("content").eq("slug", slug).maybeSingle();
      if (alive) setDoc(data ? normalizeDoc(data.content) : null);
    })();
    return () => { alive = false; };
  }, [slug]);
  useEffect(() => {
    if (custom) document.title = custom.title;
  }, [custom]);
  if (custom) return <HomeSections sections={custom.sections} />;
  if (doc === undefined) return <Loading />;
  if (!doc) return <NotFound />;
  return <SiteRenderer doc={doc} />;
}
