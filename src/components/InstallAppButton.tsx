import { useState } from "react";
import { Modal } from "./ui";
import { chromeIntentUrl, detectPlatform, lineExternalUrl, promptInstall, useInstallState } from "../lib/pwa";

type Guide = "ios" | "ios-inapp" | "android" | "desktop-chrome" | "desktop-other";

const PhoneIcon = (p: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={p.className} aria-hidden="true">
    <rect x="6" y="2" width="12" height="20" rx="2.5" />
    <path d="M12 7v7m-3-3 3 3 3-3M10 18.5h4" />
  </svg>
);

/** Footer button: installs the site as an app (Chrome) or shows how to add it to the home screen. */
export function InstallAppButton({ className = "" }: { className?: string }) {
  const { canPrompt, installed } = useInstallState();
  const [guide, setGuide] = useState<Guide | null>(null);
  const [copied, setCopied] = useState(false);

  if (installed) {
    return <p className={`inline-flex items-center gap-2 text-xs text-navy-200 ${className}`}><PhoneIcon className="h-4 w-4 text-sun-400" />กำลังใช้งานผ่านแอป SSC</p>;
  }

  async function onClick() {
    // 1) Chrome / Edge / Samsung Internet offered its own install dialog: show it.
    if (canPrompt && (await promptInstall())) return;
    const p = detectPlatform();
    // 2) Android outside Chrome (LINE, Facebook, other browsers): jump to Chrome.
    if (p.android && (p.inApp || !p.chromium)) { window.location.href = chromeIntentUrl(); return; }
    // 3) iPhone/iPad: installing only works from Safari's Share menu.
    if (p.ios && p.line) { window.location.href = lineExternalUrl(); return; }
    if (p.ios) { setGuide(p.inApp ? "ios-inapp" : "ios"); return; }
    if (p.android) { setGuide("android"); return; }
    setGuide(p.chromium ? "desktop-chrome" : "desktop-other");
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(window.location.origin); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  }

  const steps: Record<Guide, { title: string; items: string[] }> = {
    ios: {
      title: "เพิ่ม SSC ไว้ที่หน้าจอโฮม (iPhone / iPad)",
      items: [
        "แตะปุ่ม แชร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น) ที่แถบด้านล่างหรือด้านบนของ Safari",
        "เลื่อนลงแล้วเลือก \"เพิ่มไปยังหน้าจอโฮม\" (Add to Home Screen)",
        "แตะ \"เพิ่ม\" ไอคอน SSC จะอยู่บนหน้าจอโฮม เปิดได้เหมือนแอป",
      ],
    },
    "ios-inapp": {
      title: "เปิดใน Safari ก่อนติดตั้ง",
      items: [
        "แตะเมนู ••• หรือไอคอนเข็มทิศ แล้วเลือก \"เปิดใน Safari\" (Open in Safari)",
        "ใน Safari แตะปุ่ม แชร์ แล้วเลือก \"เพิ่มไปยังหน้าจอโฮม\"",
        "หรือกด \"คัดลอกลิงก์\" ด้านล่าง แล้ววางใน Safari",
      ],
    },
    android: {
      title: "ติดตั้งแอป SSC (Android)",
      items: [
        "แตะเมนู ⋮ มุมขวาบนของ Chrome",
        "เลือก \"ติดตั้งแอป\" หรือ \"เพิ่มลงในหน้าจอหลัก\"",
        "แตะ \"ติดตั้ง\" ไอคอน SSC จะอยู่บนหน้าจอหลัก",
      ],
    },
    "desktop-chrome": {
      title: "ติดตั้งแอป SSC บนคอมพิวเตอร์",
      items: [
        "คลิกไอคอนติดตั้ง (จอมีลูกศร) ทางขวาของช่องที่อยู่เว็บ",
        "หรือเปิดเมนู ⋮ → \"แคสต์ บันทึก และแชร์\" → \"ติดตั้งหน้าเว็บเป็นแอป\"",
        "ถ้าไม่เห็นตัวเลือก แปลว่าติดตั้งไว้แล้ว เปิดได้จากเมนู Start หรือ Launchpad",
      ],
    },
    "desktop-other": {
      title: "ติดตั้งแอป SSC ผ่าน Google Chrome",
      items: [
        "เบราว์เซอร์นี้ติดตั้งเว็บแอปไม่ได้ กด \"คัดลอกลิงก์\" แล้วเปิดใน Google Chrome หรือ Microsoft Edge",
        "ใน Chrome กดปุ่ม \"ติดตั้งแอป\" ที่ท้ายเว็บอีกครั้ง",
        "Safari บน Mac: เมนู ไฟล์ → \"เพิ่มไปยัง Dock\" (Add to Dock)",
      ],
    },
  };

  const g = guide ? steps[guide] : null;
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-2 rounded-xl bg-sun-500 px-4 py-2.5 text-sm font-semibold text-navy-950 shadow transition hover:-translate-y-0.5 hover:bg-sun-400 ${className}`}
      >
        <PhoneIcon className="h-5 w-5" />
        ติดตั้งแอป SSC
      </button>
      <Modal
        open={!!g}
        onClose={() => setGuide(null)}
        title={g?.title ?? ""}
        footer={
          <>
            {(guide === "ios-inapp" || guide === "desktop-other") && (
              <button type="button" onClick={copyLink} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-navy-900 hover:bg-slate-50">
                {copied ? "คัดลอกแล้ว ✓" : "คัดลอกลิงก์"}
              </button>
            )}
            <button type="button" onClick={() => setGuide(null)} className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-800">เข้าใจแล้ว</button>
          </>
        }
      >
        {g && (
          <div className="flex gap-4">
            <img src="/icons/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl shadow" />
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              {g.items.map((t) => <li key={t}>{t}</li>)}
            </ol>
          </div>
        )}
      </Modal>
    </>
  );
}
