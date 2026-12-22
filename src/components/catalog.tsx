import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { FIT_LABEL, PRICE_GATE_LABEL, useMyPriceAccess, formatBaht, formatDate, formatQty, productImage, rankLabel, STOCK_LABEL, tierRange, type PriceGate, type PriceInfo, type QtyTier, type Product, type RankInfo, type StockFit, type StockInfo } from "../lib/catalog";
import { useCart, type CartLine } from "../lib/cart";
import { BoxIcon, CartIcon } from "./icons";
import { Badge, cx } from "./ui";

/** Prices are for signed-in users with an approved company (and Staff): guests → login, no company → register. */
export function usePriceGate(): PriceGate {
  const { session, profile, loading, isStaff } = useAuth();
  if (loading) return "loading";
  if (!session) return "login";
  if (!profile) return "loading";
  if (isStaff) return "ok";
  return profile.company_id && profile.company_status === "approved" ? "ok" : "register";
}

/** "เข้าสู่ระบบเพื่อดูราคา" / "ลงทะเบียนบริษัทเพื่อดูราคา" shown in place of a price. */
export function PriceLocked({ gate, size = "md" }: { gate: Exclude<PriceGate, "ok">; size?: "sm" | "md" | "lg" }) {
  const nav = useNavigate();
  const cls = cx("font-semibold", size === "sm" ? "text-xs" : "text-sm");
  if (gate === "loading") return <span className={cx(cls, "text-slate-400")}>{PRICE_GATE_LABEL.loading}</span>;
  const to = gate === "login" ? "/login" : "/app/profile";
  // a span, not a link: price tags often sit inside a product card that is itself a link
  const go = (e: { preventDefault(): void; stopPropagation(): void }) => {
    e.preventDefault();
    e.stopPropagation();
    nav(to, gate === "login" ? { state: { from: window.location.pathname + window.location.search } } : undefined);
  };
  return (
    <span
      role="link"
      tabIndex={0}
      onClick={go}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && go(e)}
      className={cx(cls, "inline-flex cursor-pointer items-center gap-1 text-navy-700 underline-offset-2 hover:underline")}
    >
      <span aria-hidden>🔒</span>
      {PRICE_GATE_LABEL[gate]}
    </span>
  );
}

export function PriceTag({ info, unit, size = "md" }: { info: PriceInfo; unit?: string; size?: "sm" | "md" | "lg" }) {
  const gate = usePriceGate();
  if (gate !== "ok") return <PriceLocked gate={gate} size={size} />;
  const big = size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg";
  if (info.kind === "ask") return <span className={cx("font-semibold text-slate-500", size === "sm" ? "text-sm" : "text-base")}>สอบถามราคา</span>;
  const showBase = info.base != null && info.price != null && info.price < info.base;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={cx("font-bold", big, info.kind === "promo" || info.kind === "tier" ? "text-red-600" : "text-navy-900")}>{formatBaht(info.price)}</span>
      {unit && <span className="text-xs text-slate-500">/{unit}</span>}
      {showBase && <span className="text-sm text-slate-400 line-through">{formatBaht(info.base)}</span>}
      {info.kind === "promo" && <Badge tone="red">{info.special ? "ราคาพิเศษ" : "โปรโมชั่น"}</Badge>}
      {info.kind === "company" && <Badge tone="navy">{info.rank ? `ราคา ${info.rank.name}+` : "ราคาบริษัทคุณ"}</Badge>}
      {info.kind === "rank" && info.rank && <Badge tone="navy">ราคา {info.rank.name}</Badge>}
      {info.kind === "tier" && info.tier && <Badge tone="amber">ราคาซื้อ {formatQty(info.tier.min_qty)}+</Badge>}
    </span>
  );
}

/** ราคาตามจำนวน table for one SKU: 1–49 ราคาปกติ, 50–99 ฿x, 100–199 ฿y, 200 ขึ้นไป ฿z. Steps not cheaper than the viewer's price are left out. */
export function QtyTierTable({ tiers, normal, unit }: { tiers?: QtyTier[]; normal: PriceInfo; unit?: string }) {
  const gate = usePriceGate();
  if (gate !== "ok") return null;
  if (normal.kind === "ask" || !tiers?.length) return null;
  const list = tiers.filter((t) => normal.price == null || t.price < normal.price);
  if (!list.length) return null;
  const u = unit || "ชิ้น";
  return (
    <div className="mt-3 overflow-hidden rounded-lg ring-1 ring-amber-200">
      <p className="bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">ราคาตามจำนวน · ซื้อมาก ราคาต่อหน่วยถูกลง</p>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100 bg-white">
          {list[0].min_qty > 1 && (
            <tr>
              <td className="px-3 py-1.5 text-slate-600">1–{formatQty(list[0].min_qty - 1)} {u}</td>
              <td className="px-3 py-1.5 text-right text-slate-700">{formatBaht(normal.price)}</td>
              <td className="w-16 px-3 py-1.5" />
            </tr>
          )}
          {list.map((t, i) => {
            const off = normal.price ? Math.round((1 - t.price / normal.price) * 100) : 0;
            return (
              <tr key={t.min_qty}>
                <td className="px-3 py-1.5 text-slate-600">{tierRange(list, i, u)}</td>
                <td className="px-3 py-1.5 text-right font-semibold text-red-600">{formatBaht(t.price)}<span className="text-xs font-normal text-slate-500">/{u}</span></td>
                <td className="w-16 px-3 py-1.5 text-right text-xs font-semibold text-red-600">{off > 0 ? `-${off}%` : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Package price: ราคาลด, struck ราคาเต็ม and "ลด x%" when the set is cheaper than buying its items one by one. */
export function PackagePrice({ price, full, size = "md" }: { price: number | null; full: number; size?: "md" | "lg" }) {
  const gate = usePriceGate();
  if (gate !== "ok") return <PriceLocked gate={gate} size={size} />;
  const off = price != null && full > price ? Math.round((1 - price / full) * 100) : 0;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className={cx("font-bold", off ? "text-red-600" : "text-navy-900", size === "lg" ? "text-3xl" : "text-lg")}>{formatBaht(price)}</span>
      {off > 0 && (
        <>
          <span className={cx("text-slate-400 line-through", size === "lg" ? "text-base" : "text-sm")}>{formatBaht(full)}</span>
          <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-xs font-bold text-white">ลด {off}%</span>
          {size === "lg" && <span className="text-sm font-semibold text-red-600">ประหยัด {formatBaht(full - (price as number))}</span>}
        </>
      )}
    </span>
  );
}

/** Stock state. Customers get a status only (the number comes back for staff only): "เหลือน้อย" reads "มีสินค้า" for them. */
export function StockBadge({ info }: { info?: StockInfo }) {
  const { isStaff } = useAuth();
  if (!info) return <Badge>กำลังโหลดสต๊อก</Badge>;
  // customers never see the number, even if the stock setting would send it
  const qty = isStaff ? info.available : null;
  const s = STOCK_LABEL[info.status === "low" && qty == null ? "in_stock" : info.status];
  return (
    <Badge tone={s.tone}>
      {s.label}
      {qty != null && qty > 0 && info.status !== "unknown" && ` · ${formatQty(qty)}`}
    </Badge>
  );
}

/** Cart line vs stock: มีสินค้า / มีสินค้าบางส่วน / ไม่มีสินค้า, with a small icon. */
export function FitBadge({ fit }: { fit?: StockFit }) {
  if (!fit) return <Badge>กำลังตรวจสต๊อก</Badge>;
  const s = FIT_LABEL[fit];
  const dot = { full: "bg-emerald-500", partial: "bg-amber-500", none: "bg-red-500", unknown: "bg-slate-400" }[fit];
  return (
    <Badge tone={s.tone}>
      <span className={cx("mr-1 inline-block h-2 w-2 rounded-full align-middle", dot)} aria-hidden />
      {s.label}
    </Badge>
  );
}

/** "สถานะสินค้าอ้างอิงตามสต๊อกวันที่ …" note under cart / product stock badges. */
export function StockAsOfNote({ at, className }: { at: string | null; className?: string }) {
  return (
    <p className={cx("text-xs text-slate-500", className)}>
      สถานะสินค้าอ้างอิงตามสต๊อก{at ? ` ณ วันที่ ${formatDate(at)}` : "ล่าสุด"} กรุณาจองหรือติดต่อพนักงานขายเพื่อยืนยัน
    </p>
  );
}

/** Rank badge (Silver / Gold / Platinum / Diamond, "Gold+" when the company has its own prices). */
export function RankBadge({ rank, size = "sm", className }: { rank: RankInfo | null | undefined; size?: "xs" | "sm" | "md"; className?: string }) {
  if (!rank) return null;
  const sz = size === "md" ? "h-7 px-2.5 text-sm" : size === "xs" ? "h-5 px-1.5 text-[10px]" : "h-6 px-2 text-xs";
  return (
    <span
      title={`Rank ราคา ${rankLabel(rank)}`}
      className={cx("inline-flex shrink-0 items-center gap-1 rounded-full font-bold text-white shadow-sm ring-1 ring-black/10", sz, className)}
      style={{ background: `linear-gradient(135deg, ${rank.color}, ${rank.color}cc)` }}
    >
      {rank.logo_url ? (
        <img src={rank.logo_url} alt="" className={size === "md" ? "h-5 w-5 object-contain" : "h-4 w-4 object-contain"} />
      ) : (
        <svg viewBox="0 0 24 24" className={size === "md" ? "h-4 w-4" : "h-3 w-3"} fill="currentColor" aria-hidden>
          <path d="M12 2l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 16.8 6.1 20l1.3-6.6L2.5 8.9l6.6-.8z" />
        </svg>
      )}
      {rankLabel(rank)}
    </span>
  );
}

/** "ติดต่อเซลล์เพื่อดูราคาพิเศษ": a customer with an approved company whose rank prices sales has not opened yet. */
export function ContactSalesNote({ className }: { className?: string }) {
  const gate = usePriceGate();
  const { isStaff } = useAuth();
  const access = useMyPriceAccess();
  if (gate !== "ok" || isStaff || access !== "closed") return null;
  return (
    <p className={cx("rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200", className)}>
      ราคาที่แสดงเป็นราคาปกติ{" "}
      <Link to="/app/profile" className="font-semibold underline underline-offset-2">ติดต่อเซลล์ที่ดูแลเพื่อดูราคาพิเศษ</Link>
      {" "}ตาม Rank ของบริษัทคุณ
    </p>
  );
}

/** The rank as a picture (its logo, large) with the name under it; falls back to the badge when there is no logo. */
export function RankCard({ rank, className }: { rank: RankInfo | null | undefined; className?: string }) {
  if (!rank) return null;
  return (
    <div className={cx("flex items-center gap-3 rounded-xl p-3 ring-1 ring-black/5", className)} style={{ background: `linear-gradient(135deg, ${rank.color}22, ${rank.color}08)` }}>
      {rank.logo_url ? (
        <img src={rank.logo_url} alt={`Rank ${rankLabel(rank)}`} className="h-16 w-16 shrink-0 object-contain drop-shadow" />
      ) : (
        <RankBadge rank={rank} size="md" />
      )}
      <div className="min-w-0">
        <p className="text-xs text-slate-500">Rank ราคาของคุณ</p>
        <p className="text-lg font-bold" style={{ color: rank.color }}>{rankLabel(rank)}</p>
        {rank.plus && <p className="text-xs text-slate-500">มีราคาเฉพาะบริษัทเพิ่มเติม</p>}
      </div>
    </div>
  );
}

/** Discount in % when a promo/company price is below the base price. */
export const discountPct = (info?: PriceInfo | null) =>
  info && info.price != null && info.base != null && info.price < info.base ? Math.round((1 - info.price / info.base) * 100) : 0;

/** Stand-in while a product has no photo: the brand's logo (or name) instead of an empty box. */
export function NoImage({ brand, big }: { brand?: { name: string; logo_url?: string | null } | null; big?: boolean }) {
  if (brand?.logo_url)
    return <img src={brand.logo_url} alt="" loading="lazy" className={cx("object-contain opacity-60 grayscale-[30%]", big ? "max-h-32 max-w-[60%]" : "max-h-16 max-w-[60%]")} />;
  if (brand?.name)
    return <span className={cx("px-3 text-center font-bold tracking-wide text-slate-300", big ? "text-4xl" : "text-xl")}>{brand.name}</span>;
  return <BoxIcon className={big ? "h-16 w-16 text-slate-300" : "h-10 w-10 text-slate-300"} />;
}

export function ProductCard({ p, price, stockSummary }: { p: Product; price?: PriceInfo | null; stockSummary?: StockInfo }) {
  const img = productImage(p);
  const alt = (p.images ?? []).find((u) => u && u !== img);
  const vs = p.product_variants ?? [];
  const n = vs.length;
  const off = discountPct(price);
  const href = `/products/${p.slug}`;
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="absolute top-2 left-2 z-10 flex flex-wrap items-start gap-1 pr-2">
        {off > 0 && <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-[11px] font-bold text-white">ลด {off}%</span>}
        {p.is_featured && <span className="rounded-md bg-emerald-500 px-1.5 py-0.5 text-[11px] font-bold text-white">แนะนำ</span>}
      </div>
      <Link to={href} className="grid aspect-square place-items-center overflow-hidden bg-gradient-to-b from-slate-50 to-slate-100 sm:aspect-[4/3]">
        {img ? (
          <span className="relative h-full w-full">
            <img src={img} alt="" loading="lazy" className={cx("absolute inset-0 h-full w-full object-contain p-3 transition duration-300 group-hover:scale-105", alt && "lg:group-hover:opacity-0")} />
            {alt && <img src={alt} alt="" loading="lazy" className="absolute inset-0 hidden h-full w-full object-contain p-3 opacity-0 transition duration-300 group-hover:scale-105 lg:block lg:group-hover:opacity-100" />}
          </span>
        ) : <NoImage brand={p.brands} />}
      </Link>
      <div className="flex flex-1 flex-col gap-0.5 p-3 sm:gap-1 sm:p-4">
        <p className="truncate text-[11px] font-semibold tracking-wide text-sun-600 sm:text-xs">{p.brands?.name ?? ""}{p.product_categories ? ` · ${p.product_categories.name}` : ""}</p>
        <Link to={href} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:underline sm:text-base">{p.name}</Link>
        {p.summary && <p className="line-clamp-1 text-xs text-slate-500 sm:line-clamp-2 sm:text-sm">{p.summary}</p>}
        <div className="mt-auto pt-2">
          <div className="flex flex-wrap items-center justify-between gap-1">
            {price ? (
              <span className="text-sm">
                {n > 1 && price.kind !== "ask" && <span className="mr-1 text-xs text-slate-500">เริ่ม</span>}
                <PriceTag info={price} size="sm" />
              </span>
            ) : !n ? <span className="text-xs font-medium text-slate-500">งดจำหน่ายชั่วคราว</span> : <span />}
            {n > 1 && <span className="text-[11px] text-slate-500">{n} รุ่น</span>}
          </div>
          {stockSummary && n <= 1 && <div className="mt-1"><StockBadge info={stockSummary} /></div>}
          {n === 1 ? (
            <QuickAdd line={{ kind: "variant", id: vs[0].id, label: p.name, sku: vs[0].sku, detail: vs[0].name !== vs[0].sku ? vs[0].name : vs[0].detail ?? undefined, image: img, href }} />
          ) : (
            <Link to={href} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-navy-50 py-2 text-xs font-semibold text-navy-800 ring-1 ring-navy-100 hover:bg-navy-100 sm:text-sm">
              {n ? "เลือกรุ่น" : "ดูรายละเอียด"}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/** One-tap "ใส่ตะกร้า" for cards (qty 1). */
export function QuickAdd({ line }: { line: Omit<CartLine, "qty"> }) {
  const { add } = useCart();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        add({ ...line, qty: 1 });
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className={cx("mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition sm:text-sm", done ? "bg-emerald-600 text-white" : "bg-navy-700 text-white hover:bg-navy-600")}
    >
      {done ? "เพิ่มแล้ว ✓" : <><CartIcon className="h-4 w-4" /> ใส่ตะกร้า</>}
    </button>
  );
}

export function QtyInput({ value, onChange, max }: { value: number; onChange: (n: number) => void; max?: number }) {
  return (
    <div className="inline-flex items-center rounded-lg ring-1 ring-slate-300">
      <button type="button" className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-50" onClick={() => onChange(Math.max(1, value - 1))} aria-label="ลดจำนวน">−</button>
      <input
        type="number"
        min={1}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
        className="w-14 border-0 bg-transparent p-1 text-center text-sm focus:ring-0"
        aria-label="จำนวน"
      />
      <button type="button" className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-50" onClick={() => onChange(value + 1)} aria-label="เพิ่มจำนวน">+</button>
    </div>
  );
}

/** Qty + "เพิ่มในรายการ" button. Lines are later sent as a quote request or a reservation. */
export function AddToList({ line, compact, big }: { line: Omit<CartLine, "qty">; compact?: boolean; big?: boolean }) {
  const { add } = useCart();
  const { session } = useAuth();
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState(false);
  if (big)
    return (
      <div className="flex items-center gap-3">
        <QtyInput value={qty} onChange={setQty} />
        <button
          type="button"
          onClick={() => {
            add({ ...line, qty });
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          }}
          className={cx("flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition", done ? "bg-emerald-600" : "bg-navy-700 hover:bg-navy-600")}
        >
          {done ? "เพิ่มแล้ว ✓" : <><CartIcon className="h-5 w-5" /> ใส่ตะกร้า</>}
        </button>
        {done && <Link to={session ? "/app/cart" : "/login"} state={session ? undefined : { from: "/app/cart" }} className="text-sm font-semibold text-navy-700">ดูตะกร้า</Link>}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <QtyInput value={qty} onChange={setQty} />
      <button
        type="button"
        onClick={() => {
          add({ ...line, qty });
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        }}
        className={cx(
          "rounded-lg px-3 py-2 text-sm font-semibold transition",
          done ? "bg-emerald-600 text-white" : "bg-sun-500 text-navy-950 hover:bg-sun-400",
        )}
      >
        {done ? "เพิ่มแล้ว ✓" : compact ? "เพิ่ม" : "เพิ่มในรายการ"}
      </button>
      {done && (
        <Link to={session ? "/app/cart" : "/login"} state={session ? undefined : { from: "/app/cart" }} className="text-sm font-semibold text-navy-700 hover:underline">
          ดูรายการ
        </Link>
      )}
    </div>
  );
}
