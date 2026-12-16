// Keeps <title>, description and canonical in step while visitors move around the SPA.
// The first load already gets the full server-rendered head from the edge; this only handles later navigations.
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { supabase, supabaseConfigured } from "../supabase";
import { applyTemplate, normalizeConfig, normalizeEntity, type SeoConfig } from "./core";
import { STATIC_ROUTES } from "./resolve";

let cache: Promise<{ cfg: SeoConfig; brand: string; ov: Map<string, { title: string | null; description: string | null; robots_index: boolean }> }> | null = null;
function load() {
  cache ??= Promise.all([
    supabase.from("site_settings").select("key, value").in("key", ["seo_config", "seo_entity"]),
    supabase.from("seo_pages").select("path, title, description, robots_index"),
  ]).then(([s, p]) => {
    const get = (k: string) => (s.data ?? []).find((r) => r.key === k)?.value;
    return {
      cfg: normalizeConfig(get("seo_config")),
      brand: normalizeEntity(get("seo_entity")).brand_name,
      ov: new Map((p.data ?? []).map((r) => [r.path as string, r as { title: string | null; description: string | null; robots_index: boolean }])),
    };
  });
  return cache;
}

function setMeta(selector: string, make: () => HTMLElement, attr: string, value: string) {
  let el = document.head.querySelector(selector) as HTMLElement | null;
  if (!el) { el = make(); document.head.appendChild(el); }
  el.setAttribute(attr, value);
}

export function useSeoHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    const t = setTimeout(async () => {
      const { cfg, brand, ov } = await load();
      if (!alive) return;
      const path = pathname.replace(/\/+$/, "") || "/";
      const o = ov.get(path);
      const h1 = document.querySelector("main h1")?.textContent?.trim();
      const title = o?.title || (path === "/" ? brand : h1 || STATIC_ROUTES[path]?.name || brand);
      document.title = applyTemplate(title, cfg, brand);
      if (o?.description) setMeta('meta[name="description"]', () => Object.assign(document.createElement("meta"), { name: "description" }), "content", o.description);
      const site = (cfg.site_url || window.location.origin).replace(/\/+$/, "");
      setMeta('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }), "href", site + (path === "/" ? "/" : path) + (path === "/products" ? window.location.search.replace(/[?&](q|sort|promo|stock)=[^&]*/g, "") : ""));
    }, 700);
    return () => { alive = false; clearTimeout(t); };
  }, [pathname]);
}
