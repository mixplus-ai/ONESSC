import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CATEGORY_INFO, USED_CATEGORIES, acceptAll, allow, closeCookieSettings, rejectAll, saveConsent, useConsent, type ConsentCategory } from "../../lib/consent";
import { Button, Modal, cx } from "../ui";

/**
 * Bottom cookie bar on the first visit + the "ตั้งค่าคุกกี้" dialog.
 * Accept and reject are the same size and weight (no dark pattern), nothing optional is ticked in advance.
 */
export function CookieBanner() {
  const { decided, settingsOpen } = useConsent();
  const [custom, setCustom] = useState(false);
  return (
    <>
      {!decided && !settingsOpen && !custom && (
        <div role="region" aria-label="การใช้คุกกี้" className="fixed inset-x-0 bottom-0 z-[70] p-3 sm:p-4">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 rounded-2xl bg-white p-4 text-sm text-slate-700 shadow-2xl ring-1 ring-slate-200 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
            <p className="flex-1">
              เว็บไซต์นี้ใช้คุกกี้ที่จำเป็นเพื่อให้เข้าสู่ระบบและใช้ตะกร้าได้ และขอความยินยอมก่อนแสดงแผนที่หรือวิดีโอจากผู้ให้บริการภายนอกซึ่งอาจตั้งคุกกี้ของตัวเอง
              {USED_CATEGORIES.includes("analytics") && " รวมถึงคุกกี้เพื่อการวิเคราะห์ (Google Analytics) ซึ่งจะเปิดเมื่อคุณยินยอมเท่านั้น "}
              อ่าน <Link to="/cookies" className="font-medium text-navy-700 underline">นโยบายคุกกี้</Link> และ{" "}
              <Link to="/privacy" className="font-medium text-navy-700 underline">นโยบายความเป็นส่วนตัว</Link>
            </p>
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => setCustom(true)}>ตั้งค่า</Button>
              <Button variant="secondary" className="flex-1 sm:flex-none" onClick={rejectAll}>ปฏิเสธที่ไม่จำเป็น</Button>
              <Button className="flex-1 sm:flex-none" onClick={acceptAll}>ยอมรับทั้งหมด</Button>
            </div>
          </div>
        </div>
      )}
      {(settingsOpen || custom) && <CookieSettings onClose={() => { setCustom(false); closeCookieSettings(); }} />}
    </>
  );
}

function CookieSettings({ onClose }: { onClose: () => void }) {
  const { consent } = useConsent();
  const [pick, setPick] = useState<Record<ConsentCategory, boolean>>({
    functional: consent?.functional ?? false,
    analytics: consent?.analytics ?? false,
    marketing: consent?.marketing ?? false,
  });
  const save = (p: Record<ConsentCategory, boolean>) => { saveConsent(p); onClose(); };
  return (
    <Modal
      open
      onClose={onClose}
      title="ตั้งค่าคุกกี้"
      footer={
        <>
          <Button variant="secondary" onClick={() => { rejectAll(); onClose(); }}>ปฏิเสธที่ไม่จำเป็น</Button>
          <Button variant="secondary" onClick={() => save(pick)}>บันทึกตัวเลือก</Button>
          <Button onClick={() => { acceptAll(); onClose(); }}>ยอมรับทั้งหมด</Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">เลือกได้ว่าจะให้ใช้คุกกี้ประเภทใด เปลี่ยนใจได้ทุกเมื่อจากลิงก์ "ตั้งค่าคุกกี้" ท้ายเว็บ</p>
      <div className="mt-4 space-y-3">
        <Row title={CATEGORY_INFO.necessary.label} text={CATEGORY_INFO.necessary.text} control={<span className="text-xs font-semibold text-green-700">เปิดตลอด</span>} />
        {USED_CATEGORIES.map((c) => (
          <Row
            key={c}
            title={CATEGORY_INFO[c].label}
            text={CATEGORY_INFO[c].text}
            control={<Switch on={pick[c]} label={CATEGORY_INFO[c].label} onChange={(v) => setPick((p) => ({ ...p, [c]: v }))} />}
          />
        ))}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        {USED_CATEGORIES.includes("analytics") ? "เว็บไซต์นี้ไม่ใช้คุกกี้โฆษณา คุกกี้วิเคราะห์จะเปิดเมื่อคุณยินยอมเท่านั้น" : "เว็บไซต์นี้ไม่ใช้คุกกี้วิเคราะห์หรือคุกกี้โฆษณา"} รายละเอียดใน <Link to="/cookies" onClick={onClose} className="underline">นโยบายคุกกี้</Link>
      </p>
    </Modal>
  );
}

function Row({ title, text, control }: { title: string; text: string; control: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
      <div>
        <p className="font-semibold text-navy-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-600">{text}</p>
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cx("relative inline-flex h-6 w-11 items-center rounded-full transition disabled:opacity-50", on ? "bg-navy-700" : "bg-slate-300")}
    >
      <span className={cx("inline-block h-5 w-5 rounded-full bg-white shadow transition", on ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

/**
 * Third-party embed (Google Maps, YouTube…) that only loads after functional-cookie consent,
 * or after the visitor clicks "โหลดครั้งนี้". Until then nothing is sent to the third party.
 */
export function ConsentEmbed({ provider, className, link, children }: { provider: string; className?: string; link?: string | null; children: ReactNode }) {
  const { consent } = useConsent();
  const [once, setOnce] = useState(false);
  if (consent?.functional || once) return <>{children}</>;
  return (
    <div className={cx("grid place-items-center bg-slate-100 p-4 text-center text-sm text-slate-600", className)}>
      <div className="max-w-xs space-y-2">
        <p>เนื้อหานี้มาจาก <b>{provider}</b> ซึ่งอาจตั้งคุกกี้ของตัวเอง</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => setOnce(true)} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-navy-800 ring-1 ring-slate-300 hover:bg-slate-50">โหลดครั้งนี้</button>
          <button type="button" onClick={() => allow("functional")} className="rounded-lg bg-navy-800 px-3 py-1.5 font-semibold text-white hover:bg-navy-700">อนุญาตเสมอ</button>
        </div>
        {link && <a href={link} target="_blank" rel="noreferrer" className="block text-xs text-navy-700 underline">เปิดใน {provider}</a>}
      </div>
    </div>
  );
}
