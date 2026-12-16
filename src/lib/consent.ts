import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";

/**
 * Cookie / local-storage consent (PDPA + PDPC cookie guideline).
 * - necessary: login session, cart, banner choice — always on, no consent needed
 * - functional: third-party embeds that set their own cookies (Google Maps, YouTube)
 * - analytics: Google Analytics 4 / Google Tag Manager, only when an ID is set in the SEO Center (then the
 *   banner asks again, because the choice made earlier didn't cover it)
 * - marketing: not used
 * The choice lives in this browser for 12 months, and every choice is logged in consent_records.
 */
export type ConsentCategory = "functional" | "analytics" | "marketing";
export interface ConsentState {
  v: number;
  at: string;
  id: string;
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
  offered?: ConsentCategory[];   // categories the banner showed when this choice was made
}

export const CONSENT_VERSION = 1;
const KEY = "ssc_cookie_consent";
const MAX_AGE_DAYS = 365;

export const CATEGORY_INFO: Record<"necessary" | ConsentCategory, { label: string; text: string }> = {
  necessary: {
    label: "คุกกี้ที่จำเป็น",
    text: "ทำให้เว็บไซต์ทำงานได้ เช่น การเข้าสู่ระบบ ตะกร้าสินค้า และการจำตัวเลือกคุกกี้ของคุณ ปิดไม่ได้",
  },
  functional: {
    label: "คุกกี้เพื่อการใช้งาน (เนื้อหาจากภายนอก)",
    text: "แสดงแผนที่ Google Maps และวิดีโอ YouTube ซึ่งผู้ให้บริการเหล่านี้อาจตั้งคุกกี้ของตัวเอง ถ้าปิดไว้ คุณยังกดโหลดทีละรายการได้",
  },
  analytics: {
    label: "คุกกี้เพื่อการวิเคราะห์",
    text: "Google Analytics / Google Tag Manager ช่วยให้เรารู้ว่าหน้าไหนมีคนใช้มากและมาจากช่องทางใด เพื่อปรับปรุงเว็บไซต์ ไม่ใช้ระบุตัวตนและไม่ใช้โฆษณา",
  },
  marketing: {
    label: "คุกกี้เพื่อการตลาด",
    text: "ใช้แสดงโฆษณาที่ตรงกับความสนใจบนเว็บไซต์อื่น (ตอนนี้ยังไม่ได้ใช้)",
  },
};

function read(): ConsentState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as ConsentState | null;
    if (!s || s.v !== CONSENT_VERSION) return null;
    if (Date.now() - new Date(s.at).getTime() > MAX_AGE_DAYS * 864e5) return null;
    return s;
  } catch {
    return null;
  }
}

let current: ConsentState | null = typeof window === "undefined" ? null : read();
let settingsOpen = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function anonId(): string {
  return current?.id ?? (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2));
}

export function saveConsent(choice: Record<ConsentCategory, boolean>) {
  const next: ConsentState = { v: CONSENT_VERSION, at: new Date().toISOString(), id: anonId(), ...choice, offered: [...USED_CATEGORIES] };
  current = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: choice lasts this visit */ }
  settingsOpen = false;
  emit();
  // evidence of the choice (who = random browser id, or the signed-in user)
  if (supabaseConfigured) {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id ?? null;
      const ua = navigator.userAgent.slice(0, 500);
      const rows = USED_CATEGORIES.map((c) => ({
        user_id: uid, anon_id: next.id, purpose: `cookie_${c}`, granted: next[c], source: "cookie_banner", user_agent: ua,
      }));
      await supabase.from("consent_records").insert(rows);
    })();
  }
}

/** Categories the site actually uses today (the banner only lists these, per the PDPC cookie guideline). */
export let USED_CATEGORIES: ConsentCategory[] = ["functional"];

/** Turned on by the analytics loader when the site has a GA4 / GTM id. */
export function setAnalyticsInUse(on: boolean) {
  const has = USED_CATEGORIES.includes("analytics");
  if (on === has) return;
  USED_CATEGORIES = on ? [...USED_CATEGORIES, "analytics"] : USED_CATEGORIES.filter((c) => c !== "analytics");
  emit();
}
/** A choice counts only if it covered every category in use now. */
const covers = (c: ConsentState | null) => !!c && USED_CATEGORIES.every((k) => (c.offered ?? ["functional"]).includes(k));

export const acceptAll = () => saveConsent({ functional: USED_CATEGORIES.includes("functional"), analytics: USED_CATEGORIES.includes("analytics"), marketing: USED_CATEGORIES.includes("marketing") });
export const rejectAll = () => saveConsent({ functional: false, analytics: false, marketing: false });
export const allow = (c: ConsentCategory) => saveConsent({ functional: current?.functional ?? false, analytics: current?.analytics ?? false, marketing: current?.marketing ?? false, [c]: true });

export function openCookieSettings() {
  settingsOpen = true;
  emit();
}
export function closeCookieSettings() {
  settingsOpen = false;
  emit();
}

export function useConsent() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return { consent: current, decided: covers(current), settingsOpen };
}
