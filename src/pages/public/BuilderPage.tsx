// Public route for pages built in the drag-and-drop editor (only the published copy is ever shown).
// Any other unknown URL falls through to the 404 page.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { SiteRenderer } from "../../components/site/SiteRenderer";
import { Loading } from "../../components/ui";
import { normalizeDoc, type SiteDoc } from "../../lib/site/model";
import { SLUG_RE } from "../../lib/site/api";
import { supabase, supabaseConfigured } from "../../lib/supabase";
import NotFound from "./NotFound";

export default function BuilderPage() {
  const { pathname } = useLocation();
  const slug = pathname.replace(/^\/+|\/+$/g, "");
  const [doc, setDoc] = useState<SiteDoc | null | undefined>(undefined);
  useEffect(() => {
    if (!supabaseConfigured || !SLUG_RE.test(slug)) { setDoc(null); return; }
    let alive = true;
    setDoc(undefined);
    supabase.from("site_published_pages").select("content").eq("slug", slug).maybeSingle()
      .then(({ data }) => { if (alive) setDoc(data ? normalizeDoc(data.content) : null); });
    return () => { alive = false; };
  }, [slug]);
  if (doc === undefined) return <Loading />;
  if (!doc) return <NotFound />;
  return <SiteRenderer doc={doc} />;
}
