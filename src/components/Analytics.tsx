// Google Analytics 4 / Google Tag Manager for the public website.
// Nothing loads until the visitor allows "analytics" cookies in the banner (PDPA). The IDs are public and set
// in SEO & AI Visibility → การเชื่อมต่อ; API keys for reading reports stay on the server.
import { useEffect, useState } from "react";
import { setAnalyticsInUse, useConsent } from "../lib/consent";
import { normalizeConfig } from "../lib/seo/core";
import { publicFetch } from "../lib/seo/public";

declare global {
  interface Window { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void }
}

let loaded = false;
function load(ga: string, gtm: string) {
  if (loaded) return;
  loaded = true;
  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() { window.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
  // Consent Mode v2: analytics allowed (the visitor just agreed), advertising never
  window.gtag("consent", "default", { analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
  const add = (src: string) => { const s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); };
  if (gtm) {
    window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    add(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
  }
  if (ga) {
    window.gtag("js", new Date());
    window.gtag("config", ga, { anonymize_ip: true });
    add(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga)}`);
  }
}

export function Analytics() {
  const { consent } = useConsent();
  const [ids, setIds] = useState<{ ga: string; gtm: string } | null>(null);
  useEffect(() => {
    publicFetch("site_settings?select=value&key=eq.seo_config").then((r) => {
      const c = normalizeConfig(r[0]?.value);
      setIds({ ga: c.ga4_measurement_id, gtm: c.gtm_container_id });
      setAnalyticsInUse(!!(c.ga4_measurement_id || c.gtm_container_id));
    });
  }, []);
  const allowed = !!consent?.analytics;
  useEffect(() => {
    if (!ids || !(ids.ga || ids.gtm)) return;
    if (allowed) load(ids.ga, ids.gtm);
    else if (loaded) {
      // withdrawn: stop collecting now and remove the analytics cookies
      window.gtag?.("consent", "update", { analytics_storage: "denied" });
      const host = location.hostname.split(".").slice(-2).join(".");
      for (const c of document.cookie.split(";").map((x) => x.split("=")[0].trim()).filter((n) => n.startsWith("_ga"))) {
        for (const d of ["", `; domain=.${host}`, `; domain=${location.hostname}`]) document.cookie = `${c}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d}`;
      }
    }
  }, [ids, allowed]);
  return null;
}
