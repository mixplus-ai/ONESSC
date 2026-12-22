import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";

// "โซลาร์ภาคประชาชน รัฐสนับสนุนสูงสุด 75,000 บาท" landing page (/peoples-solar),
// kept in site_settings.key = 'peoples_solar' (edited in เนื้อหาเว็บ → โซลาร์ภาคประชาชน; no extra table needed).

export interface PsBrand {
  name: string;
  color: string;
  image_url: string;
  /** Main ("สอบถาม") button: link (blank = page contact link) and text (blank = "สอบถาม {name}"). */
  link: string;
  btn_label?: string;
  /** Second button next to it; shown only when it has both text and link. */
  btn2_label?: string;
  btn2_link?: string;
  /** Line under the brand name; blank = default text. */
  desc?: string;
}

export const PS_BRAND_DESC = "สอบถามรุ่นสินค้า ราคา และเงื่อนไขแพ็กเกจ";
/** "{n}" in a text = number of brand cards. */
export const withCount = (text: string, n: number) => text.replace(/\{n\}/g, String(n));
export interface PsFaq { q: string; a: string }
export interface PsFact { value: string; label: string }
export interface PsItem { title: string; text: string }
export interface PsCostRow { size: string; ref: string; max: string; net: string }
export interface PsUtility { name: string; area: string; call: string; btn: string; url: string }
export interface PsLink { label: string; url: string }

export interface PeoplesSolar {
  // hero
  hero_image: string;
  updated_label: string;
  hero_title: string;
  hero_amount: string;
  hero_unit: string;
  hero_text: string;
  hero_btn_register: string;
  hero_btn_promo: string;
  hero_note: string;
  facts: PsFact[];
  // promotions
  promo_title: string;
  promo_text: string;
  brands: PsBrand[];
  promo_note: string;
  // SSC credit
  credit_show: boolean;
  credit_eyebrow: string;
  credit_title: string;
  credit_text: string;
  credit_btn: string;
  credit_note: string;
  credit_amount: string;
  credit_amount_label: string;
  credit_term: string;
  credit_term_label: string;
  /** "สอบถาม" / "ติดต่อฝ่ายขาย" buttons; blank = LINE OA from company info. */
  contact_url: string;
  // cost example
  cost_title: string;
  cost_text: string;
  cost_rows: PsCostRow[];
  cost_note: string;
  // eligibility
  elig_title: string;
  elig_text: string;
  eligibility: string[];
  prepare: string[];
  prepare_note: string;
  deadlines: PsFact[];
  // steps
  steps_title: string;
  steps_text: string;
  steps: PsItem[];
  // register
  reg_title: string;
  reg_text: string;
  utilities: PsUtility[];
  reg_note: string;
  // more info
  more_title: string;
  more: PsItem[];
  // faq
  faq_title: string;
  faqs: PsFaq[];
  sources: PsLink[];
  checked_label: string;
}

export const PS_DEFAULT_CONTACT = "https://line.me/R/ti/p/@siamsolar";

export const DEFAULT_PEOPLES_SOLAR: PeoplesSolar = {
  hero_image: "",
  updated_label: "อัปเดตมาตรการ 15 ธันวาคม 2569",
  hero_title: "โซลาร์ภาคประชาชน\nรัฐสนับสนุนสูงสุด",
  hero_amount: "75,000",
  hero_unit: "บาท",
  hero_text: "โอกาสของบ้านที่อยากประหยัดค่าไฟ ติดตั้งโซลาร์ขนาด 3–10 kWp รับการสนับสนุนค่าซื้ออุปกรณ์และติดตั้งตามที่จ่ายจริง ภายใต้เงื่อนไขโครงการ",
  hero_btn_register: "ลงทะเบียนกับการไฟฟ้า",
  hero_btn_promo: "ดูโปรโมชั่น {n} แบรนด์",
  hero_note: "การลงทะเบียนไม่รับประกันการได้รับสิทธิหรือการจ่ายเงินสนับสนุน",
  facts: [
    { value: "3–10 kWp", label: "ขนาดแผงที่ติดตั้งใหม่" },
    { value: "31 มี.ค. 2570", label: "กำหนดปิดรับลงทะเบียน" },
    { value: "1 ล้านราย", label: "หรือจนกว่าวงเงินโครงการจะเต็ม" },
  ],
  promo_title: "โปรโมชั่น {n} แบรนด์จาก SSC",
  promo_text: "เลือกโซลูชันให้เหมาะกับบ้านและงบประมาณของคุณ สอบถามรายละเอียดสินค้าและแพ็กเกจที่พร้อมจำหน่าย",
  brands: [
    { name: "TCL", color: "#b3202c", image_url: "", link: "" },
    { name: "ATMOST", color: "#16424a", image_url: "", link: "" },
    { name: "Solplanet", color: "#e0661a", image_url: "", link: "" },
    { name: "Sunwoda", color: "#1d5aa6", image_url: "", link: "" },
  ],
  promo_note: "โปรโมชั่นสินค้าเป็นข้อเสนอของ SSC แยกจากสิทธิเงินสนับสนุนของรัฐ ต้องตรวจสอบรุ่นอุปกรณ์ ผู้ติดตั้ง และคุณสมบัติตามโครงการก่อนซื้อหรือทำสัญญา",
  credit_show: true,
  credit_eyebrow: "สิทธิพิเศษสำหรับลูกค้าธุรกิจ SSC",
  credit_title: "เพิ่มโอกาสทางธุรกิจ\nด้วยวงเงินเครดิตจากสยามโซล่าร์ เซลล์",
  credit_text: "สนับสนุนลูกค้าบริษัทของสยามโซล่าร์ เซลล์ ที่สนใจเข้าร่วมโครงการโซลาร์ภาคประชาชน ด้วยวงเงินเครดิตสำหรับการสั่งซื้อสินค้า เพื่อช่วยบริหารกระแสเงินสดระหว่างดำเนินงาน",
  credit_btn: "ลงทะเบียนเข้าร่วม · ติดต่อฝ่ายขาย",
  credit_note: "วงเงินและระยะเวลาเป็นไปตามเงื่อนไขและการพิจารณาอนุมัติของบริษัท ไม่ใช่เงินสนับสนุนหรือสินเชื่อจากภาครัฐ กรุณาสอบถามรายละเอียดกับฝ่ายขายที่ดูแลคุณ",
  credit_amount: "1,000,000",
  credit_amount_label: "บาท / บริษัท · วงเงินเครดิต",
  credit_term: "3 เดือน",
  credit_term_label: "ระยะเวลาเครดิต",
  contact_url: "",
  cost_title: "ตัวอย่างค่าใช้จ่ายหลังได้รับเงินสนับสนุน",
  cost_text: "ตัวอย่างราคาอ้างอิงจากการแถลงปรับหลักเกณฑ์ ไม่ใช่ราคาโปรโมชั่นของ SSC",
  cost_rows: [
    { size: "3 kWp", ref: "75,000 บาท", max: "75,000 บาท", net: "0 บาท" },
    { size: "5 kWp", ref: "140,000 บาท", max: "75,000 บาท", net: "65,000 บาท" },
    { size: "10 kWp", ref: "220,000 บาท", max: "75,000 บาท", net: "145,000 บาท" },
  ],
  cost_note: "สมมติว่าติดตั้งตามราคาอ้างอิงและได้รับอนุมัติเต็มวงเงิน ไม่ใช่การติดตั้งฟรีหรือการหักเงินทันที ราคาจริงขึ้นกับผลสำรวจและสัญญาของผู้ติดตั้ง",
  elig_title: "เช็กความพร้อมก่อนลงทะเบียน",
  elig_text: "ตรวจสอบเบื้องต้นด้วยตนเอง ไม่มีการส่งหรือจัดเก็บข้อมูลจากแบบเช็กลิสต์นี้",
  eligibility: [
    "เป็นบุคคลธรรมดาสัญชาติไทย",
    "ใช้ไฟฟ้าประเภท 1 สำหรับที่อยู่อาศัย",
    "ชื่อตรงกับเจ้าของมิเตอร์ที่จะติดตั้ง",
    "ยังไม่เคยรับสิทธิในโครงการนี้",
    "ไม่ใช้สิทธิยกเว้นภาษีค่าติดตั้งโซลาร์ตาม พ.ร.ฎ. 805 สำหรับมาตรการดังกล่าว",
    "สามารถติดตั้งแผงใหม่ขนาด 3–10 kWp และเลือกผู้ติดตั้งที่ขึ้นทะเบียนได้",
  ],
  prepare: [
    "ชื่อ นามสกุล บัตรประชาชน เบอร์โทรศัพท์ และอีเมล (ถ้ามี)",
    "บิลค่าไฟล่าสุดและข้อมูลสัญญา/หมายเลขมิเตอร์",
    "ที่อยู่และลักษณะพื้นที่หรือหลังคาที่จะติดตั้ง",
    "ขนาดระบบที่ต้องการ และผู้ติดตั้งที่ขึ้นทะเบียน",
    "ความประสงค์ขอสินเชื่อหรือขายไฟฟ้าส่วนเกิน",
    "หนังสือมอบอำนาจและเอกสารที่เกี่ยวข้อง หากให้ผู้อื่นดำเนินการ",
  ],
  prepare_note: "ผู้รับสวัสดิการแห่งรัฐควรพิจารณาเงื่อนไขสละสิทธิช่วยเหลือค่าไฟทุกมิเตอร์ 20 ปี และข้อจำกัดที่ผูกกับมิเตอร์ที่ติดตั้ง ก่อนสมัคร",
  deadlines: [
    { value: "31 มี.ค. 2570", label: "ลงทะเบียนภายในกำหนด" },
    { value: "31 ส.ค. 2570", label: "ยื่นคำขอเชื่อมต่อโครงข่าย" },
    { value: "30 ก.ย. 2570", label: "เชื่อมต่อโครงข่ายสำเร็จ" },
  ],
  steps_title: "ขั้นตอนเข้าร่วมโครงการ",
  steps_text: "ตั้งแต่ตรวจสอบสิทธิ ไปจนถึงยื่นหลักฐานเพื่อรับเงินสนับสนุน",
  steps: [
    { title: "ตรวจสอบคุณสมบัติ", text: "เช็กประเภทมิเตอร์ ชื่อเจ้าของ และเงื่อนไขสิทธิที่เกี่ยวข้อง" },
    { title: "สมัครกับการไฟฟ้า", text: "เลือก MEA หรือ PEA ตามพื้นที่บ้าน กรอกข้อมูลจริงผ่านเว็บไซต์ทางการ" },
    { title: "เลือกผู้ติดตั้ง", text: "เลือกจากรายชื่อที่ขึ้นทะเบียน นัดสำรวจ รับใบเสนอราคาและพิจารณาสัญญามาตรฐาน" },
    { title: "ติดตั้งตามมาตรฐาน", text: "ดำเนินการด้วยแผงและอินเวอร์เตอร์ที่เหมาะสม เก็บสัญญา ใบกำกับภาษี และหลักฐานชำระเงิน" },
    { title: "เชื่อมต่อโครงข่าย", text: "ยื่นคำขอให้การไฟฟ้าตรวจสอบและดำเนินการเชื่อมต่อให้เสร็จตามกำหนด" },
    { title: "ยื่นขอเงินสนับสนุน", text: "เมื่อเชื่อมต่อสำเร็จ ยื่นเอกสารตามที่หน่วยงานกำหนดและรอผลพิจารณา" },
  ],
  reg_title: "ลงทะเบียนผ่านการไฟฟ้าในพื้นที่",
  reg_text: "เว็บไซต์ SSC ให้ข้อมูลและคำแนะนำสินค้าเท่านั้น การสมัครและอนุมัติเป็นหน้าที่ของหน่วยงานโครงการ",
  utilities: [
    { name: "MEA · การไฟฟ้านครหลวง", area: "กรุงเทพมหานคร นนทบุรี และสมุทรปราการ", call: "สอบถาม 1130 · ลงทะเบียนด้วย ThaID หรือบัตรประชาชน", btn: "ไปยังเว็บไซต์ MEA", url: "https://peoplesolar.mea.or.th/" },
    { name: "PEA · การไฟฟ้าส่วนภูมิภาค", area: "พื้นที่บริการอีก 74 จังหวัด", call: "สอบถาม 1129 หรือติดต่อสำนักงานการไฟฟ้าในพื้นที่", btn: "ไปยังเว็บไซต์ PEA", url: "https://peoplesolar.pea.co.th/" },
  ],
  reg_note: "กรอกเลขบัตรประชาชน ข้อมูลมิเตอร์ และเอกสารสำคัญบนระบบทางการเท่านั้น ไม่ส่งผ่านหน้าเว็บไซต์ SSC นี้",
  more_title: "สิ่งที่ควรรู้เพิ่มเติม",
  more: [
    { title: "ลดค่าไฟ", text: "ตัวอย่างระบบ 3 kWp ผลิตได้ประมาณ 360 หน่วย/เดือน หากใช้เองทั้งหมด ประหยัดได้ราว 1,400 บาท/เดือน ผลจริงขึ้นกับแดดและพฤติกรรมใช้ไฟ" },
    { title: "ขายไฟส่วนเกิน", text: "ตามเงื่อนไขที่ประกาศ อัตรา 2.20 บาท/หน่วย นาน 20 ปี จำกัด 700 หน่วย/เดือน และกำลังขายไม่เกิน 5 kW AC ต่อมิเตอร์ ต้องดำเนินการตามหลักเกณฑ์รับซื้อ" },
    { title: "สินเชื่อและการดูแล", text: "สอบถามสินเชื่อออมสิน ธอส. ธ.ก.ส. และธนาคารอิสลามโดยตรง เงื่อนไขการกู้ขึ้นกับธนาคาร การคุ้มครองงานติดตั้ง ล้างแผงปีละครั้ง และประกันอัคคีภัย 3 หรือ 7 ปี ตามขนาดระบบและสัญญา" },
  ],
  faq_title: "คำถามที่พบบ่อย",
  faqs: [
    { q: "ได้รับเงิน 75,000 บาททุกคนหรือไม่?", a: "ไม่ใช่ เป็นการสนับสนุนตามค่าใช้จ่ายจริงโดยไม่เกินวงเงินสูงสุด ต้องผ่านเงื่อนไขและการอนุมัติ เงินไม่จ่ายเพียงเพราะสมัครสำเร็จ" },
    { q: "ติดโซลาร์ไว้แล้ว สมัครเพิ่มได้หรือไม่?", a: "ได้หากติดตั้งแผงใหม่ 3–10 kWp ตามเงื่อนไข โดยไม่นับขนาดแผงเดิม และยังต้องตรวจสอบสิทธิและการเชื่อมต่อระบบเป็นรายกรณี" },
    { q: "ใช้สิทธิสนับสนุนพร้อมลดหย่อนภาษีโซลาร์ได้ไหม?", a: "ไม่ได้ตามเงื่อนไขโครงการที่ระบุเกี่ยวกับสิทธิยกเว้นภาษีตาม พ.ร.ฎ. 805 ให้พิจารณาสิทธิที่เหมาะสมก่อนสมัคร" },
    { q: "เลือกผู้ติดตั้งหรือซื้ออุปกรณ์จากร้านใดก็ได้หรือไม่?", a: "ต้องเลือกผู้ติดตั้งที่ขึ้นทะเบียนกับการไฟฟ้าที่ดูแลพื้นที่ ตรวจสอบว่ารุ่นอุปกรณ์และรูปแบบติดตั้งเป็นไปตามข้อกำหนด อย่าใช้ชื่อแบรนด์เพียงอย่างเดียวตัดสินสิทธิ" },
    { q: "เงินสนับสนุนจะได้รับเมื่อใด?", a: "เมื่อดำเนินการติดตั้งและเชื่อมต่อโครงข่ายสำเร็จ จึงยื่นขอรับเงินตามหลักเกณฑ์และเอกสารที่หน่วยงานกำหนด โปรดสอบถามขั้นตอนจ่ายเงินจริงกับ MEA หรือ PEA" },
    { q: "ติดแบตเตอรี่เพิ่มได้หรือไม่?", a: "ปรึกษาผู้ติดตั้งและการไฟฟ้าก่อนเลือกแบตเตอรี่ ตรวจสอบว่าอุปกรณ์และค่าใช้จ่ายส่วนใดได้รับสิทธิตามหลักเกณฑ์ ไม่ควรถือว่าค่าแบตเตอรี่ได้รับเงินสนับสนุนโดยอัตโนมัติ" },
  ],
  sources: [
    { label: "ประกาศรัฐบาล 15 ธ.ค. 2569", url: "https://www.thaigov.go.th/th/news/172340" },
    { label: "รายละเอียดจาก PEA", url: "https://www.pea.co.th/news/corporate-news/2761" },
    { label: "หลักเกณฑ์และคู่มือ MEA", url: "https://peoplesolar.mea.or.th/" },
  ],
  checked_label: "ตรวจสอบข้อมูล ณ 17 ธันวาคม 2569 เงื่อนไขอาจปรับเปลี่ยนได้ตามประกาศของหน่วยงานที่รับผิดชอบ",
};

export function mergePeoplesSolar(saved: Partial<PeoplesSolar> | null | undefined): PeoplesSolar {
  const g = { ...DEFAULT_PEOPLES_SOLAR, ...(saved ?? {}) };
  // texts saved before "{n}" existed: count follows the number of brand cards
  if (g.promo_title === "โปรโมชั่น 4 แบรนด์จาก SSC") g.promo_title = DEFAULT_PEOPLES_SOLAR.promo_title;
  if (g.hero_btn_promo === "ดูโปรโมชั่น 4 แบรนด์") g.hero_btn_promo = DEFAULT_PEOPLES_SOLAR.hero_btn_promo;
  return g;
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
