import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";

/** Privacy settings kept in site_settings.key = 'privacy' (edited on the PDPA admin page). */
export interface PrivacySettings {
  controller_name: string;      // ผู้ควบคุมข้อมูลส่วนบุคคล (ชื่อนิติบุคคล)
  controller_address: string;
  controller_tax_id: string;
  dpo_name: string;             // เจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล / ผู้ประสานงาน
  dpo_email: string;
  dpo_phone: string;
  policy_version: string;       // e.g. "1.0"
  effective_date: string;       // yyyy-mm-dd
  retention_contact_days: number;
  retention_cookie_log_days: number;
  extra_policy: string;         // free text appended to the policy
  terms_extra: string;          // free text appended to the terms of use
}

export const DEFAULT_PRIVACY: PrivacySettings = {
  controller_name: "",
  controller_address: "",
  controller_tax_id: "",
  dpo_name: "เจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล",
  dpo_email: "",
  dpo_phone: "",
  policy_version: "1.0",
  effective_date: "2026-12-16",
  retention_contact_days: 730,
  retention_cookie_log_days: 1095,
  extra_policy: "",
  terms_extra: "",
};

let cache: PrivacySettings | null = null;
const listeners = new Set<(s: PrivacySettings) => void>();

export async function loadPrivacy(force = false): Promise<PrivacySettings> {
  if (cache && !force) return cache;
  if (!supabaseConfigured) return (cache = DEFAULT_PRIVACY);
  const { data } = await supabase.from("site_settings").select("value").eq("key", "privacy").maybeSingle();
  cache = { ...DEFAULT_PRIVACY, ...((data?.value as Partial<PrivacySettings>) ?? {}) };
  listeners.forEach((l) => l(cache!));
  return cache;
}

export async function savePrivacy(next: PrivacySettings) {
  const { error } = await supabase.from("site_settings").upsert({ key: "privacy", value: next });
  if (error) throw error;
  cache = next;
  listeners.forEach((l) => l(next));
}

export function usePrivacySettings(): PrivacySettings {
  const [s, setS] = useState<PrivacySettings>(cache ?? DEFAULT_PRIVACY);
  useEffect(() => {
    listeners.add(setS);
    loadPrivacy().then(setS);
    return () => { listeners.delete(setS); };
  }, []);
  return s;
}

/** Data-subject rights (ม.30–36) a signed-in user can request. */
export const REQUEST_KIND: Record<string, { label: string; text: string }> = {
  access: { label: "ขอเข้าถึงและขอสำเนาข้อมูล", text: "ขอดูและขอรับสำเนาข้อมูลส่วนบุคคลของฉัน และขอทราบแหล่งที่มา (ม.30)" },
  portability: { label: "ขอโอนย้ายข้อมูล", text: "ขอรับข้อมูลในรูปแบบที่อ่านด้วยเครื่องได้ หรือให้ส่งไปยังผู้ควบคุมข้อมูลรายอื่น (ม.31)" },
  rectify: { label: "ขอแก้ไขข้อมูลให้ถูกต้อง", text: "ข้อมูลที่ฉันแก้เองไม่ได้ เช่น ชื่อบนใบประกาศ ข้อมูลบริษัท ประวัติเคลม (ม.35)" },
  object: { label: "คัดค้านการประมวลผล", text: "คัดค้านการเก็บ ใช้ หรือเปิดเผยข้อมูลที่อาศัยประโยชน์โดยชอบด้วยกฎหมาย หรือเพื่อการตลาด (ม.32)" },
  restrict: { label: "ขอระงับการใช้ข้อมูล", text: "ขอให้ระงับการใช้ข้อมูลไว้ชั่วคราวระหว่างตรวจสอบ (ม.34)" },
  withdraw: { label: "ถอนความยินยอม", text: "ถอนความยินยอมที่เคยให้ไว้ เช่น การรับข่าวสารการตลาด (ม.19)" },
  delete: { label: "ขอลบข้อมูล / ปิดบัญชี", text: "ขอลบหรือทำให้ข้อมูลไม่สามารถระบุตัวตนได้ และปิดบัญชี (ม.33) ข้อมูลที่กฎหมายบังคับให้เก็บ เช่น เอกสารภาษี จะเก็บต่อจนครบกำหนด" },
};

export const REQUEST_STATUS: Record<string, { label: string; tone: "amber" | "navy" | "green" | "red" }> = {
  pending: { label: "รอดำเนินการ", tone: "amber" },
  in_progress: { label: "กำลังดำเนินการ", tone: "navy" },
  done: { label: "เสร็จแล้ว", tone: "green" },
  rejected: { label: "ปฏิเสธ", tone: "red" },
};

export const CONSENT_PURPOSE: Record<string, string> = {
  privacy_notice: "รับทราบนโยบายความเป็นส่วนตัว",
  marketing: "รับข่าวสารการตลาด",
  cookie_functional: "คุกกี้เพื่อการใช้งาน",
  cookie_analytics: "คุกกี้วิเคราะห์",
  cookie_marketing: "คุกกี้การตลาด",
};

export const CONSENT_SOURCE: Record<string, string> = {
  register: "ตอนสมัคร", profile: "หน้าโปรไฟล์", cookie_banner: "แบนเนอร์คุกกี้", request: "คำขอ", admin: "ผู้ดูแล", web: "เว็บไซต์",
};

/** Write an audit line when someone downloads personal data. Never blocks the download. */
export function logDataAccess(action: string, target: string, detail?: Record<string, unknown>) {
  if (!supabaseConfigured) return;
  void supabase.rpc("log_data_access", { p_action: action, p_target: target, p_detail: detail ?? null });
}
