import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";
import { PRODUCT_TYPES, type ProductType } from "./claims";

// "วิธีการเคลมสินค้า" guide for customers, kept in site_settings.key = 'claim_guide'
// (edited in เนื้อหาเว็บ → วิธีการเคลม; no extra table needed).

export type StepIcon = "check" | "camera" | "form" | "team" | "truck" | "done" | "box" | "chat" | "shield";
export const STEP_ICONS: { key: StepIcon; label: string }[] = [
  { key: "check", label: "แว่นขยาย (ตรวจสอบ)" },
  { key: "camera", label: "กล้อง (ถ่ายรูป)" },
  { key: "form", label: "เอกสาร (แบบฟอร์ม)" },
  { key: "team", label: "ประแจ (ทีมงาน)" },
  { key: "truck", label: "รถส่งของ" },
  { key: "box", label: "กล่องสินค้า" },
  { key: "shield", label: "โล่ (ประกัน)" },
  { key: "chat", label: "แชท" },
  { key: "done", label: "เครื่องหมายถูก (เสร็จ)" },
];
export interface GuideStep { title: string; text: string; image_url: string; icon?: StepIcon }
export interface GuidePhoto { caption: string; image_url: string }
export interface GuideType {
  key: ProductType;
  checks: string[];   // ตรวจสอบเบื้องต้นก่อนแจ้งเคลม
  info: string[];     // ข้อมูลที่ต้องกรอก
  photos: GuidePhoto[]; // รูปที่ต้องถ่าย + รูปตัวอย่าง
  note: string;
  video_url: string;  // คลิปวิธีลงทะเบียน / แจ้งเคลมของประเภทนี้ (YouTube / Vimeo / ลิงก์อื่น)
}
export interface ClaimGuide {
  intro: string;
  video_url: string;
  steps: GuideStep[];
  prepare: string[];
  types: GuideType[];
  footer_note: string;
}

const ph = (...captions: string[]): GuidePhoto[] => captions.map((caption) => ({ caption, image_url: "" }));

export const DEFAULT_CLAIM_GUIDE: ClaimGuide = {
  intro: "ทำตามขั้นตอนด้านล่าง ตรวจสอบเบื้องต้นและเตรียมรูปถ่ายให้ครบก่อนแจ้งเคลม ช่วยให้ทีมงานตรวจสอบและอนุมัติได้เร็วขึ้น ไม่ต้องถามข้อมูลซ้ำ",
  video_url: "",
  steps: [
    { icon: "check", title: "ตรวจสอบเบื้องต้น", text: "เลือกประเภทสินค้าด้านล่าง แล้วตรวจตามหัวข้อ เช่น ดูรหัส Error รีสตาร์ทเครื่อง วัดค่าแรงดัน เพื่อยืนยันว่าสินค้าเสียจริง", image_url: "" },
    { icon: "camera", title: "เตรียมข้อมูลและถ่ายรูป", text: "จด S/N ของทุกตัวที่เสีย เลข Site ID เลขที่ PO/PI และถ่ายรูปตามตัวอย่างของสินค้าประเภทนั้น", image_url: "" },
    { icon: "form", title: "กรอกแบบฟอร์มแจ้งเคลม", text: "เข้าสู่ระบบ กด \"แจ้งเคลม\" เลือกประเภทการเคลม แบรนด์ รุ่น กรอก S/N อาการเสีย แนบรูป แล้วกดส่ง รับเลขเคลมทันที", image_url: "" },
    { icon: "team", title: "ทีมงานตรวจสอบและดำเนินการ", text: "เจ้าหน้าที่รับเรื่อง ตรวจสอบประกัน และอัปเดตสถานะ ดูความคืบหน้าได้ที่ \"เคลมของฉัน\" ทีมงานจะติดต่อกลับถ้าต้องการข้อมูลเพิ่ม", image_url: "" },
    { icon: "truck", title: "ส่งสินค้า / รับสินค้าเคลม", text: "ส่งสินค้าตัวที่เสียและรับสินค้าตามที่ทีมงานแจ้ง กรอก S/N ตัวที่ส่งคืนในระบบให้ตรงกับที่แจ้งเคลมไว้", image_url: "" },
    { icon: "done", title: "ปิดงาน", text: "ทีมงานตรวจรับครบแล้วปิดงาน ดาวน์โหลดเอกสารเคลมย้อนหลังได้ที่ \"เคลมของฉัน\"", image_url: "" },
  ],
  prepare: [
    "S/N ของสินค้าทุกตัวที่เสีย (ถ่ายรูปป้าย S/N ให้อ่านออกชัด)",
    "เลข Site ID ในระบบมอนิเตอร์",
    "เลขที่ PO หรือ PI ที่สั่งซื้อ (ถ้ามี ช่วยตรวจประกันได้เร็วขึ้น)",
    "ชื่อ EPC / ผู้ติดตั้ง และชื่อโครงการ",
    "อาการเสียและรหัส Error ที่เห็น",
    "รูปถ่ายตามตัวอย่างของสินค้าแต่ละประเภท",
    "ชื่อผู้ติดต่อ เบอร์โทร และที่อยู่จัดส่ง",
  ],
  types: [
    {
      key: "inverter",
      checks: [
        "ดูรหัส Error บนหน้าจอเครื่อง แอป หรือระบบมอนิเตอร์ แล้วจดไว้",
        "ตรวจเบรกเกอร์ AC และสวิตช์ DC ว่าเปิดอยู่ ไฟเข้าครบ",
        "รีสตาร์ท: ปิด AC และ DC รอ 5 นาที แล้วเปิดใหม่ ดูว่าอาการยังอยู่หรือไม่",
        "วัดแรงดัน DC ของแต่ละสตริง และตรวจค่าความเป็นฉนวน (Isolation) ถ้าขึ้น Isolation fault",
        "SolarEdge: เปิด Case กับ SolarEdge Support ก่อน เพื่อรับหมายเลข Case, Issue และ Description",
      ],
      info: ["S/N Inverter", "S/N Manager (บอร์ดสื่อสาร)", "รุ่น / รหัส Inverter", "อาการเสีย / รหัส Error", "SolarEdge: หมายเลข Case, Issue, Description"],
      photos: ph("ป้าย S/N ข้างเครื่อง (อ่านตัวเลขได้ชัด)", "หน้าจอหรือแอปที่แสดงรหัส Error", "ภาพรวมเครื่องที่ติดตั้งหน้างาน", "ขั้วต่อสาย DC / AC ใต้เครื่อง", "หน้าจอระบบมอนิเตอร์ที่แสดงอาการ"),
      note: "",
      video_url: "",
    },
    {
      key: "optimizer",
      checks: [
        "ดูในระบบมอนิเตอร์ว่า Optimizer ตัวไหนไม่รายงานผล หรือกำลังผลิตเป็น 0 W แล้วจดตำแหน่ง",
        "ปิด Inverter แล้ววัดแรงดันขาออกของ Optimizer ปกติจะอยู่ที่ประมาณ 1 V ต่อตัว",
        "ตรวจขั้วต่อ MC4 ว่าเสียบแน่น ไม่ไหม้ ไม่มีน้ำเข้า",
        "ตรวจว่าแผงที่ต่ออยู่ยังผลิตไฟปกติ (วัด Voc ของแผงตัวนั้น)",
      ],
      info: ["S/N ของ Optimizer ทุกตัวที่เสีย", "ตำแหน่งที่เสีย (เช่น 1.1.2.5)", "S/N Inverter ที่ต่ออยู่", "ค่าแรงดัน (V) ที่วัดได้"],
      photos: ph("ป้าย / บาร์โค้ด S/N บนตัว Optimizer", "หน้าจอ Layout ในระบบมอนิเตอร์ที่แสดงตำแหน่งที่เสีย", "มิเตอร์ที่วัดแรงดันขาออก", "ขั้วต่อและสายของ Optimizer"),
      note: "",
      video_url: "",
    },
    {
      key: "panel",
      checks: [
        "ตรวจด้วยตาว่ามีกระจกแตก รอยไหม้ จุดร้อน (Hot spot) กล่องต่อสาย (Junction box) ไหม้ หรือแผงบวม/ลอก",
        "วัดค่า Voc และ Isc ของแผงเทียบกับ Datasheet ในช่วงแดดจัด",
        "ถ้ามีกล้องความร้อน ให้ถ่ายภาพความร้อนของแผง",
        "ตรวจขั้วต่อ MC4 และสายของแผง",
      ],
      info: ["S/N ของแผงทุกแผ่นที่เสีย", "รุ่น / วัตต์ของแผง", "อาการเสีย", "ค่า Voc / Isc ที่วัดได้"],
      photos: ph("ป้ายสเปกด้านหลังแผงที่มี S/N และรุ่น", "ด้านหน้าแผงทั้งแผ่น", "ภาพใกล้จุดที่เสีย (รอยแตก รอยไหม้)", "กล่องต่อสาย (Junction box)", "มิเตอร์ที่วัดค่า Voc / Isc", "ภาพจากกล้องความร้อน (ถ้ามี)"),
      note: "",
      video_url: "",
    },
    {
      key: "battery",
      checks: [
        "ดูรหัส Error ของ BMS บนหน้าจอหรือแอป และระดับประจุ (SOC)",
        "ตรวจสายไฟและสายสื่อสารระหว่างแบตเตอรี่กับ Inverter ว่าต่อแน่น",
        "ตรวจอุณหภูมิที่ติดตั้ง ไม่ร้อนเกิน และไม่มีกลิ่นไหม้หรือบวม",
        "รีสตาร์ทระบบตามคู่มือผู้ผลิตแล้วดูว่าอาการยังอยู่หรือไม่",
      ],
      info: ["S/N แบตเตอรี่ทุกก้อนที่เสีย", "รุ่น / ความจุ", "รหัส Error ของ BMS", "S/N Inverter ที่ต่ออยู่"],
      photos: ph("ป้าย S/N บนตัวแบตเตอรี่", "หน้าจอหรือแอปที่แสดง Error / SOC", "ภาพรวมการติดตั้ง", "สายไฟและสายสื่อสาร"),
      note: "ถ้าแบตเตอรี่บวม มีควัน หรือมีกลิ่นไหม้ ให้ตัดระบบและแจ้งทีมงานทันที ห้ามขนส่งเอง",
      video_url: "",
    },
    {
      key: "accessory",
      checks: [
        "ตรวจว่าเป็นอุปกรณ์รุ่นที่ใช้ร่วมกับระบบได้",
        "ตรวจรอยไหม้ รอยแตก หรือขั้วต่อเสียหาย",
        "สำหรับมิเตอร์ / อุปกรณ์สื่อสาร ให้ดูไฟสถานะและการเชื่อมต่อในระบบมอนิเตอร์",
      ],
      info: ["รหัส / รุ่นอุปกรณ์", "S/N (ถ้ามี)", "อาการเสีย"],
      photos: ph("ป้ายรหัสสินค้า / S/N", "จุดที่เสียหาย", "ภาพการติดตั้งหน้างาน"),
      note: "",
      video_url: "",
    },
    {
      key: "other",
      checks: ["อธิบายอาการให้ละเอียดที่สุด และแนบรูปหรือวิดีโอประกอบ"],
      info: ["รหัส / รุ่นสินค้า", "S/N (ถ้ามี)", "อาการเสีย"],
      photos: ph("ป้ายรหัสสินค้า / S/N", "จุดที่เสียหาย"),
      note: "",
      video_url: "",
    },
  ],
  footer_note: "ไม่แน่ใจว่าต้องเตรียมอะไร ทักฝ่ายบริการทาง LINE ได้เลย",
};

/** Saved guide merged over the defaults; every product type always has an entry. */
export function mergeGuide(saved: Partial<ClaimGuide> | null | undefined): ClaimGuide {
  const g = { ...DEFAULT_CLAIM_GUIDE, ...(saved ?? {}) } as ClaimGuide;
  const byKey = new Map((saved?.types ?? []).map((t) => [t.key, t]));
  g.types = PRODUCT_TYPES.map(({ key }) => {
    const d = DEFAULT_CLAIM_GUIDE.types.find((t) => t.key === key)!;
    return { ...d, ...(byKey.get(key) ?? {}) };
  });
  return g;
}

let cache: ClaimGuide | null = null;
const listeners = new Set<(g: ClaimGuide) => void>();

export async function loadClaimGuide(force = false): Promise<ClaimGuide> {
  if (cache && !force) return cache;
  if (!supabaseConfigured) return (cache = DEFAULT_CLAIM_GUIDE);
  const { data } = await supabase.from("site_settings").select("value").eq("key", "claim_guide").maybeSingle();
  cache = mergeGuide(data?.value as Partial<ClaimGuide> | undefined);
  listeners.forEach((l) => l(cache!));
  return cache;
}

export async function saveClaimGuide(next: ClaimGuide, userId?: string | null) {
  const { error } = await supabase.from("site_settings").upsert({ key: "claim_guide", value: next, updated_at: new Date().toISOString(), updated_by: userId ?? null });
  if (error) throw error;
  cache = next;
  listeners.forEach((l) => l(next));
}

export function useClaimGuide(): ClaimGuide {
  const [g, setG] = useState<ClaimGuide>(cache ?? DEFAULT_CLAIM_GUIDE);
  useEffect(() => {
    listeners.add(setG);
    loadClaimGuide().then(setG);
    return () => { listeners.delete(setG); };
  }, []);
  return g;
}

/** YouTube / Vimeo link → embeddable URL, else null. */
export function videoEmbed(url: string): string | null {
  const u = url.trim();
  const yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = u.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}
