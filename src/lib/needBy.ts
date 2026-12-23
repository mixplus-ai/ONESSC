// กำหนดการใช้งาน: when the customer needs the goods (owner, 23 Dec 2026). Chosen per cart line or for all lines
// before ขอใบเสนอราคา / จองสินค้า, saved on each quote / reservation item as a date + the label the customer picked.
export type NeedPreset = "7d" | "1m" | "3m" | "6m" | "custom";
export interface NeedBy { preset: NeedPreset; /** yyyy-mm-dd, only for "custom" */ date?: string }

export const NEED_PRESETS: { key: NeedPreset; label: string }[] = [
  { key: "7d", label: "ภายใน 7 วัน" },
  { key: "1m", label: "ภายใน 1 เดือน" },
  { key: "3m", label: "ภายใน 3 เดือน" },
  { key: "6m", label: "ภายใน 6 เดือน" },
  { key: "custom", label: "กำหนดเอง" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => iso(new Date());

/** The date (yyyy-mm-dd) a choice stands for, counted from today. null = not chosen / custom without a date. */
export function needDate(n: NeedBy | null | undefined, from = new Date()): string | null {
  if (!n) return null;
  if (n.preset === "custom") return n.date && n.date >= iso(from) ? n.date : null;
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  if (n.preset === "7d") d.setDate(d.getDate() + 7);
  else {
    const months = n.preset === "1m" ? 1 : n.preset === "3m" ? 3 : 6;
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return iso(d);
}

export const needLabel = (n: NeedBy | null | undefined) => (n ? NEED_PRESETS.find((p) => p.key === n.preset)?.label ?? null : null);

const thDate = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });

/** "ภายใน 1 เดือน (ภายใน 23 ม.ค. 70)" / "ใช้งาน 5 ก.พ. 70" from a saved item. */
export function needText(i: { need_by?: string | null; need_label?: string | null }): string | null {
  if (!i.need_by) return null;
  const d = thDate(i.need_by);
  return i.need_label && i.need_label !== "กำหนดเอง" ? `${i.need_label} (ภายใน ${d})` : `ภายใน ${d}`;
}

/** Same for a cart line before it is sent. */
export function needPreview(n: NeedBy | null | undefined): string | null {
  const d = needDate(n);
  return d ? needText({ need_by: d, need_label: needLabel(n) }) : null;
}

/** Fields sent with each item to create_quote_request / create_reservation. */
export function needPayload(n: NeedBy | null | undefined): { need_by?: string; need_label?: string } {
  const d = needDate(n);
  return d ? { need_by: d, need_label: needLabel(n) ?? undefined } : {};
}
