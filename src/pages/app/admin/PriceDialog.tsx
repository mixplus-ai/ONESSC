import { useEffect, useState } from "react";
import { Alert, Button, Field, Input, Modal } from "../../../components/ui";
import { formatBaht, QTY_TIER_PRESET, tierRange, type Product, type Variant } from "../../../lib/catalog";
import { errorMessage, supabase } from "../../../lib/supabase";

type Row = { id: string; sku: string; name: string; base: string; special: string };
const toLocalInput = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) : "");
const num = (s: string) => (s.trim() === "" ? null : Number(s));
const round = (n: number) => Math.round(n * 100) / 100;
/** one ราคาตามจำนวน step shared by every SKU of the product: from `min` pieces; pct = helper to fill prices */
type Step = { key: string; min: string; pct: string };
const newKey = () => Math.random().toString(36).slice(2, 9);

/** ราคาและส่วนลด of one product: show/hide price, normal price and ราคาพิเศษ (by amount or % off) per SKU, with an end date. */
export function PriceDialog({ product, onClose }: { product: Product; onClose: (saved: boolean) => void }) {
  const vs = (product.product_variants ?? []).slice().sort((a, b) => a.sort - b.sort || a.sku.localeCompare(b.sku));
  const [show, setShow] = useState(vs.every((v) => v.show_price !== false));
  const [rows, setRows] = useState<Row[]>(vs.map((v) => ({ id: v.id, sku: v.sku, name: v.name, base: v.base_price?.toString() ?? "", special: v.special_price?.toString() ?? "" })));
  const [ends, setEnds] = useState(toLocalInput(vs.find((v) => v.special_ends_at)?.special_ends_at));
  const [pct, setPct] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  // ราคาตามจำนวน (SQL 72)
  const [steps, setSteps] = useState<Step[]>([]);
  const [tierPrice, setTierPrice] = useState<Record<string, string>>({}); // `${variantId}|${stepKey}` → price
  const [tiersReady, setTiersReady] = useState(false);
  useEffect(() => {
    if (!vs.length) return setTiersReady(true);
    supabase
      .from("variant_qty_tiers")
      .select("variant_id, min_qty, price")
      .in("variant_id", vs.map((v) => v.id))
      .order("min_qty")
      .then(({ data, error }) => {
        if (error) setErr(`ราคาตามจำนวน: ${errorMessage(error)} (ต้องรัน SQL 20261217000072_qty_tiers.sql ก่อน)`);
        const rowsT = (data ?? []) as { variant_id: string; min_qty: number; price: number }[];
        const mins = [...new Set(rowsT.map((t) => Number(t.min_qty)))].sort((a, b) => a - b);
        const st = mins.map((m) => ({ key: newKey(), min: String(m), pct: "" }));
        const pr: Record<string, string> = {};
        for (const t of rowsT) {
          const k = st.find((x) => Number(x.min) === Number(t.min_qty))?.key;
          if (k) pr[`${t.variant_id}|${k}`] = String(t.price);
        }
        setSteps(st);
        setTierPrice(pr);
        setTiersReady(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sortedSteps = steps.slice().sort((a, b) => (Number(a.min) || 1e9) - (Number(b.min) || 1e9));
  const setStep = (key: string, patch: Partial<Step>) => setSteps((ss) => ss.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  function applyPreset() {
    const have = new Set(steps.map((x) => Number(x.min)));
    setSteps((ss) => [...ss, ...QTY_TIER_PRESET.filter((m) => !have.has(m)).map((m) => ({ key: newKey(), min: String(m), pct: "" }))]);
  }
  function addStep() {
    const top = Math.max(0, ...steps.map((x) => Number(x.min) || 0));
    setSteps((ss) => [...ss, { key: newKey(), min: top ? String(top * 2) : "10", pct: "" }]);
  }
  function removeStep(key: string) {
    setSteps((ss) => ss.filter((x) => x.key !== key));
    setTierPrice((tp) => Object.fromEntries(Object.entries(tp).filter(([k]) => !k.endsWith(`|${key}`))));
  }
  function fillPct(st: Step) {
    const p = Number(st.pct);
    if (!(p > 0 && p < 100)) return setErr("ใส่ส่วนลดเป็น % ระหว่าง 1–99");
    setErr("");
    setTierPrice((tp) => {
      const next = { ...tp };
      for (const r of rows) if (num(r.base) != null) next[`${r.id}|${st.key}`] = String(round((num(r.base) as number) * (1 - p / 100)));
      return next;
    });
  }

  async function saveTiers() {
    const mins = steps.map((x) => Number(x.min));
    if (mins.some((m) => !Number.isInteger(m) || m < 2)) throw new Error("ราคาตามจำนวน: จำนวนเริ่มต้นต้องเป็นจำนวนเต็มตั้งแต่ 2 ขึ้นไป");
    if (new Set(mins).size !== mins.length) throw new Error("ราคาตามจำนวน: มีขั้นจำนวนซ้ำกัน");
    const ins: { variant_id: string; min_qty: number; price: number }[] = [];
    for (const r of rows)
      for (const st of steps) {
        const v = num(tierPrice[`${r.id}|${st.key}`] ?? "");
        if (v == null) continue;
        if (!(v >= 0)) throw new Error(`${r.sku}: ราคาตามจำนวนไม่ถูกต้อง`);
        const base = num(r.base);
        if (base != null && v >= base) throw new Error(`${r.sku}: ราคาซื้อ ${st.min}+ ต้องต่ำกว่าราคาปกติ`);
        ins.push({ variant_id: r.id, min_qty: Number(st.min), price: v });
      }
    const del = await supabase.from("variant_qty_tiers").delete().in("variant_id", rows.map((r) => r.id));
    if (del.error) throw new Error(`ราคาตามจำนวน: ${errorMessage(del.error)}`);
    if (ins.length) {
      const { error } = await supabase.from("variant_qty_tiers").insert(ins);
      if (error) throw new Error(`ราคาตามจำนวน: ${errorMessage(error)}`);
    }
  }

  function applyPct() {
    const p = Number(pct);
    if (!(p > 0 && p < 100)) return setErr("ใส่ส่วนลดเป็น % ระหว่าง 1–99");
    setErr("");
    setRows((rs) => rs.map((r) => (num(r.base) != null ? { ...r, special: String(round((num(r.base) as number) * (1 - p / 100))) } : r)));
  }

  async function save(clearSpecial = false) {
    setBusy(true);
    setErr("");
    try {
      for (const r of rows) {
        const base = num(r.base);
        const special = clearSpecial ? null : num(r.special);
        if (special != null && base != null && special >= base) throw new Error(`${r.sku}: ราคาพิเศษต้องต่ำกว่าราคาปกติ`);
        const { error } = await supabase
          .from("product_variants")
          .update({
            show_price: show,
            base_price: base,
            special_price: special,
            special_ends_at: special != null && ends ? new Date(`${ends}T23:59:59`).toISOString() : null,
          } satisfies Partial<Variant>)
          .eq("id", r.id);
        if (error) throw new Error(`${r.sku}: ${errorMessage(error)}`);
      }
      if (tiersReady) await saveTiers();
      onClose(true);
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }

  const hasSpecial = rows.some((r) => r.special.trim() !== "");
  return (
    <Modal
      open
      wide
      onClose={() => onClose(false)}
      title={`ราคาและส่วนลด · ${product.name}`}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {hasSpecial && <Button variant="secondary" onClick={() => save(true)} disabled={busy}>ยกเลิกราคาพิเศษ</Button>}
          <Button onClick={() => save()} loading={busy}>บันทึก</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <input type="checkbox" className="mt-1" checked={show} onChange={(e) => setShow(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold text-navy-900">แสดงราคาบนหน้าเว็บ</span>
            <span className="block text-xs text-slate-500">ไม่ติ๊ก = ลูกค้าเห็นคำว่า “สอบถามราคา” แทน (ยังส่งคำขอใบเสนอราคาได้ตามปกติ)</span>
          </span>
        </label>

        {!vs.length ? (
          <p className="text-sm text-slate-500">สินค้านี้ยังไม่มีรหัสสินค้า เพิ่มรหัสในหน้าแก้ไขก่อน</p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-2 rounded-xl bg-red-50 p-3 ring-1 ring-red-100">
              <div className="w-32"><Field label="ลดทุกรหัส (%)"><Input type="number" min="1" max="99" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="เช่น 10" /></Field></div>
              <Button type="button" variant="secondary" onClick={applyPct} disabled={!pct}>คำนวณราคาพิเศษ</Button>
              <div className="w-44"><Field label="ราคาพิเศษถึงวันที่" hint="ว่าง = ไม่มีวันหมด"><Input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} /></Field></div>
            </div>
            <div className="space-y-2">
              {rows.map((r) => {
                const base = num(r.base);
                const sp = num(r.special);
                const off = base && sp != null && sp < base ? Math.round((1 - sp / base) * 100) : 0;
                return (
                  <div key={r.id} className="grid items-end gap-2 rounded-xl p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_9rem_9rem_5rem]">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-slate-500">{r.sku}</p>
                      <p className="truncate text-sm font-medium text-navy-900">{r.name}</p>
                    </div>
                    <Field label="ราคาปกติ" hint="ว่าง = สอบถามราคา"><Input type="number" min="0" step="0.01" value={r.base} onChange={(e) => set(r.id, { base: e.target.value })} /></Field>
                    <Field label="ราคาพิเศษ"><Input type="number" min="0" step="0.01" value={r.special} onChange={(e) => set(r.id, { special: e.target.value })} placeholder="-" /></Field>
                    <p className="pb-2 text-sm font-semibold text-red-600">{off > 0 ? `ลด ${off}%` : ""}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">
              ราคาพิเศษทุกคนเห็นเหมือนกัน ขึ้นป้ายสีแดง “ราคาพิเศษ” และขีดฆ่าราคาปกติ {rows[0]?.base && `เช่น ${formatBaht(num(rows[0].base))}`} ถ้ามีโปรโมชั่นที่ถูกกว่า ระบบใช้ราคาที่ถูกที่สุด
            </p>

            {/* ราคาตามจำนวน */}
            <div className="space-y-3 rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-navy-900">ราคาตามจำนวน (ซื้อมาก ราคาต่อหน่วยถูกลง)</p>
                  <p className="text-xs text-slate-500">ตั้งราคาต่อหน่วยเมื่อซื้อถึงจำนวนที่กำหนด ช่องว่าง = รหัสนั้นไม่มีราคาขั้นนี้</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={applyPreset} disabled={!tiersReady}>ใช้ขั้น 50 / 100 / 200</Button>
                  <Button type="button" variant="secondary" onClick={addStep} disabled={!tiersReady}>+ เพิ่มขั้น (กำหนดเอง)</Button>
                </div>
              </div>
              {!tiersReady ? (
                <p className="text-xs text-slate-500">กำลังโหลด…</p>
              ) : !steps.length ? (
                <p className="text-xs text-slate-500">ยังไม่มีราคาตามจำนวน กด “ใช้ขั้น 50 / 100 / 200” หรือ “+ เพิ่มขั้น” เพื่อกำหนดเอง</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead>
                      <tr className="align-bottom">
                        <th className="pb-2 text-left text-xs font-medium text-slate-500">รหัส / ราคาปกติ</th>
                        {sortedSteps.map((st, i) => (
                          <th key={st.key} className="px-1 pb-2 text-left font-normal">
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-slate-500">ตั้งแต่</span>
                              <Input type="number" min="2" step="1" className="w-20!" value={st.min} onChange={(e) => setStep(st.key, { min: e.target.value })} aria-label="จำนวนเริ่มต้น" />
                              <button type="button" onClick={() => removeStep(st.key)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="ลบขั้นนี้">✕</button>
                            </div>
                            <p className="mt-0.5 text-[11px] font-semibold text-amber-800">{Number(st.min) >= 2 ? tierRange(sortedSteps.map((x) => ({ min_qty: Number(x.min) })), i) : "-"}</p>
                            <div className="mt-1 flex items-center gap-1">
                              <Input type="number" min="1" max="99" className="w-16!" placeholder="ลด %" value={st.pct} onChange={(e) => setStep(st.key, { pct: e.target.value })} aria-label="ส่วนลด %" />
                              <button type="button" onClick={() => fillPct(st)} disabled={!st.pct} className="rounded-md px-1.5 py-1 text-[11px] font-semibold text-navy-700 ring-1 ring-slate-300 hover:bg-white disabled:opacity-40">คำนวณ</button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-100">
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td className="py-1.5 pr-2">
                            <p className="font-mono text-xs text-slate-500">{r.sku}</p>
                            <p className="text-xs text-slate-700">{num(r.base) != null ? formatBaht(num(r.base)) : "สอบถามราคา"}</p>
                          </td>
                          {sortedSteps.map((st) => {
                            const k = `${r.id}|${st.key}`;
                            const v = num(tierPrice[k] ?? "");
                            const base = num(r.base);
                            const off = base && v != null && v < base ? Math.round((1 - v / base) * 100) : 0;
                            return (
                              <td key={st.key} className="px-1 py-1.5">
                                <Input type="number" min="0" step="0.01" className="w-28!" placeholder="-" value={tierPrice[k] ?? ""} onChange={(e) => setTierPrice((tp) => ({ ...tp, [k]: e.target.value }))} />
                                {off > 0 && <p className="text-[11px] font-semibold text-red-600">ลด {off}%</p>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-slate-500">
                ลูกค้าเห็นตารางราคานี้ในหน้าสินค้า และในตะกร้าราคาจะเปลี่ยนเองตามจำนวนที่ใส่ ถ้าลูกค้ามีราคาที่ถูกกว่าอยู่แล้ว (โปรโมชั่น / ราคาพิเศษ / ราคา Rank / ราคาบริษัท) ระบบใช้ราคาที่ถูกที่สุด
              </p>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
