// ATMOCE micro-inverter BOM calculator (ported from the owner's "คำนวณ BOM และ BOQ โซลาร์ ATMOCE" page).
// Only the formulas and SKU codes live here. Names and prices come from the website database
// (product_variants.sku), so the page always shows the same price the viewer would see in the shop.

/** Fallback description when a SKU is not in the website database yet. */
export const ATMOCE_SKUS: [sku: string, desc: string][] = [
  ["MI-500", "Single Phase Micro Inverter - 500W"],
  ["MI-1250", "Single Phase Micro Inverter - 1250W (15 year warranty)"],
  ["MI-1250-P5", "MI-1250 add on warranty 5 year"],
  ["MI-1250-P10", "MI-1250 add on warranty 10 year"],
  ["MC100L", "Single-phase M-Combiner Lite, PV 1 input"],
  ["MC100", "Single-phase M-Combiner, PV 3 input"],
  ["MC100T", "Three-phase M-Combiner, PV 2 input"],
  ["MC100-Wye-4in1", "Three-phase M-Combiner, PV 4 input"],
  ["MC100-Wye-8in1", "Three-phase M-Combiner, PV 8 input"],
  ["MC100PRO-S", "Single Phase M-Combiner PRO"],
  ["MC100PRO-T", "Three Phase M-Combiner PRO"],
  ["MC100PRO-160A-Wye", "M-CombinerX PRO, Wye Grid, 160A"],
  ["MU100S", "Single-phase Backup Box"],
  ["MU100T", "Three-phase Backup Box"],
  ["MG100-Wye", "Gateway for energy management in C&I, Wye Grid"],
  ["MW-025013-A", "1.3 m, Three-terminal AC Cable"],
  ["MW-025025-A", "2.5 m, Three-terminal AC Cable"],
  ["MW-025020-B0", "AC Extension Cable 2.0m"],
  ["MWX-040030-B", "3.0 m Gap, 4.0mm² Three-phase 4cores AC Cable (30 terminal)"],
  ["MWX-040030-B-75", "3.0 m Gap, 4.0mm² Three-phase 4cores AC Cable (75 terminal)"],
  ["MT-04003-A", "Single-phase junction adapter, 40A-3cores"],
  ["MT-03205-A", "Three-phase junction adapter, 32A-5cores"],
  ["MT-04002-2in1", "2in1 AC junction connector, 40A-2cores"],
  ["MT-03505-A", "Three-phase cable connector, 35A-5cores"],
  ["MA-CAP-003", "Three-phase AC Cable sealing cap"],
  ["MS-7K-U", "7kWh M-Battery"],
  ["MS-16K-U", "16kWh M-ELV Battbank"],
  ["MS-SCU-RES-U", "Stack Control Unit (SCU) Cap & Base Kit for Residential"],
  ["MS-SCU-CNI", "Stack Control Unit (SCU) of M-ELV BattBank for C&I"],
  ["MS-ACCB-CNI", "AC Connection Base of M-ELV BattBank for C&I"],
  ["MA-CT-250A-T", "Three-phase 250A CT Kits"],
  ["MA-CT-400A-T", "Three-phase 400A CT Kits"],
  ["MA-ESSKits-S", "Single-phase Kits for M-ELV battery with 3rd party PV"],
  ["MA-ESSKits-T", "Three-phase Kits for M-ELV battery with 3rd party PV"],
  ["MEV-7K-S", "Single-phase AC EV Charger, T2C, 7kW"],
  ["MEV-11K-T", "Three-phase AC EV Charger, T2C, 11kW"],
];
export const ATMOCE_DESC = new Map(ATMOCE_SKUS);

export type BomGroup = "p" | "m" | "b" | "c" | "o" | "e" | "x";
export const BOM_GROUP: Record<BomGroup, string> = {
  p: "แผงโซลาร์",
  m: "ระบบหลัก",
  b: "แบตเตอรี่",
  c: "แบตเตอรี่ C&I",
  o: "แบตเตอรี่กับ PV ยี่ห้ออื่น",
  e: "EV Charger",
  x: "รายการที่เพิ่มเอง",
};

export interface BomRow { g: BomGroup; sku: string; q: number; note: string }
export interface BomResult { rows: BomRow[]; only: boolean; warn: string[]; dc: number; ac: number }

export interface HomeInput {
  inv: "mi500" | "mi1250";
  wp: number;
  n: number;
  ph: "1" | "3";
  kwh: number;
  bt: "7k" | "16k";
  cb: "standard" | "pro";
  w: "15" | "20" | "25";
  ev: number;
  bk: boolean;
  o3: boolean;
  /** panel: typed wattage ("custom") or a panel product picked from the website ("product" + variant id) */
  pm?: "custom" | "product";
  pv?: string | null;
}
export interface CniInput {
  wp: number;
  n: number;
  kwh: number;
  cb: "standard" | "pro";
  w: "15" | "20" | "25";
  ev: number;
  o3: boolean;
  pm?: "custom" | "product";
  pv?: string | null;
}

export const HOME_DEFAULT: HomeInput = { inv: "mi500", wp: 630, n: 16, ph: "1", kwh: 0, bt: "7k", cb: "standard", w: "15", ev: 0, bk: false, o3: false };
export const CNI_DEFAULT: CniInput = { wp: 630, n: 100, kwh: 0, cb: "standard", w: "15", ev: 0, o3: false };

const up = Math.ceil;

/** งานบ้าน: MI-500 (1 แผง/ตัว) or MI-1250 (2 แผง/ตัว), 1 or 3 phase, optional battery / EV / backup. */
export function calcHome(i: HomeInput): BomResult {
  const n = +i.n || 0, kwh = +i.kwh || 0, ev = +i.ev || 0, p3 = i.ph === "3", only = !!i.o3 || !n, big = i.bt === "16k";
  const rows: BomRow[] = [], warn: string[] = [];
  const add = (g: BomGroup, sku: string, q: number, note = "") => { if (q > 0) rows.push({ g, sku, q, note }); };
  const m5 = i.inv === "mi500", pro = i.cb === "pro" && !only, bat = up(kwh / (big ? 16 : 7));
  if (!only) {
    const need = m5 ? n : up(n / 2), mi = m5 && !p3 ? Math.min(n, 33) : need;
    add("m", m5 ? "MI-500" : "MI-1250", mi, "ตาม kW AC");
    if (!m5 && i.w !== "15") add("m", "MI-1250-P" + (i.w === "20" ? 5 : 10), mi, "ประกันเพิ่ม " + (i.w === "20" ? 5 : 10) + " ปี");
    const per = m5 ? 60 : 30;
    if (p3) add("m", pro ? "MC100PRO-T" : "MC100T", up(mi / per), pro ? "แทน Combiner + M-Backup" : `รับได้ ${per} ตัว ต่อ 1 ตู้`);
    else add("m", pro ? "MC100PRO-S" : mi <= (m5 ? 8 : 4) && !(big && bat) ? "MC100L" : "MC100", 1, pro ? "แทน Combiner + M-Backup" : "1 ตัว ต่อ 1 ระบบ");
    add("m", m5 ? "MW-025013-A" : "MW-025025-A", mi, "ตามจำนวนไมโครอินเวอร์เตอร์");
    if (p3) {
      const a = m5 ? (mi > 30 ? 2 : 1) : mi > 24 ? 0 : up(mi / 12);
      if (m5) add("m", "MW-025020-B0", a * 5, "เผื่อ 5 เส้น ต่อ 1 adapter (ปรับตามหน้างาน)");
      add("m", "MT-03205-A", a, "1 ตัว ต่อ 1 PV breaker");
      if (m5 && mi > 54) add("m", "MT-04002-2in1", 6, "ใช้เมื่อไมโครเกิน 54 ตัว");
      if (!m5 && mi > 24) warn.push(`ไมโคร ${mi} ตัว เกินช่วงที่สูตรรองรับ (24 ตัว) จึงไม่มี MT-03205-A ในรายการ ต้องเพิ่มเอง`);
      if (m5 && mi > 60) warn.push(`ใช้ตู้ ${up(mi / 60)} ตู้ แต่สูตรให้ MT-03205-A, สายต่อ และ 2in1 เท่ากับ 1 ตู้ ต้องเพิ่มตามจำนวนตู้จริง`);
    } else {
      add("m", "MT-04003-A", m5 ? (mi < 12 ? 1 : mi < 24 ? 2 : 3) : mi > 12 ? 0 : up(mi / 4), "1 ตัว ต่อ 1 วงจร PV");
      if (mi > 27) add("m", "MT-04002-2in1", 3, "ใช้แบ่งเป็น 2 สตริง");
      if (m5 && n > 33) warn.push(`แผง ${n} แผงต้องใช้ MI-500 จำนวน ${n} ตัว แต่ระบบ 1 เฟสจำกัดไว้ที่ 33 ตัว รายการนี้จึงไม่ครบ ควรเปลี่ยนเป็น 3 เฟสหรือแบ่งระบบ`);
      if (!m5 && mi > 12) warn.push(`ไมโคร ${mi} ตัว เกินช่วงที่สูตรรองรับสำหรับ 1 เฟส (12 ตัว) จึงไม่มี MT-04003-A ในรายการ ควรเปลี่ยนเป็น 3 เฟสหรือแบ่งระบบ`);
    }
  }
  const g: BomGroup = only ? "o" : "b";
  if (big) {
    const s = up(bat / 5);
    add(g, "MS-16K-U", bat, "แบตก้อนละ 16 kWh");
    add(g, "MS-SCU-RES-U", s, "1 ตัว ต่อแบต 5 ก้อน");
    add(g, "MA-CT-250A-T", s * (only ? 2 : 1), only ? "2 ตัว ต่อ 1 SCU (ติดกับ PV ยี่ห้ออื่น)" : "1 ตัว ต่อ 1 SCU");
  } else {
    const mx = p3 ? 6 : 3;
    add(g, "MS-7K-U", bat, only ? `สูงสุด ${mx} ก้อน สำหรับ ${p3 ? 3 : 1} เฟส` : "แบตก้อนละ 7 kWh");
    if (bat > mx) warn.push(`MS-7K-U ${bat} ก้อน เกินสูงสุด ${mx} ก้อนสำหรับ ${p3 ? 3 : 1} เฟส`);
  }
  if (i.bk && !pro) add(g, p3 ? "MU100T" : "MU100S", 1, "ใช้ไฟจากแบตตอน Grid ดับ");
  if (only && !big && bat) add("o", p3 ? "MA-ESSKits-T" : "MA-ESSKits-S", 1, `สำหรับระบบ ${p3 ? 3 : 1} เฟส`);
  add("e", p3 ? "MEV-11K-T" : "MEV-7K-S", ev, p3 ? "3 เฟส 11 kW" : "1 เฟส 7 kW");
  if (only && !bat) warn.push(i.o3 ? "ยังไม่ได้ใส่ขนาดแบตเตอรี่ (kWh)" : "ยังไม่ได้ใส่จำนวนแผง");
  else if (!n && !i.o3) warn.push("ไม่ได้ใส่จำนวนแผง จึงคิดเป็นงานแบตเตอรี่กับ PV ยี่ห้ออื่น");
  return { rows, only, warn, dc: only ? 0 : (n * (+i.wp || 0)) / 1000, ac: only ? 0 : n * (m5 ? 0.5 : 0.625) };
}

/** งานโรงงานและอาคาร (C&I): MI-1250, 3 phase, Array ละ 15 ตัว. */
export function calcCni(i: CniInput): BomResult {
  const n = +i.n || 0, kwh = +i.kwh || 0, ev = +i.ev || 0, only = !!i.o3 || !n, ac = only ? 0 : n * 0.625;
  const rows: BomRow[] = [], warn: string[] = [];
  const add = (g: BomGroup, sku: string, q: number, note = "") => { if (q > 0) rows.push({ g, sku, q, note }); };
  if (!only) {
    const mi = up(n / 2), a = up(mi / 15);
    add("m", "MI-1250", mi, "ตาม kW AC");
    if (i.w !== "15") add("m", "MI-1250-P" + (i.w === "20" ? 5 : 10), mi, "ประกันเพิ่ม " + (i.w === "20" ? 5 : 10) + " ปี");
    if (i.cb === "pro") add("m", "MC100PRO-160A-Wye", up(ac / 150), "แทน MC100-Wye-4in1/8in1");
    else if (ac < 75) add("m", "MC100-Wye-4in1", 1, "รับ inverter สูงสุด 15x4=60");
    else add("m", "MC100-Wye-8in1", up(ac / 150), "รับ inverter สูงสุด 15x8=120");
    add("m", "MWX-040030-B", up(a / 2), "ทุก String ใช้ 15 terminal");
    add("m", "MT-03505-A", a, "ขั้นต่ำ 1 Array ต่อ 1 ตัว");
    add("m", "MA-CAP-003", a, "ตามจำนวน Array");
  }
  const b = up(kwh / 16), s = up(b / 7);
  add("c", "MS-16K-U", b, "แบตก้อนละ 16 kWh");
  add("c", "MS-SCU-CNI", s, "1 ตัว ต่อแบต 7 ก้อน");
  add("c", "MS-ACCB-CNI", s, "เท่ากับจำนวน SCU");
  add("c", "MA-CT-250A-T", s * (only ? 2 : 1), only ? "2 ตัว ต่อ 1 SCU (ติดกับ PV ยี่ห้ออื่น)" : "1 ตัว ต่อ 1 SCU");
  add("e", "MEV-11K-T", ev, "3 เฟส 11 kW");
  if (only && !b) warn.push(i.o3 ? "ยังไม่ได้ใส่ขนาดแบตเตอรี่ (kWh)" : "ยังไม่ได้ใส่จำนวนแผง");
  return { rows, only, warn, dc: only ? 0 : (n * (+i.wp || 0)) / 1000, ac };
}

/** kWh of battery in a list of rows (for the summary). */
export const batteryKwh = (rows: { sku: string; q: number }[]) =>
  rows.reduce((a, x) => a + (x.sku === "MS-7K-U" ? 7 : x.sku === "MS-16K-U" ? 16 : 0) * x.q, 0);

/** Watts per inverter, for ราคาต่อวัตต์ of the inverter line. */
export const INVERTER_W: Record<string, number> = { "MI-500": 500, "MI-1250": 1250 };

/** Wattage of a solar panel SKU: from a spec like "กำลังไฟ 630 W", else a 300–800 number in the SKU / name ("LR7-72HVH-630M"). */
export function panelWatt(v: { sku: string; name?: string | null; specs?: { label: string; value: string }[] | null; product?: string | null }): number | null {
  for (const sp of v.specs ?? []) {
    if (/กำลัง|power|watt|pmax|wp/i.test(sp.label)) {
      const m = String(sp.value).replace(/,/g, "").match(/\d{3,4}(\.\d+)?/);
      if (m && +m[0] >= 100 && +m[0] <= 1000) return +m[0];
    }
  }
  for (const t of [v.sku, v.name ?? "", v.product ?? ""]) {
    const w = t.match(/(\d{3,4})\s*W(p)?\b/i);
    if (w && +w[1] >= 100 && +w[1] <= 1000) return +w[1];
    const all = [...t.matchAll(/\d{3}/g)].map((m) => +m[0]).filter((n) => n >= 300 && n <= 800);
    if (all.length) return all[all.length - 1];
  }
  return null;
}
