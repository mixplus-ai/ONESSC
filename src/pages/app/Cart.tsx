import { useEffect, useMemo, useState } from "react";

/** กำหนดการใช้งาน picker: preset chips (or a dropdown when compact) + a date for "กำหนดเอง". */
function NeedPicker({ value, onChange, compact, missing }: { value?: NeedBy; onChange: (n: NeedBy | undefined) => void; compact?: boolean; missing?: boolean }) {
  const pick = (k: NeedPreset | "") => onChange(k === "" ? undefined : k === "custom" ? { preset: "custom", date: value?.preset === "custom" ? value.date : undefined } : { preset: k });
  const preview = needPreview(value);
  return (
    <div className={missing ? "rounded-lg bg-red-50 p-1.5 ring-1 ring-red-300" : ""}>
      {compact ? (
        <select value={value?.preset ?? ""} onChange={(e) => pick(e.target.value as NeedPreset | "")} className={`w-full rounded-lg border bg-white px-2 py-1.5 text-xs sm:w-auto ${missing ? "border-red-400 text-red-700" : "border-slate-300 text-slate-700"}`} aria-label="กำหนดการใช้งาน">
          <option value="">— เลือกกำหนดการใช้งาน —</option>
          {NEED_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {NEED_PRESETS.map((p) => (
            <button key={p.key} type="button" onClick={() => pick(p.key)} className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${value?.preset === p.key ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>{p.label}</button>
          ))}
        </div>
      )}
      {value?.preset === "custom" && (
        <input type="date" min={todayIso()} value={value.date ?? ""} onChange={(e) => onChange({ preset: "custom", date: e.target.value || undefined })} className={`mt-1.5 rounded-lg border px-2 py-1 text-xs ${needDate(value) ? "border-slate-300" : "border-red-400"}`} aria-label="วันที่ต้องการใช้งาน" />
      )}
      {preview && <p className="mt-1 text-[11px] text-slate-500">ต้องการใช้งาน {preview}</p>}
      {missing && <p className="mt-1 text-[11px] font-medium text-red-600">กรุณาเลือกกำหนดการใช้งาน</p>}
    </div>
  );
}

import { Link, useLocation, useNavigate } from "react-router-dom";
import { ContactSalesNote, FitBadge, PriceLocked, PriceTag, QtyInput, RankBadge, StockAsOfNote, discountPct } from "../../components/catalog";
import { BoxIcon, CartIcon, TrashIcon } from "../../components/icons";
import { Alert, Button, Card, Empty, Field, Input, PageTitle, Textarea } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { FIT_LABEL, formatBaht, formatQty, loadStockFit, stockAsOf, usePricing, useMyRank, type StockFit } from "../../lib/catalog";
import { mySalesContact, printShopDoc } from "../../lib/shopdocs";
import { preparePrintWindow } from "../../lib/printdoc";
import { useCart, type CartLine } from "../../lib/cart";
import { NEED_PRESETS, needDate, needPayload, needPreview, todayIso, type NeedBy, type NeedPreset } from "../../lib/needBy";
import { errorMessage, supabase } from "../../lib/supabase";

export default function Cart() {
  const { lines: allLines, setQty, remove, setNeed, setPicked, note, setNote } = useCart();
  // only ticked lines are counted, exported and sent; unticked ones stay in the cart
  const lines = allLines.filter((l) => !l.skip);
  const allPicked = allLines.length > 0 && lines.length === allLines.length;
  const { profile } = useAuth();
  const nav = useNavigate();
  const fromBom = (useLocation().state as { fromBom?: number } | null)?.fromBom;
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [busy, setBusy] = useState<"quote" | "reserve" | null>(null);
  const [err, setErr] = useState("");
  // lines still without กำหนดการใช้งาน are outlined in red after a send attempt
  const [tried, setTried] = useState(false);
  const [allNeed, setAllNeed] = useState<NeedBy | undefined>(undefined);
  const needOk = (l: CartLine) => !!needDate(l.need);
  const missingCount = lines.filter((l) => !needOk(l)).length;
  const sameForAll = lines.length > 0 && lines.every((l) => l.need && JSON.stringify(l.need) === JSON.stringify(lines[0].need));

  const variantLines = lines.filter((l) => l.kind === "variant");
  const idKey = variantLines.map((l) => l.id).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const variants = useMemo(() => variantLines.map((l) => ({ id: l.id, sku: l.sku ?? "" })), [idKey]);
  type PriceRow = { id: string; base_price: number | null; show_price?: boolean; special_price?: number | null; special_ends_at?: string | null };
  const [basePrices, setBasePrices] = useState<Map<string, PriceRow>>(new Map());
  const { price, book, gate } = usePricing(variants);
  const rank = useMyRank();
  // quantity-aware stock status per line (มีสินค้า / มีสินค้าบางส่วน / ไม่มีสินค้า); customers never get the number
  const fitKey = variantLines.map((l) => `${l.sku}:${l.qty}`).join(",");
  const [fits, setFits] = useState<Map<string, { fit: StockFit; synced_at: string | null }>>(new Map());
  useEffect(() => {
    const items = variantLines.filter((l) => l.sku).map((l) => ({ sku: l.sku as string, qty: l.qty }));
    let alive = true;
    const t = setTimeout(() => loadStockFit(items).then((m) => alive && setFits(m)), 250);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  const fitOf = (l: (typeof lines)[number]) => (l.sku ? fits.get(l.sku)?.fit : undefined);
  const asOf = stockAsOf(fits.values());

  // base prices for the price tag (the cart only stores ids)
  useEffect(() => {
    if (!variants.length) return;
    supabase
      .from("product_variants")
      .select("*")
      .in("id", variants.map((v) => v.id))
      .then(({ data }) => setBasePrices(new Map(((data ?? []) as PriceRow[]).map((r) => [r.id, r]))));
  }, [variants]);

  const total = variantLines.reduce((sum, l) => {
    const p = price(basePrices.get(l.id) ?? { id: l.id, base_price: null }, l.qty).price;
    return p == null ? sum : sum + p * l.qty;
  }, 0);
  const hasPackage = lines.some((l) => l.kind === "package");
  // not enough stock for the asked quantity → cannot be held from stock, goes through a quote instead
  const noStock = (l: (typeof lines)[number]) => { const f = fitOf(l); return f === "none" || f === "partial" || f === "unknown"; };
  const reservable = variantLines.filter((l) => !noStock(l));
  const waiting = variantLines.length - reservable.length;
  const partial = variantLines.filter((l) => fitOf(l) === "partial").length;

  async function exportPdf() {
    const w = preparePrintWindow();
    if (!w) return;
    const sales = await mySalesContact().catch(() => null);
    await printShopDoc(
      {
        kind: "cart",
        lines: lines.map((l) => ({
          variant_id: l.kind === "variant" ? l.id : null,
          sku: l.sku,
          label: l.kind === "package" ? `แพ็กเกจ · ${l.label}` : l.label,
          qty: l.qty,
          unit_price: l.kind === "variant" ? price(basePrices.get(l.id) ?? { id: l.id, base_price: null }, l.qty).price : null,
          status: l.kind === "variant" ? (fitOf(l) ? FIT_LABEL[fitOf(l) as StockFit].label : null) : "ขอใบเสนอราคา",
          need: needPreview(l.need),
        })),
        customer: { name: contactName || profile?.full_name, email: profile?.email, phone: contactPhone || profile?.phone, company: profile?.company_name, taxId: profile?.tax_id },
        billing: profile?.billing ?? null,
        rank,
        note,
        stockAsOf: asOf,
        sales,
      },
      w,
    );
  }

  async function submit(kind: "quote" | "reserve") {
    const send = kind === "reserve" ? reservable : lines;
    if (!send.length) return setErr("ติ๊กเลือกสินค้าอย่างน้อย 1 รายการ");
    const missing = send.filter((l) => !needOk(l));
    if (missing.length) {
      setTried(true);
      setErr(`กรุณาเลือกกำหนดการใช้งานให้ครบก่อน${kind === "quote" ? "ขอใบเสนอราคา" : "จองสินค้า"} (ยังไม่เลือก ${missing.length} รายการ) เลือกทีละรายการ หรือใช้ “ทุกรายการ” ด้านขวา`);
      document.getElementById(`line-${missing[0].kind}-${missing[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBusy(kind);
    setErr("");
    const items = send.map((l) => (l.kind === "variant" ? { variant_id: l.id, qty: l.qty, ...needPayload(l.need) } : { package_id: l.id, qty: l.qty, ...needPayload(l.need) }));
    const { data, error } =
      kind === "quote"
        ? await supabase.rpc("create_quote_request", { p_items: items, p_note: note, p_contact_name: contactName || null, p_contact_phone: contactPhone || null })
        : await supabase.rpc("create_reservation", { p_items: items, p_note: note });
    setBusy(null);
    if (error) return setErr(errorMessage(error));
    send.forEach((l) => remove(l.kind, l.id));
    setNote("");
    nav("/app/requests", { state: { created: (data as { code: string }).code, kind } });
  }

  return (
    <>
      <div className="hidden lg:block">
        <PageTitle title="ตะกร้า" subtitle="ส่งเป็นคำขอใบเสนอราคา หรือจองสินค้าจากสต๊อกที่มีอยู่" actions={<Link to="/products" className="text-sm font-semibold text-navy-700 hover:underline">+ เลือกสินค้าเพิ่ม</Link>} />
      </div>
      <div className="relative mb-5 overflow-hidden rounded-2xl bg-gradient-to-r from-navy-50 to-sky-100 p-5 ring-1 ring-navy-100 lg:hidden">
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-navy-700 shadow-sm"><CartIcon className="h-6 w-6" /></span>
          <div>
            <p className="text-lg font-bold text-navy-900">ตะกร้าของคุณ</p>
            <p className="text-sm text-slate-600">{lines.length} รายการ · <Link to="/products" className="font-semibold text-navy-700">+ เลือกสินค้าเพิ่ม</Link></p>
          </div>
        </div>
      </div>
      {!!fromBom && allLines.length > 0 && (
        <div className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-navy-900 ring-1 ring-amber-200">
          เพิ่ม {fromBom} รายการจากหน้าคำนวณ BOM ATMOCE แล้ว ตรวจจำนวน เลือกกำหนดการใช้งาน แล้วกด “ขอใบเสนอราคา” สรุประบบอยู่ในช่องหมายเหตุ{" "}
          <Link to="/atmoce-bom#boq" className="font-semibold text-navy-700 underline">กลับไปแก้ BOM</Link>
        </div>
      )}
      {!allLines.length ? (
        <Empty>
          ยังไม่มีสินค้าในรายการ <Link to="/products" className="font-semibold text-navy-700 underline">ไปเลือกสินค้า</Link>
        </Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-3">
            <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 text-sm shadow-sm ring-1 ring-slate-200">
              <input type="checkbox" className="h-5 w-5 accent-navy-700" checked={allPicked} onChange={(e) => setPicked(e.target.checked)} />
              <span className="font-semibold text-navy-900">เลือกทั้งหมด</span>
              <span className="text-slate-500">เลือกแล้ว {lines.length} จาก {allLines.length} รายการ · ส่งขอใบเสนอราคาเฉพาะที่ติ๊ก</span>
            </label>
            {allLines.map((l) => {
              const info = l.kind === "variant" ? price(basePrices.get(l.id) ?? { id: l.id, base_price: null }, l.qty) : null;
              const off = discountPct(info);
              // next ราคาตามจำนวน step: "ซื้อเพิ่มอีก 12 ชิ้น ได้ราคา ฿x/ชิ้น"
              const nextTier = l.kind === "variant" && info?.price != null ? (book.tiers?.get(l.id) ?? []).find((t) => t.min_qty > l.qty && t.price < (info.price as number)) : undefined;
              return (
                <div key={l.kind + l.id} id={`line-${l.kind}-${l.id}`} className={`flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:gap-4 sm:p-4 ${l.skip ? "opacity-55" : ""}`}>
                  <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy-700" checked={!l.skip} onChange={(e) => setPicked(e.target.checked, l.kind, l.id)} aria-label={`เลือก ${l.label}`} />
                  <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 sm:h-24 sm:w-24">
                    {l.image ? <img src={l.image} alt="" className="h-full w-full object-contain p-1.5" /> : <BoxIcon className="text-slate-300" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {l.href ? <Link to={l.href} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:underline sm:text-base">{l.label}</Link> : <p className="text-sm font-semibold text-navy-900 sm:text-base">{l.label}</p>}
                        {l.sku && <p className="truncate font-mono text-[11px] text-slate-500">{l.sku}{l.detail && ` · ${l.detail}`}</p>}
                      </div>
                      <button onClick={() => remove(l.kind, l.id)} className="-mt-1 -mr-1 shrink-0 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="ลบออกจากรายการ">
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {info && <PriceTag size="sm" info={info} />}
                      {off > 0 && <span className="rounded-full px-1.5 text-[11px] font-semibold text-red-600 ring-1 ring-red-300">ลด {off}%</span>}
                      {l.kind === "variant" && l.sku && <FitBadge fit={fitOf(l)} />}
                      {l.kind === "package" && <span className="text-xs text-slate-500">แพ็กเกจ (ขอใบเสนอราคาเท่านั้น)</span>}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <QtyInput value={l.qty} onChange={(n) => setQty(l.kind, l.id, n)} />
                      {info?.price != null && <span className="font-bold text-navy-900">{formatBaht(info.price * l.qty)}</span>}
                    </div>
                    <div className="mt-2 flex flex-wrap items-start gap-x-2 gap-y-1">
                      <span className="pt-1.5 text-xs font-medium text-slate-600">กำหนดการใช้งาน</span>
                      <div className="min-w-0 flex-1"><NeedPicker compact value={l.need} onChange={(n) => setNeed(n, l.kind, l.id)} missing={tried && !l.skip && !needOk(l)} /></div>
                    </div>
                    {nextTier && (
                      <button type="button" onClick={() => setQty(l.kind, l.id, nextTier.min_qty)} className="mt-2 w-full rounded-lg bg-amber-50 px-2.5 py-1.5 text-left text-xs text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">
                        ซื้อเพิ่มอีก <b>{formatQty(nextTier.min_qty - l.qty)}</b> ชิ้น (รวม {formatQty(nextTier.min_qty)}) ได้ราคา <b>{formatBaht(nextTier.price)}</b>/ชิ้น · กดเพื่อปรับจำนวน
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Card className="h-fit space-y-4">
            {rank && <p className="flex items-center gap-2 text-sm text-slate-600">ราคาตาม Rank บริษัท <RankBadge rank={rank} /></p>}
            <ContactSalesNote />
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-slate-500">ยอดประมาณการ (สินค้ารายตัว)</span>
              {gate === "ok" ? <span className="text-xl font-bold text-navy-900">{formatBaht(total)}</span> : <PriceLocked gate={gate} />}
            </div>
            <p className="text-xs text-slate-500">ราคายังไม่รวม VAT และค่าขนส่ง ราคาสุดท้ายยืนยันในใบเสนอราคา</p>
            {variantLines.length > 0 && <StockAsOfNote at={asOf} className="rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200" />}
            <div className="rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200">
              <p className="text-sm font-semibold text-navy-900">กำหนดการใช้งาน <span className="text-red-600">*</span></p>
              <p className="mb-2 text-xs text-slate-600">ต้องการใช้สินค้าเมื่อไร เลือกครั้งเดียวใช้กับทุกรายการ หรือเลือกแยกที่แต่ละรายการ</p>
              <NeedPicker value={allNeed} onChange={(n) => { setAllNeed(n); if (n && needDate(n)) setNeed(n); }} />
              <p className={`mt-2 text-xs ${missingCount ? "text-amber-700" : "text-emerald-700"}`}>
                {missingCount ? `ยังไม่เลือก ${missingCount} จาก ${lines.length} รายการ` : sameForAll ? "ทุกรายการใช้กำหนดเดียวกัน" : "เลือกครบทุกรายการแล้ว (แยกตามรายการ)"}
              </p>
            </div>
            <Field label="รายละเอียดโครงการ / หมายเหตุ">
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ขนาดระบบ สถานที่ติดตั้ง สถานที่ส่งของ" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ชื่อผู้ติดต่อ"><Input value={contactName} placeholder={profile?.full_name ?? ""} onChange={(e) => setContactName(e.target.value)} /></Field>
              <Field label="เบอร์โทร"><Input value={contactPhone} placeholder={profile?.phone ?? ""} onChange={(e) => setContactPhone(e.target.value)} /></Field>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200">
              {profile?.billing?.name ? (
                <>
                  <p>ออกใบเสนอราคา/ใบจองในนาม <span className="font-semibold text-navy-900">{profile.billing.name}</span>{profile.billing.tax_id ? ` (${profile.billing.tax_id})` : ""}</p>
                  <Link to="/app/profile" className="font-medium text-navy-700 underline">แก้ข้อมูลออกเอกสาร</Link>
                </>
              ) : (
                <p>ต้องการเอกสารในนามบริษัท? <Link to="/app/profile" className="font-medium text-navy-700 underline">กรอกข้อมูลออกใบเสร็จ/ใบกำกับภาษี</Link> ในข้อมูลส่วนตัวก่อนส่งคำขอ</p>
              )}
            </div>
            {err && <Alert>{err}</Alert>}
            <Button className="hidden w-full lg:flex" onClick={() => submit("quote")} loading={busy === "quote"} disabled={!!busy || !lines.length}>ขอใบเสนอราคา{lines.length < allLines.length ? ` (${lines.length} รายการ)` : ""}</Button>
            <Button className="w-full" variant="sun" onClick={() => submit("reserve")} loading={busy === "reserve"} disabled={!!busy || !reservable.length}>
              จองสินค้าจากสต๊อก{waiting > 0 && reservable.length > 0 ? ` (${reservable.length} รายการ)` : ""}
            </Button>
            <p className="text-xs text-slate-500">
              การจองจะกันสินค้าไว้ให้ชั่วคราวจนกว่าเจ้าหน้าที่ยืนยันและบันทึกเข้าระบบสต๊อก{hasPackage && " (แพ็กเกจจองไม่ได้ จะคงอยู่ในรายการ)"}
            </p>
            {waiting > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                {waiting} รายการมีสินค้าไม่พอ{partial > 0 ? ` (${partial} รายการมีสินค้าบางส่วน)` : ""} กด “ขอใบเสนอราคา” เพื่อสั่งจอง หรือลดจำนวนให้พอกับสต๊อกแล้วจอง เจ้าหน้าที่จะแจ้งราคาและวันที่ของเข้า
              </p>
            )}
            <Button variant="secondary" className="w-full" onClick={exportPdf}>ส่งออก PDF (ใบเสนอราคาเบื้องต้น)</Button>
          </Card>
        </div>
      )}
      {allLines.length > 0 && <div className="h-28 lg:hidden" aria-hidden />}
      {allLines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          {missingCount > 0 && <p className="mb-1 text-xs text-amber-700">ยังไม่เลือกกำหนดการใช้งาน {missingCount} รายการ</p>}
          <div className="mb-2 flex items-baseline justify-between text-sm">
            <span className="text-slate-500">ยอดประมาณการ</span>
            {gate === "ok" ? <span className="text-lg font-bold text-navy-900">{formatBaht(total)}</span> : <PriceLocked gate={gate} size="sm" />}
          </div>
          <Button className="w-full !rounded-xl !py-3" onClick={() => submit("quote")} loading={busy === "quote"} disabled={!!busy || !lines.length}>ขอใบเสนอราคา{lines.length < allLines.length ? ` (${lines.length} รายการ)` : ""}</Button>
        </div>
      )}
    </>
  );
}
