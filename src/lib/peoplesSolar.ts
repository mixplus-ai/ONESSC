import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";

// "โซลาร์ภาคประชาชน รัฐสนับสนุนสูงสุด 75,000 บาท" landing page (/peoples-solar),
// kept in site_settings.key = 'peoples_solar' (edited in เนื้อหาเว็บ → โซลาร์ภาคประชาชน; no extra table needed).

export interface PsBrand { name: string; color: string; image_url: string; link: string }
export interface PsFaq { q: string; a: string }
export interface PeoplesSolar {
  hero_image: string;
  updated_label: string;
  brands: PsBrand[];
  credit_amount: string;
  credit_term: string;
  /** "สอบถาม" / "ติดต่อฝ่ายขาย" buttons; blank = LINE OA from company info. */
  contact_url: string;
  faqs: PsFaq[];
  checked_label: string;
}

export const PS_DEFAULT_CONTACT = "https://line.me/R/ti/p/@siamsolar";

export const DEFAULT_PEOPLES_SOLAR: PeoplesSolar = {
  hero_image: "",
  updated_label: "อัปเดตมาตรการ 15 ธันวาคม 2569",
  brands: [
    { name: "TCL", color: "#b3202c", image_url: "", link: "" },
    { name: "ATMOST", color: "#16424a", image_url: "", link: "" },
    { name: "Solplanet", color: "#e0661a", image_url: "", link: "" },
    { name: "Sunwoda", color: "#1d5aa6", image_url: "", link: "" },
  ],
  credit_amount: "1,000,000",
  credit_term: "3 เดือน",
  contact_url: "",
  faqs: [
    { q: "ได้รับเงิน 75,000 บาททุกคนหรือไม่?", a: "ไม่ใช่ เป็นการสนับสนุนตามค่าใช้จ่ายจริงโดยไม่เกินวงเงินสูงสุด ต้องผ่านเงื่อนไขและการอนุมัติ เงินไม่จ่ายเพียงเพราะสมัครสำเร็จ" },
    { q: "ติดโซลาร์ไว้แล้ว สมัครเพิ่มได้หรือไม่?", a: "ได้หากติดตั้งแผงใหม่ 3–10 kWp ตามเงื่อนไข โดยไม่นับขนาดแผงเดิม และยังต้องตรวจสอบสิทธิและการเชื่อมต่อระบบเป็นรายกรณี" },
    { q: "ใช้สิทธิสนับสนุนพร้อมลดหย่อนภาษีโซลาร์ได้ไหม?", a: "ไม่ได้ตามเงื่อนไขโครงการที่ระบุเกี่ยวกับสิทธิยกเว้นภาษีตาม พ.ร.ฎ. 805 ให้พิจารณาสิทธิที่เหมาะสมก่อนสมัคร" },
    { q: "เลือกผู้ติดตั้งหรือซื้ออุปกรณ์จากร้านใดก็ได้หรือไม่?", a: "ต้องเลือกผู้ติดตั้งที่ขึ้นทะเบียนกับการไฟฟ้าที่ดูแลพื้นที่ ตรวจสอบว่ารุ่นอุปกรณ์และรูปแบบติดตั้งเป็นไปตามข้อกำหนด อย่าใช้ชื่อแบรนด์เพียงอย่างเดียวตัดสินสิทธิ" },
    { q: "เงินสนับสนุนจะได้รับเมื่อใด?", a: "เมื่อดำเนินการติดตั้งและเชื่อมต่อโครงข่ายสำเร็จ จึงยื่นขอรับเงินตามหลักเกณฑ์และเอกสารที่หน่วยงานกำหนด โปรดสอบถามขั้นตอนจ่ายเงินจริงกับ MEA หรือ PEA" },
    { q: "ติดแบตเตอรี่เพิ่มได้หรือไม่?", a: "ปรึกษาผู้ติดตั้งและการไฟฟ้าก่อนเลือกแบตเตอรี่ ตรวจสอบว่าอุปกรณ์และค่าใช้จ่ายส่วนใดได้รับสิทธิตามหลักเกณฑ์ ไม่ควรถือว่าค่าแบตเตอรี่ได้รับเงินสนับสนุนโดยอัตโนมัติ" },
  ],
  checked_label: "ตรวจสอบข้อมูล ณ 17 ธันวาคม 2569 เงื่อนไขอาจปรับเปลี่ยนได้ตามประกาศของหน่วยงานที่รับผิดชอบ",
};

export function mergePeoplesSolar(saved: Partial<PeoplesSolar> | null | undefined): PeoplesSolar {
  return { ...DEFAULT_PEOPLES_SOLAR, ...(saved ?? {}) };
}

let cache: PeoplesSolar | null = null;
const listeners = new Set<(g: PeoplesSolar) => void>();

export async function loadPeoplesSolar(force = false): Promise<PeoplesSolar> {
  if (cache && !force) return cache;
  if (!supabaseConfigured) return (cache = DEFAULT_PEOPLES_SOLAR);
  const { data } = await supabase.from("site_settings").select("value").eq("key", "peoples_solar").maybeSingle();
  cache = mergePeoplesSolar(data?.value as Partial<PeoplesSolar> | undefined);
  listeners.forEach((l) => l(cache!));
  return cache;
}

export async function savePeoplesSolar(next: PeoplesSolar, userId?: string | null) {
  const { error } = await supabase.from("site_settings").upsert({ key: "peoples_solar", value: next, updated_at: new Date().toISOString(), updated_by: userId ?? null });
  if (error) throw error;
  cache = next;
  listeners.forEach((l) => l(next));
}

export function usePeoplesSolar(): PeoplesSolar {
  const [g, setG] = useState<PeoplesSolar>(cache ?? DEFAULT_PEOPLES_SOLAR);
  useEffect(() => {
    listeners.add(setG);
    loadPeoplesSolar().then(setG);
    return () => { listeners.delete(setG); };
  }, []);
  return g;
}
