/**
 * "Install app" (PWA / Add to Home Screen) support.
 * Chrome fires `beforeinstallprompt` once, often before the footer is on screen,
 * so it is captured here at start-up and kept until the button asks for it.
 */
import { useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches
    || window.matchMedia?.("(display-mode: window-controls-overlay)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function initPwa() {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* site still works without it */ });
    });
  }
}

export type InstallState = { canPrompt: boolean; installed: boolean };
let snap: InstallState = { canPrompt: false, installed: false };
function getSnap(): InstallState {
  const next = { canPrompt: !!deferred, installed: installed || isStandalone() };
  if (next.canPrompt !== snap.canPrompt || next.installed !== snap.installed) snap = next;
  return snap;
}
export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    getSnap,
    getSnap,
  );
}

/** Show Chrome's own install dialog. Returns false when Chrome hasn't offered one. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const ev = deferred;
  deferred = null;
  emit();
  await ev.prompt();
  const choice = await ev.userChoice.catch(() => null);
  if (choice?.outcome === "accepted") { installed = true; emit(); }
  return true;
}

export type Platform = {
  ios: boolean;
  android: boolean;
  /** In-app browser: LINE, Facebook, Messenger, Instagram, TikTok, Android WebView. */
  inApp: boolean;
  line: boolean;
  /** Chrome, Edge, Samsung Internet, Opera: browsers that can install a web app. */
  chromium: boolean;
  safari: boolean;
};

export function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const line = /\bLine\//i.test(ua);
  const inApp = line || /FBAN|FBAV|FB_IAB|Instagram|Messenger|TikTok|musical_ly|; wv\)/i.test(ua);
  const chromium = !ios && /Chrome\/|Chromium\/|Edg\/|SamsungBrowser|OPR\//.test(ua);
  const safari = /Safari\//.test(ua) && !/Chrome\/|CriOS|FxiOS|EdgiOS|Edg\//.test(ua) && !inApp;
  return { ios, android, inApp, line, chromium, safari };
}

/** Android: an intent link that opens this page in Chrome (falls back to the Play Store page for Chrome). */
export function chromeIntentUrl(href = window.location.href): string {
  const u = new URL(href);
  const fallback = encodeURIComponent(href);
  return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

/** LINE's own switch to open a link in the phone's default browser. */
export function lineExternalUrl(href = window.location.href): string {
  const u = new URL(href);
  u.searchParams.set("openExternalBrowser", "1");
  return u.toString();
}
