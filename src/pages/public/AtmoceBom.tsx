// /atmoce-bom: คำนวณ BOM และ BOQ โซลาร์ ATMOCE
// Pick the system by use (งานบ้าน / โรงงาน C&I) → the formulas list the parts → summary (BOQ) → send as a quote request.
// Names and prices come from the website database by SKU (same price rules as the shop). No VAT, no downloads.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ContactSalesNote, PriceLocked } from "../../components/catalog";
import { ChevronLeftIcon, ClipboardIcon, BuildingIcon, FileIcon, HomeIcon, PlusIcon, SunIcon, TrashIcon } from "../../components/icons";
import { Alert, Button, cx, Spinner, Textarea } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useCart } from "../../lib/cart";
import {
  ATMOCE_DESC, ATMOCE_SKUS, BOM_GROUP, CNI_DEFAULT, HOME_DEFAULT, INVERTER_W, batteryKwh, calcCni, calcHome,
  panelWatt, type BomGroup, type BomResult, type CniInput, type HomeInput,
} from "../../lib/atmoce";
import { formatBaht, formatQty, usePricing } from "../../lib/catalog";
import { supabase } from "../../lib/supabase";

type Tab = "home" | "cni";
type View = Tab | "boq" | "formula";
interface Line { sku: string; q: number }
interface State {
  v: 1;
  home: { i: HomeInput; c: Line[] | null };
  cni: { i: CniInput; c: Line[] | null };
  last: Tab;
  project: string;
  note: string;
}
interface DbVariant {
  id: string;
  sku: string;
  name: string;
  unit: string | null;
  base_price: number | null;
  show_price?: boolean;
  special_price?: number | null;
  special_ends_at?: string | null;
  products: { name: string; slug: string; cover_url: string | null; images: string[] | null } | null;
}
interface PanelVariant extends DbVariant { watt: number | null; brand: string }
interface Row { g: BomGroup; sku: string; q: number; note: string; v?: DbVariant; price: number | null; total: number }

const KEY = "onessc.atmoce-bom.v1";
const BOM_NOTE_HEAD = "คำนวณจากหน้า BOM/BOQ ATMOCE";
const norm = (s: string) => s.toUpperCase().replace(/\s+/g, "");
const init = (): State => ({ v: 1, home: { i: { ...HOME_DEFAULT }, c: null }, cni: { i: { ...CNI_DEFAULT }, c: null }, last: "home", project: "", note: "" });
function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as State | null;
    if (s?.v === 1) return { ...init(), ...s, home: { ...init().home, ...s.home, i: { ...HOME_DEFAULT, ...s.home?.i } }, cni: { ...init().cni, ...s.cni, i: { ...CNI_DEFAULT, ...s.cni?.i } } };
  } catch { /* ignore */ }
  return init();
}
const f2 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const VIEWS: View[] = ["home", "cni", "boq", "formula"];

/** Every ATMOCE SKU in the website: the formula SKUs + every SKU of the ATMOCE brand. */
function useAtmoceVariants() {
  const [list, setList] = useState<DbVariant[] | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const sel = "id, sku, name, unit, base_price, show_price, special_price, special_ends_at, is_active, products(name, slug, cover_url, images)";
      const codes = ATMOCE_SKUS.map(([s]) => s);
      const { data: brands } = await supabase.from("brands").select("id").ilike("name", "%atmoce%");
      const brandIds = (brands ?? []).map((b: { id: string }) => b.id);
      const { data: prods } = brandIds.length ? await supabase.from("products").select("id").in("brand_id", brandIds) : { data: [] };
      const prodIds = (prods ?? []).map((p: { id: string }) => p.id);
      const [a, b] = await Promise.all([
        supabase.from("product_variants").select(sel).in("sku", codes),
        prodIds.length ? supabase.from("product_variants").select(sel).in("product_id", prodIds) : Promise.resolve({ data: [] }),
      ]);
      const map = new Map<string, DbVariant>();
      for (const v of [...((a.data ?? []) as unknown as (DbVariant & { is_active: boolean })[]), ...((b.data ?? []) as unknown as (DbVariant & { is_active: boolean })[])])
        if (v.is_active !== false && !map.has(v.id)) map.set(v.id, v);
      if (alive) setList([...map.values()].sort((x, y) => x.sku.localeCompare(y.sku)));
    })().catch(() => alive && setList([]));
    return () => { alive = false; };
  }, []);
  return list;
}

/** Solar panels sold on the website (category แผง / panel / module), with wattage read from specs or the code. */
function usePanelVariants() {
  const [list, setList] = useState<PanelVariant[] | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: cats } = await supabase.from("product_categories").select("id, name, slug, parent_id");
      const all = (cats ?? []) as { id: string; name: string; slug: string; parent_id: string | null }[];
      const top = all.filter((c) => /แผง|panel|module/i.test(c.name + " " + c.slug)).map((c) => c.id);
      const ids = new Set(top);
      for (let k = 0; k < 3; k++) for (const c of all) if (c.parent_id && ids.has(c.parent_id)) ids.add(c.id);
      if (!ids.size) return alive && setList([]);
      const { data: prods } = await supabase.from("products").select("id, name, specs, brands(name)").in("category_id", [...ids]);
      const pm = new Map(((prods ?? []) as unknown as { id: string; name: string; specs: { label: string; value: string }[] | null; brands: { name: string } | null }[]).map((p) => [p.id, p]));
      if (!pm.size) return alive && setList([]);
      const { data: vs } = await supabase
        .from("product_variants")
        .select("id, sku, name, specs, unit, base_price, show_price, special_price, special_ends_at, is_active, product_id, products(name, slug, cover_url, images)")
        .in("product_id", [...pm.keys()]);
      const out = ((vs ?? []) as unknown as (DbVariant & { is_active: boolean; product_id: string; specs: { label: string; value: string }[] | null })[])
        .filter((v) => v.is_active !== false)
        .map((v) => {
          const p = pm.get(v.product_id);
          const watt = panelWatt({ sku: v.sku, name: v.name, specs: v.specs, product: p?.name }) ?? panelWatt({ sku: "", specs: p?.specs ?? [] });
          return { ...v, watt, brand: p?.brands?.name ?? "" };
        })
        .sort((a, b) => a.brand.localeCompare(b.brand) || (a.watt ?? 0) - (b.watt ?? 0) || a.sku.localeCompare(b.sku));
      if (alive) setList(out);
    })().catch(() => alive && setList([]));
    return () => { alive = false; };
  }, []);
  return list;
}

export default function AtmoceBom() {
  const { profile, session } = useAuth();
  const nav = useNavigate();
  const cart = useCart();
  const loc = useLocation();
  const [S, setS] = useState<State>(load);
  const hash = loc.hash.slice(1) as View;
  const view: View = VIEWS.includes(hash) ? hash : S.last;
  const tab: Tab = view === "home" || view === "cni" ? view : S.last;
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } }, [S]);
  useEffect(() => { if ((view === "home" || view === "cni") && S.last !== view) setS((s) => ({ ...s, last: view })); }, [view, S.last]);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);
  useEffect(() => { document.title = "คำนวณ BOM และ BOQ โซลาร์ ATMOCE"; }, []);

  const variants = useAtmoceVariants();
  const panels = usePanelVariants();
  const allVariants = useMemo(() => [...(variants ?? []), ...(panels ?? [])], [variants, panels]);
  const bySku = useMemo(() => new Map(allVariants.map((v) => [norm(v.sku), v as DbVariant])), [allVariants]);
  const { price, gate } = usePricing(allVariants);

  // ---- result of the active tab (formula, or the list the user edited) ----
  const T = S[tab];
  const calc: BomResult = tab === "home" ? calcHome(S.home.i) : calcCni(S.cni.i);
  const pickedPanel = (s: State, t: Tab) => {
    const i = s[t].i;
    return i.pm === "product" && i.pv ? (panels ?? []).find((p) => p.id === i.pv) : undefined;
  };
  // the formula list, with the picked panel (qty = จำนวนแผง) on top
  const formulaRows = (s: State, t: Tab) => {
    const r = t === "home" ? calcHome(s.home.i) : calcCni(s.cni.i);
    const pv = pickedPanel(s, t);
    return pv && !r.only && s[t].i.n > 0 ? [{ g: "p" as BomGroup, sku: pv.sku, q: s[t].i.n, note: `ตามจำนวนแผง${pv.watt ? ` · ${pv.watt} W` : ""}` }, ...r.rows] : r.rows;
  };
  const base = formulaRows(S, tab);
  const custom = !!T.c;
  const rows: Row[] = (T.c ? T.c.map((x) => ({ g: (base.find((r) => r.sku === x.sku)?.g ?? "x") as BomGroup, sku: x.sku, q: x.q, note: base.some((r) => r.sku === x.sku) ? "" : "เพิ่มเอง" })) : base)
    .map((r) => {
      const v = bySku.get(norm(r.sku));
      const p = v ? price(v, r.q).price : null;
      return { ...r, v, price: p, total: (p ?? 0) * r.q };
    });
  const total = rows.reduce((a, r) => a + r.total, 0);
  // why a line has no price: not in the products, priced "สอบถามราคา", or no price set
  const unpriced = variants ? rows.filter((r) => r.price == null).map((r) => ({ sku: r.sku, why: !r.v ? "ไม่มีรหัสในระบบ" : r.v.show_price === false ? "ตั้งเป็นสอบถามราคา" : "ยังไม่ได้ตั้งราคา" })) : [];
  const missing = variants ? rows.filter((r) => !r.v) : [];
  const ppw = calc.dc ? total / calc.dc / 1000 : 0;
  const warn = custom ? [] : calc.warn;

  const setInput = (patch: Partial<HomeInput & CniInput>) =>
    setS((s) => ({ ...s, [tab]: { ...s[tab], i: { ...s[tab].i, ...patch } } }));
  const editList = (fn: (c: Line[]) => Line[]) =>
    setS((s) => {
      const cur = s[tab].c ?? formulaRows(s, tab).map((r) => ({ sku: r.sku, q: r.q }));
      return { ...s, [tab]: { ...s[tab], c: fn(cur.map((x) => ({ ...x }))) } };
    });
  const backToFormula = () => setS((s) => ({ ...s, [tab]: { ...s[tab], c: null } }));

  // ---- send to quote ----
  const [err, setErr] = useState("");
  const customerName = profile?.billing?.name || profile?.company_name || profile?.full_name || profile?.email || "";
  const sysText = () => {
    const i = S[tab].i as HomeInput & CniInput;
    const p: string[] = [tab === "home" ? "งานบ้าน" : "งานโรงงาน/อาคาร (C&I)"];
    if (tab === "home") p.push(i.inv === "mi500" ? "MI-500" : "MI-1250");
    const pv = pickedPanel(S, tab);
    if (!calc.only) p.push(`แผง${pv ? ` ${pv.sku}` : ""} ${f2(i.wp)} Wp x ${f2(i.n)} แผง (${f2(calc.dc)} kWp)`);
    p.push(tab === "home" ? `${i.ph} เฟส` : "3 เฟส");
    const kwh = batteryKwh(rows);
    p.push(kwh ? `แบตเตอรี่ ${f2(kwh)} kWh` : "ไม่มีแบตเตอรี่");
    if (+i.ev) p.push(`EV Charger ${i.ev} เครื่อง`);
    return p.join(" · ");
  };
  // ส่งเข้าตะกร้า: the customer checks the list, picks กำหนดการใช้งาน and presses ขอใบเสนอราคา there
  function send() {
    setErr("");
    const picked = rows.filter((r) => r.v && r.q > 0);
    if (!picked.length) return setErr("ยังไม่มีรายการที่ตรงกับรหัสสินค้าในระบบ");
    for (const r of picked) {
      const v = r.v!;
      const name = v.products?.name || v.name || v.sku;
      cart.add({
        kind: "variant",
        id: v.id,
        qty: Math.max(1, Math.ceil(r.q)),
        label: name,
        sku: v.sku,
        detail: v.name && v.name !== v.sku && v.name !== name ? v.name : undefined,
        image: rowImg(r) || undefined,
        href: v.products?.slug ? `/products/${v.products.slug}` : undefined,
      });
    }
    const block = [
      BOM_NOTE_HEAD,
      sysText(),
      custom ? "ลูกค้าปรับรายการเอง (ต่างจากสูตรมาตรฐาน)" : "",
      S.project.trim() ? `โครงการ: ${S.project.trim()}` : "",
      missing.length ? `รายการที่ยังไม่มีรหัสในระบบ: ${missing.map((r) => `${r.sku} x ${f2(r.q)}`).join(", ")}` : "",
      S.note.trim().replace(/\n{2,}/g, "\n"),
    ].filter(Boolean).join("\n");
    // keep the customer's own cart note, replace an earlier BOM summary
    const kept = cart.note.split("\n\n").filter((b) => b.trim() && !b.startsWith(BOM_NOTE_HEAD));
    cart.setNote([...kept, block].join("\n\n"));
    nav("/app/cart", { state: { fromBom: picked.length } });
  }

  const menu: { v: View; label: string; icon: ReactNode }[] = [
    { v: "home", label: "งานบ้าน", icon: <HomeIcon className="h-5 w-5" /> },
    { v: "cni", label: "โรงงาน C&I", icon: <BuildingIcon className="h-5 w-5" /> },
    { v: "boq", label: "สรุปรายการ", icon: <ClipboardIcon className="h-5 w-5" /> },
    { v: "formula", label: "สูตรที่ใช้", icon: <FileIcon className="h-5 w-5" /> },
  ];
  const backBtn = (cls: string) => (
    <Link to="/" className={cls}><ChevronLeftIcon className="h-4 w-4" /> กลับหน้าหลัก</Link>
  );

  return (
    <>
    {gate !== "ok" && <AccessGate gate={gate} pending={!!profile?.company_id && profile?.company_status !== "approved"} />}
    <div className={cx("min-h-screen bg-slate-50 lg:pl-60", gate !== "ok" && "pointer-events-none select-none blur-sm")} aria-hidden={gate !== "ok" || undefined}>
      {/* navy rail (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-navy-900 px-3 py-5 text-navy-100 lg:flex">
        <div className="flex items-center gap-3 px-2 pb-6">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-navy-950 text-sun-500 ring-1 ring-white/10"><SunIcon className="h-6 w-6" /></span>
          <span className="text-xl font-bold text-white">SSC <span className="text-sm font-normal text-navy-200">One App</span></span>
        </div>
        <nav className="grid gap-1.5" aria-label="เมนูคำนวณ">
          {menu.map((m) => (
            <a key={m.v} href={`#${m.v}`} aria-current={view === m.v ? "page" : undefined}
              className={cx("flex min-h-11 items-center gap-3 rounded-lg px-4 py-2 text-[15px]", view === m.v ? "bg-white/15 font-semibold text-white" : "hover:bg-white/5")}>
              {m.icon}{m.label}
            </a>
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-white/10 px-2 pt-4">
          <p className="text-xs text-navy-200">คำนวณ BOM และ BOQ ATMOCE<br />ราคาจากระบบ ไม่รวม VAT</p>
          {backBtn("flex w-full items-center justify-center gap-2 rounded-lg bg-sun-500 px-3 py-2.5 text-sm font-semibold text-navy-950 hover:bg-sun-400")}
        </div>
      </aside>
      {/* top bar + bottom tabs (phone / tablet) */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-navy-900 px-4 lg:hidden">
        <span className="flex items-center gap-2 font-bold text-white"><span className="grid h-9 w-9 place-items-center rounded-lg bg-navy-950 text-sun-500"><SunIcon className="h-5 w-5" /></span>BOM ATMOCE</span>
        {backBtn("inline-flex items-center gap-1 rounded-lg bg-sun-500 px-3 py-1.5 text-sm font-semibold text-navy-950")}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-0.5 bg-navy-900 px-1.5 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden" aria-label="เมนูคำนวณ">
        {menu.map((m) => (
          <a key={m.v} href={`#${m.v}`} aria-current={view === m.v ? "page" : undefined}
            className={cx("flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-xs", view === m.v ? "bg-white/15 font-semibold text-white" : "text-navy-100")}>
            {m.icon}{m.label}
          </a>
        ))}
      </nav>

      <main className="mx-auto max-w-[1240px] px-4 pt-6 pb-28 sm:px-7 lg:pb-14">
        {(view === "home" || view === "cni") && (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <header className="xl:col-span-2">
              <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">{tab === "home" ? "คำนวณอุปกรณ์งานบ้าน" : "คำนวณอุปกรณ์โรงงานและอาคาร (C&I)"}</h1>
              <p className="mt-1 text-slate-500">เลือกตามการใช้งาน ระบบจะคิดรายการอุปกรณ์ที่ต้องใช้ให้ทันที ราคาตามรหัสสินค้าในเว็บ ไม่รวม VAT</p>
            </header>
            <div className="grid gap-5">
              {tab === "home" ? <HomeForm i={S.home.i} set={setInput} panels={panels} /> : <CniForm i={S.cni.i} set={setInput} panels={panels} />}
              <Card>
                <h2 className="text-lg font-semibold text-navy-900">รายการอุปกรณ์</h2>
                <ItemList rows={rows} loading={!variants} gate={gate} onQty={(k, q) => editList((c) => { c[k].q = q; return c; })} onRemove={(k) => editList((c) => c.filter((_, j) => j !== k))} />
                <AddSku variants={variants ?? []} onAdd={(sku, q) => editList((c) => { const e = c.find((x) => norm(x.sku) === norm(sku)); if (e) e.q += q; else c.push({ sku, q }); return c; })} />
              </Card>
            </div>
            <div className="grid gap-5 xl:sticky xl:top-6">
              <Summary total={total} gate={gate} calc={calc} ppw={ppw} unpriced={unpriced} count={rows.length}>
                <a href="#boq" className="flex w-full items-center justify-center rounded-lg bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-700">ดูสรุปรายการ (BOQ) และส่งใบเสนอราคา</a>
              </Summary>
              {custom && (
                <Note>
                  <p>คุณปรับรายการเอง รายการจึงไม่เปลี่ยนตามขนาดระบบ</p>
                  <button type="button" onClick={backToFormula} className="mt-2 rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-current">คำนวณตามสูตรใหม่</button>
                </Note>
              )}
              {warn.length > 0 && <Note>{warn.map((w) => <p key={w}>{w}</p>)}</Note>}
              {missing.length > 0 && <Note>รหัส {missing.map((r) => r.sku).join(", ")} ยังไม่มีในระบบสินค้า จะส่งไปเป็นหมายเหตุในใบเสนอราคาให้เจ้าหน้าที่ใส่ราคาให้</Note>}
            </div>
          </div>
        )}

        {view === "boq" && (
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <header className="xl:col-span-2">
              <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">สรุปรายการที่ต้องใช้ (BOQ)</h1>
              <p className="mt-1 text-slate-500">{sysText()} · <a href={`#${tab}`} className="font-semibold text-navy-700 underline">แก้ไขการเลือก</a></p>
            </header>
            <Card className="!p-0 overflow-hidden">
              <BoqTable rows={rows} gate={gate} total={total} />
            </Card>
            <div className="grid gap-5 xl:sticky xl:top-6">
              <Summary total={total} gate={gate} calc={calc} ppw={ppw} unpriced={unpriced} count={rows.length} />
              <Card>
                <h2 className="text-lg font-semibold text-navy-900">ใส่ตะกร้าเพื่อขอใบเสนอราคา</h2>
                {session ? (
                  <div className="mt-3 space-y-3">
                    <div className="rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
                      <p className="text-slate-500">ชื่อลูกค้า (ตามที่ล็อกอิน)</p>
                      <p className="font-semibold text-navy-900">{customerName}</p>
                      {profile?.full_name && profile.full_name !== customerName && <p className="text-slate-600">ผู้ติดต่อ {profile.full_name}{profile.phone ? ` · ${profile.phone}` : ""}</p>}
                    </div>
                    <label className="block text-sm font-medium text-slate-700">ชื่อโครงการ / สถานที่
                      <input value={S.project} onChange={(e) => setS((s) => ({ ...s, project: e.target.value }))} className="mt-1 block w-full rounded-lg border-0 px-3 py-2.5 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">หมายเหตุ
                      <Textarea rows={3} value={S.note} onChange={(e) => setS((s) => ({ ...s, note: e.target.value }))} placeholder="เช่น วันที่ต้องการรับของ" className="mt-1" />
                    </label>
                    {err && <Alert>{err}</Alert>}
                    <Button variant="sun" className="w-full" onClick={send} disabled={!variants || !rows.some((r) => r.v)}>ใส่ตะกร้า แล้วไปขอใบเสนอราคา</Button>
                    <p className="text-xs text-slate-500">รายการจะเพิ่มเข้าตะกร้า (ของเดิมในตะกร้ายังอยู่) ตรวจรายการ เลือกกำหนดการใช้งาน แล้วกด “ขอใบเสนอราคา” ในหน้าตะกร้า สรุประบบและรหัสที่ยังไม่มีในระบบจะอยู่ในหมายเหตุ</p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    <p className="text-sm text-slate-600">เข้าสู่ระบบก่อน ใบเสนอราคาจะออกในชื่อบัญชีที่ล็อกอิน รายการที่คำนวณไว้ยังอยู่ครบ</p>
                    <Link to="/login" state={{ from: "/atmoce-bom#boq" }} className="flex w-full items-center justify-center rounded-lg bg-sun-500 px-4 py-2.5 text-sm font-semibold text-navy-950 hover:bg-sun-400">เข้าสู่ระบบเพื่อส่งใบเสนอราคา</Link>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {view === "formula" && <Formula />}
      </main>
    </div>
    </>
  );
}

/**
 * Owner rule (Dec 23): the calculator is only for members whose account is linked to an approved company
 * (same condition as seeing prices; Staff/Admin always pass). Everyone else gets this popup.
 */
function AccessGate({ gate, pending }: { gate: ReturnType<typeof usePricing>["gate"]; pending: boolean }) {
  const btn = "flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-navy-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="atmoce-gate-title">
      {gate === "loading" ? (
        <Spinner className="h-8 w-8 text-white" />
      ) : (
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-navy-900 text-sun-500"><SunIcon className="h-6 w-6" /></span>
          <h2 id="atmoce-gate-title" className="mt-4 text-xl font-bold text-navy-900">
            {gate === "login" ? "สมัครสมาชิกเพื่อใช้เครื่องคำนวณ BOM ATMOCE" : pending ? "รอการอนุมัติบริษัท" : "ผูกบริษัทเพื่อใช้เครื่องคำนวณ BOM ATMOCE"}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {gate === "login"
              ? "เครื่องคำนวณนี้ใช้ได้เฉพาะสมาชิกที่ผูกบัญชีกับบริษัทแล้ว สมัครสมาชิกหรือเข้าสู่ระบบ แล้วผูกบริษัทด้วยเลขประจำตัวผู้เสียภาษี"
              : pending
                ? "บัญชีของคุณผูกบริษัทแล้ว และกำลังรอเจ้าหน้าที่อนุมัติ เมื่ออนุมัติแล้วจะใช้หน้านี้ได้ทันที หากต้องการเร่งด่วนติดต่อฝ่ายขายได้เลย"
                : "เครื่องคำนวณนี้ใช้ได้เฉพาะสมาชิกที่ผูกบัญชีกับบริษัทแล้ว กรอกเลขประจำตัวผู้เสียภาษีของบริษัทในข้อมูลส่วนตัว หรือสอบถามฝ่ายขาย"}
          </p>
          <div className="mt-5 grid gap-2.5">
            {gate === "login" ? (
              <>
                <Link to="/register" state={{ from: "/atmoce-bom" }} className={cx(btn, "bg-sun-500 text-navy-950 hover:bg-sun-400")}>สมัครสมาชิก</Link>
                <Link to="/login" state={{ from: "/atmoce-bom" }} className={cx(btn, "bg-navy-800 text-white hover:bg-navy-700")}>เข้าสู่ระบบ</Link>
              </>
            ) : (
              !pending && <Link to="/app/profile" className={cx(btn, "bg-sun-500 text-navy-950 hover:bg-sun-400")}>ผูกบริษัท</Link>
            )}
            <Link to="/contact" className={cx(btn, "text-navy-800 ring-1 ring-slate-300 hover:bg-slate-50")}>สอบถามฝ่ายขาย</Link>
            <Link to="/" className="mt-1 inline-flex items-center justify-center gap-1 text-sm font-medium text-slate-500 hover:text-navy-800"><ChevronLeftIcon className="h-4 w-4" /> กลับหน้าหลัก</Link>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx("rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6", className)}>{children}</section>;
}
function Note({ children }: { children: ReactNode }) {
  return <div role="alert" className="space-y-1.5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">{children}</div>;
}

function Seg<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className="grid gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2" role="radiogroup" aria-label={label}>
      {label}
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {options.map(([v, t]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
            className={cx("min-h-10 flex-1 rounded-lg px-2 text-[15px]", value === v ? "bg-white font-semibold text-navy-900 shadow" : "text-slate-500 hover:text-navy-800")}>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stepper({ value, onChange, label, min = 0 }: { value: number; onChange: (n: number) => void; label: string; min?: number }) {
  return (
    <div className="grid h-11 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] overflow-hidden rounded-lg bg-white ring-1 ring-slate-300">
      <button type="button" className="text-xl text-slate-600 hover:bg-slate-50" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`ลด ${label}`}>−</button>
      <input type="number" min={min} inputMode="numeric" value={value} aria-label={label}
        onChange={(e) => onChange(Math.max(min, Math.floor(Number(e.target.value) || 0)))}
        className="w-full border-0 bg-transparent p-0 text-center tabular-nums focus:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      <button type="button" className="text-xl text-slate-600 hover:bg-slate-50" onClick={() => onChange(value + 1)} aria-label={`เพิ่ม ${label}`}>+</button>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return <div className="grid gap-1.5 text-sm font-medium text-slate-700">{label}<Stepper value={value} onChange={onChange} label={label} /></div>;
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-slate-700">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)}
        className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all checked:bg-sun-500 checked:after:left-[1.375rem]" />
      <span>{label}<small className="block text-xs font-normal text-slate-500">{hint}</small></span>
    </label>
  );
}

type SizeInput = { wp: number; n: number; o3: boolean; pm?: "custom" | "product"; pv?: string | null };
function SizeFields({ i, set, panels }: { i: SizeInput; set: (p: Partial<SizeInput>) => void; panels: PanelVariant[] | null }) {
  const kwp = +((i.wp * i.n) / 1000).toFixed(2);
  const [kw, setKw] = useState<string | null>(null);
  if (i.o3) return <p className="text-sm text-slate-500 sm:col-span-2">คิดเฉพาะแบตเตอรี่ ใช้กับแผงและอินเวอร์เตอร์ยี่ห้ออื่น</p>;
  const mode = i.pm ?? "custom";
  const picked = (panels ?? []).find((p) => p.id === i.pv);
  const brands = [...new Set((panels ?? []).map((p) => p.brand || "อื่น ๆ"))];
  return (
    <>
    <Seg label="แผงโซลาร์" value={mode} options={[["custom", "ใส่กำลังวัตต์เอง"], ["product", "เลือกแผงจากสินค้าในเว็บ"]]} onChange={(pm) => set({ pm })} />
    {mode === "product" && (
      <div className="grid gap-1.5 text-sm font-medium text-slate-700 sm:col-span-2">
        เลือกแผงโซลาร์
        {!panels ? (
          <p className="flex items-center gap-2 text-slate-500"><Spinner className="h-4 w-4" /> กำลังโหลดแผงจากสินค้าในเว็บ</p>
        ) : !panels.length ? (
          <p className="text-slate-500">ยังไม่มีแผงโซลาร์ในหมวดสินค้าของเว็บ ใส่กำลังวัตต์เองแทนได้</p>
        ) : (
          <select value={i.pv ?? ""} onChange={(e) => { const v = panels.find((p) => p.id === e.target.value); set({ pv: v?.id ?? null, ...(v?.watt ? { wp: v.watt } : {}) }); }}
            className="h-11 rounded-lg border-0 px-3 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600">
            <option value="">— เลือกรุ่นแผง —</option>
            {brands.map((b) => (
              <optgroup key={b} label={b}>
                {panels.filter((p) => (p.brand || "อื่น ๆ") === b).map((p) => (
                  <option key={p.id} value={p.id}>{[p.products?.name, p.sku].filter(Boolean).join(" · ")}{p.watt ? ` (${p.watt} W)` : ""}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        {picked && <span className="text-xs font-normal text-slate-500">แผงรุ่นนี้จะถูกเพิ่มในรายการตามจำนวนแผง{picked.watt ? "" : " · ไม่พบกำลังวัตต์ของรุ่นนี้ในระบบ กรุณาใส่กำลังแผงเอง"}</span>}
      </div>
    )}
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
      <Num label="จำนวนแผง" value={i.n} onChange={(n) => set({ n })} />
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">กำลังแผง (Wp)
        <input type="number" min={0} inputMode="decimal" value={i.wp} onChange={(e) => set({ wp: Math.max(0, Number(e.target.value) || 0) })} className="h-11 rounded-lg border-0 px-3 ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
      </label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-700">หรือใส่ขนาดระบบ (kWp)
        <input type="number" min={0} step="any" inputMode="decimal" value={kw ?? kwp}
          onChange={(e) => { setKw(e.target.value); if (i.wp) set({ n: Math.max(0, Math.round(((Number(e.target.value) || 0) * 1000) / i.wp)) }); }}
          onBlur={() => setKw(null)} className="h-11 rounded-lg border-0 px-3 ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
      </label>
    </div>
    </>
  );
}

function HomeForm({ i, set, panels }: { i: HomeInput; set: (p: Partial<HomeInput>) => void; panels: PanelVariant[] | null }) {
  return (
    <>
      <Card>
        <h2 className="text-lg font-semibold text-navy-900">ขนาดระบบ</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Seg label="รุ่นไมโครอินเวอร์เตอร์" value={i.inv} options={[["mi500", "MI-500 (1 แผง/ตัว)"], ["mi1250", "MI-1250 (2 แผง/ตัว)"]]} onChange={(inv) => set({ inv })} />
          <SizeFields i={i} set={set} panels={panels} />
          <Seg label="ระบบไฟ" value={i.ph} options={[["1", "1 เฟส"], ["3", "3 เฟส"]]} onChange={(ph) => set({ ph })} />
        </div>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold text-navy-900">แบตเตอรี่และอุปกรณ์เสริม</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Num label="แบตเตอรี่ (kWh)" value={i.kwh} onChange={(kwh) => set({ kwh })} />
          <Num label="EV Charger (เครื่อง)" value={i.ev} onChange={(ev) => set({ ev })} />
          <Seg label="ขนาดแบตเตอรี่ต่อก้อน" value={i.bt} options={[["7k", "7 kWh"], ["16k", "16 kWh"]]} onChange={(bt) => set({ bt })} />
          {!i.o3 && <Seg label="ตู้รวม (Combiner)" value={i.cb} options={[["standard", "มาตรฐาน"], ["pro", "Pro สำรองไฟในตัว"]]} onChange={(cb) => set({ cb })} />}
          {!i.o3 && i.inv === "mi1250" && <Seg label="ประกัน MI-1250" value={i.w} options={[["15", "15 ปี"], ["20", "20 ปี"], ["25", "25 ปี"]]} onChange={(w) => set({ w })} />}
          <Toggle label="สำรองไฟเมื่อไฟดับ" hint="เพิ่มตู้ Backup" value={i.bk} onChange={(bk) => set({ bk })} />
          <Toggle label="แบตกับ PV ยี่ห้ออื่น" hint="คิดเฉพาะแบตเตอรี่" value={i.o3} onChange={(o3) => set({ o3 })} />
        </div>
      </Card>
    </>
  );
}

function CniForm({ i, set, panels }: { i: CniInput; set: (p: Partial<CniInput>) => void; panels: PanelVariant[] | null }) {
  return (
    <>
      <Card>
        <h2 className="text-lg font-semibold text-navy-900">ขนาดระบบ</h2>
        <p className="mt-1 text-sm text-slate-500">ใช้ MI-1250 (2 แผงต่อ 1 ตัว) ระบบ 3 เฟส</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2"><SizeFields i={i} set={set} panels={panels} /></div>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold text-navy-900">แบตเตอรี่และอุปกรณ์เสริม</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Num label="แบตเตอรี่ (kWh)" value={i.kwh} onChange={(kwh) => set({ kwh })} />
          <Num label="EV Charger (เครื่อง)" value={i.ev} onChange={(ev) => set({ ev })} />
          {!i.o3 && <Seg label="ตู้รวม (Combiner)" value={i.cb} options={[["standard", "มาตรฐาน 4in1/8in1"], ["pro", "ProX 160A"]]} onChange={(cb) => set({ cb })} />}
          {!i.o3 && <Seg label="ประกัน MI-1250" value={i.w} options={[["15", "15 ปี"], ["20", "20 ปี"], ["25", "25 ปี"]]} onChange={(w) => set({ w })} />}
          <Toggle label="แบตกับ PV ยี่ห้ออื่น" hint="คิดเฉพาะแบตเตอรี่" value={i.o3} onChange={(o3) => set({ o3 })} />
        </div>
      </Card>
    </>
  );
}

const rowName = (r: Row) => (r.v ? [r.v.products?.name, r.v.name && norm(r.v.name) !== norm(r.v.sku) ? r.v.name : ""].filter(Boolean).join(" ") : ATMOCE_DESC.get(r.sku) ?? "รหัสนอกรายการ");
const rowImg = (r: Row) => r.v?.products?.cover_url || r.v?.products?.images?.[0] || "";

function PriceText({ value, gate, className }: { value: number | null; gate: ReturnType<typeof usePricing>["gate"]; className?: string }) {
  if (gate !== "ok") return <PriceLocked gate={gate} size="sm" />;
  return <span className={className}>{value == null ? "สอบถามราคา" : formatBaht(value)}</span>;
}

function ItemList({ rows, loading, gate, onQty, onRemove }: { rows: Row[]; loading: boolean; gate: ReturnType<typeof usePricing>["gate"]; onQty: (k: number, q: number) => void; onRemove: (k: number) => void }) {
  if (!rows.length) return <p className="py-5 text-sm text-slate-500">ยังไม่มีอุปกรณ์ กรอกขนาดระบบ หรือเพิ่มรหัสสินค้าด้านล่าง</p>;
  let g = "";
  return (
    <div className="mt-2">
      {loading && <p className="flex items-center gap-2 py-2 text-sm text-slate-500"><Spinner className="h-4 w-4" /> กำลังโหลดราคาจากระบบ</p>}
      {rows.map((r, k) => {
        const head = r.g !== g ? <p className="pt-4 pb-1 text-sm font-semibold text-slate-500">{BOM_GROUP[(g = r.g) as BomGroup]}</p> : null;
        const img = rowImg(r);
        return (
          <div key={r.sku + k}>
            {head}
            <div className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-slate-100 py-3 sm:grid-cols-[3rem_minmax(0,1fr)_8.5rem_7rem_2.5rem]">
              <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-lg bg-slate-100">{img ? <img src={img} alt="" className="h-full w-full object-contain p-1" /> : <SunIcon className="h-5 w-5 text-slate-300" />}</span>
              <div className="min-w-0">
                {r.v?.products?.slug ? <Link to={`/products/${r.v.products.slug}`} className="font-semibold text-navy-900 hover:underline">{r.sku}</Link> : <b className="font-semibold text-navy-900">{r.sku}</b>}
                <p className="text-sm leading-snug text-slate-600">{rowName(r)}</p>
                <p className="text-xs text-slate-500">
                  {!r.v && !loading ? <span className="text-amber-700">ยังไม่มีในระบบสินค้า</span> : <><PriceText value={r.price} gate={gate} /> ต่อหน่วย</>}
                  {r.note && ` · ${r.note}`}
                </p>
              </div>
              <button type="button" onClick={() => onRemove(k)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 sm:order-last" aria-label={`ลบ ${r.sku}`}><TrashIcon className="h-4 w-4" /></button>
              <div className="col-span-2 col-start-2 sm:col-span-1 sm:col-start-auto"><Stepper value={r.q} min={1} onChange={(q) => onQty(k, q)} label={`จำนวน ${r.sku}`} /></div>
              <span className="text-right font-bold tabular-nums text-navy-900 max-sm:row-start-2 max-sm:col-start-3">{gate === "ok" && r.price != null ? formatBaht(r.total) : "–"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AddSku({ variants, onAdd }: { variants: DbVariant[]; onAdd: (sku: string, q: number) => void }) {
  const [sku, setSku] = useState("");
  const [q, setQ] = useState(1);
  const go = () => {
    const k = sku.trim();
    if (!k) return;
    const hit = variants.find((v) => norm(v.sku) === norm(k)) ?? ATMOCE_SKUS.find(([s]) => norm(s) === norm(k));
    onAdd(hit ? ("sku" in hit ? hit.sku : hit[0]) : k, q || 1);
    setSku("");
    setQ(1);
  };
  const opts = new Map<string, string>();
  for (const v of variants) opts.set(v.sku, [v.products?.name, v.name].filter(Boolean).join(" "));
  for (const [s, d] of ATMOCE_SKUS) if (![...opts.keys()].some((x) => norm(x) === norm(s))) opts.set(s, d);
  return (
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2 border-t border-slate-100 pt-4 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
      <input list="atmoce-skus" value={sku} onChange={(e) => setSku(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} placeholder="เพิ่มอุปกรณ์ พิมพ์รหัสสินค้า" aria-label="รหัสสินค้าที่ต้องการเพิ่ม" className="h-11 rounded-lg border-0 px-3 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
      <input type="number" min={1} value={q} onChange={(e) => setQ(Math.max(1, Math.floor(Number(e.target.value) || 1)))} aria-label="จำนวนที่ต้องการเพิ่ม" className="h-11 rounded-lg border-0 px-3 text-right text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
      <Button variant="secondary" onClick={go} className="col-span-2 h-11 sm:col-span-1"><PlusIcon className="h-4 w-4" /> เพิ่ม</Button>
      <datalist id="atmoce-skus">{[...opts].map(([s, d]) => <option key={s} value={s}>{d}</option>)}</datalist>
    </div>
  );
}

function Summary({ total, gate, calc, ppw, unpriced, count, children }: { total: number; gate: ReturnType<typeof usePricing>["gate"]; calc: BomResult; ppw: number; unpriced: { sku: string; why: string }[]; count: number; children?: ReactNode }) {
  return (
    <Card>
      <p className="text-sm text-slate-500">ยอดรวมอุปกรณ์ (ไม่รวม VAT)</p>
      {gate === "ok" ? <p className="text-4xl leading-tight font-bold tabular-nums text-navy-900">{formatBaht(total)}</p> : <div className="py-2"><PriceLocked gate={gate} size="lg" /></div>}
      {calc.only ? (
        <p className="mt-3 text-sm text-slate-500">งานแบตอย่างเดียว ไม่คิดขนาดระบบ PV</p>
      ) : (
        <>
          <div className="my-4 grid grid-cols-3 gap-2 text-xs text-slate-500">
            <div className="rounded-xl bg-slate-100 px-3 py-2">แผง DC<b className="block text-base text-navy-900 tabular-nums">{f2(calc.dc)}</b>kWp</div>
            <div className="rounded-xl bg-slate-100 px-3 py-2">จ่าย AC<b className="block text-base text-navy-900 tabular-nums">{calc.ac ? f2(calc.ac) : "–"}</b>kW</div>
            <div className="rounded-xl bg-slate-100 px-3 py-2">DC/AC<b className="block text-base text-navy-900 tabular-nums">{calc.ac ? (calc.dc / calc.ac).toFixed(2) : "–"}</b>เท่า</div>
          </div>
          {gate === "ok" && <p className="flex justify-between text-sm"><span>ราคาอุปกรณ์ต่อวัตต์</span><b className="tabular-nums">{f2(ppw)} บาท</b></p>}
        </>
      )}
      <p className="mt-1 flex justify-between text-sm"><span>จำนวนรายการ</span><b>{count} รายการ</b></p>
      {gate === "ok" && unpriced.length > 0 && (
        <div className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800 ring-1 ring-amber-200">
          <p className="font-semibold">{unpriced.length} รายการยังไม่มีราคา ไม่ได้รวมในยอดนี้ (เจ้าหน้าที่จะใส่ราคาในใบเสนอราคา)</p>
          <ul className="mt-1 space-y-0.5">{unpriced.map((u) => <li key={u.sku}><b>{u.sku}</b> · {u.why}</li>)}</ul>
        </div>
      )}
      <ContactSalesNote className="mt-3" />
      <p className="mt-3 text-xs text-slate-500">ราคาเฉพาะรายการที่แสดง (รวมแผงเมื่อเลือกแผงจากสินค้าในเว็บ) ไม่รวมโครงสร้าง ค่าติดตั้ง และค่าขนส่ง ราคาสุดท้ายยืนยันในใบเสนอราคา</p>
      {children && <div className="mt-4">{children}</div>}
    </Card>
  );
}

function BoqTable({ rows, gate, total }: { rows: Row[]; gate: ReturnType<typeof usePricing>["gate"]; total: number }) {
  if (!rows.length) return <p className="p-6 text-sm text-slate-500">ยังไม่มีรายการ เลือกขนาดระบบในหน้างานบ้านหรือโรงงานก่อน</p>;
  const groups = [...new Set(rows.map((r) => r.g))];
  let no = 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-sm">
        <thead className="bg-slate-100 text-left text-slate-500">
          <tr><th className="px-4 py-3 font-semibold">#</th><th className="px-2 py-3 font-semibold">รหัสสินค้า / รายการ</th><th className="px-2 py-3 text-right font-semibold">จำนวน</th><th className="px-2 py-3 text-right font-semibold">ราคา/หน่วย</th><th className="px-4 py-3 text-right font-semibold">รวม (บาท)</th></tr>
        </thead>
        {groups.map((g) => {
          const list = rows.filter((r) => r.g === g);
          const sub = list.reduce((a, r) => a + r.total, 0);
          return (
            <tbody key={g}>
              <tr className="bg-slate-50"><td colSpan={4} className="px-4 py-2.5 font-semibold text-navy-900">{BOM_GROUP[g]}</td><td className="px-4 py-2.5 text-right font-semibold tabular-nums">{gate === "ok" ? formatQty(sub) : ""}</td></tr>
              {list.map((r) => (
                <tr key={r.sku} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-2.5 text-slate-500">{++no}</td>
                  <td className="px-2 py-2.5"><b className="font-semibold text-navy-900">{r.sku}</b><span className="block text-slate-600">{rowName(r)}</span>{!r.v && <span className="block text-xs text-amber-700">ยังไม่มีในระบบสินค้า (ส่งเป็นหมายเหตุ)</span>}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{formatQty(r.q)} {r.v?.unit ?? ""}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums"><PriceText value={r.price} gate={gate} />{gate === "ok" && r.price != null && INVERTER_W[r.sku] && <span className="block text-xs text-slate-500">{f2(r.price / INVERTER_W[r.sku])} บาท/W</span>}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{gate === "ok" && r.price != null ? formatQty(r.total) : "–"}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
        {gate === "ok" && (
          <tfoot><tr className="border-t-2 border-slate-200 bg-sun-300/30"><td colSpan={4} className="px-4 py-3 font-bold text-navy-900">รวมทั้งหมด (ไม่รวม VAT)</td><td className="px-4 py-3 text-right text-base font-bold tabular-nums text-navy-900">{formatQty(total)}</td></tr></tfoot>
        )}
      </table>
    </div>
  );
}

function Formula() {
  const blocks: [string, [string, string][]][] = [
    ["งานบ้าน MI-500", [
      ["MI-500 และสาย MW-025013-A", "1 ตัวต่อ 1 แผง ระบบ 1 เฟสจำกัดที่ 33 ตัว"],
      ["ตู้ 1 เฟส", "ไม่เกิน 8 ตัวใช้ MC100L, 9 ตัวขึ้นไปหรือใช้แบต 16 kWh ใช้ MC100"],
      ["MT-04003-A (1 เฟส)", "1–11 ตัวใช้ 1, 12–23 ตัวใช้ 2, 24 ตัวขึ้นไปใช้ 3"],
      ["ตู้ MC100T (3 เฟส)", "1 ตู้ต่อ 60 ตัว"],
      ["MT-03205-A (3 เฟส)", "ไม่เกิน 30 ตัวใช้ 1, มากกว่านั้นใช้ 2 พร้อมสาย MW-025020-B0 5 เส้นต่อ adapter"],
      ["MT-04002-2in1", "1 เฟสเกิน 27 ตัวใช้ 3, 3 เฟสเกิน 54 ตัวใช้ 6"],
    ]],
    ["งานบ้าน MI-1250", [
      ["MI-1250 และสาย MW-025025-A", "1 ตัวต่อ 2 แผง ปัดขึ้น"],
      ["ตู้ 1 เฟส", "ไม่เกิน 4 ตัวใช้ MC100L, มากกว่านั้นหรือใช้แบต 16 kWh ใช้ MC100"],
      ["MT-04003-A (1 เฟส)", "1 ตัวต่อไมโคร 4 ตัว รองรับถึง 12 ตัว"],
      ["ตู้ MC100T (3 เฟส)", "1 ตู้ต่อ 30 ตัว"],
      ["MT-03205-A (3 เฟส)", "1 ตัวต่อไมโคร 12 ตัว รองรับถึง 24 ตัว"],
      ["MT-04002-2in1", "1 เฟสเกิน 27 ตัวใช้ 3"],
    ]],
    ["งาน C&I", [
      ["MI-1250", "1 ตัวต่อ 2 แผง ปัดขึ้น"],
      ["ตู้มาตรฐาน", "AC ต่ำกว่า 75 kW ใช้ MC100-Wye-4in1 1 ตู้ ตั้งแต่ 75 kW ใช้ MC100-Wye-8in1 1 ตู้ต่อ 150 kW"],
      ["Combiner ProX 160A", "1 ตู้ต่อ AC 150 kW"],
      ["Array", "ไมโคร 15 ตัวต่อ 1 Array"],
      ["MT-03505-A และ MA-CAP-003", "อย่างละ 1 ตัวต่อ Array"],
      ["สาย MWX-040030-B", "1 ม้วนต่อ 2 Array"],
      ["แบตเตอรี่", "MS-16K-U ก้อนละ 16 kWh, SCU และ ACCB อย่างละ 1 ต่อแบต 7 ก้อน, CT 250A 1 ชุดต่อ SCU"],
    ]],
    ["แบตเตอรี่งานบ้านและอื่น ๆ", [
      ["MS-7K-U", "kWh หาร 7 ปัดขึ้น สูงสุด 3 ก้อนสำหรับ 1 เฟส และ 6 ก้อนสำหรับ 3 เฟส"],
      ["MS-16K-U", "kWh หาร 16 ปัดขึ้น, SCU 1 ตัวต่อแบต 5 ก้อน, CT 250A 1 ชุดต่อ SCU"],
      ["Backup", "MU100S (1 เฟส) หรือ MU100T (3 เฟส) 1 ตัว ถ้าใช้ Combiner Pro ไม่ต้องเพิ่ม"],
      ["แบตกับ PV ยี่ห้ออื่น", "คิดเฉพาะแบต แบต 7 kWh เพิ่มชุด MA-ESSKits, แบต 16 kWh ใช้ CT 2 ชุดต่อ SCU"],
      ["EV Charger", "MEV-7K-S สำหรับ 1 เฟส, MEV-11K-T สำหรับ 3 เฟสและ C&I"],
      ["แผงโซลาร์", "ใส่กำลังวัตต์เอง หรือเลือกแผงจากสินค้าในเว็บ (ใช้กำลังวัตต์ของรุ่นนั้น และเพิ่มแผงในรายการตามจำนวนแผง)"],
      ["กำลังไฟ", "DC = Wp x จำนวนแผง, AC = 0.5 kW ต่อแผง (MI-500) หรือ 0.625 kW ต่อแผง (MI-1250)"],
      ["ราคา", "ดึงจากราคาสินค้าในเว็บตามรหัสสินค้า (ราคาโปรโมชั่น / ราคาบริษัท / ราคาตามจำนวน) ไม่รวม VAT"],
    ]],
  ];
  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">สูตรที่ใช้</h1>
        <p className="mt-1 text-slate-500">ก่อนสั่งซื้อจริงควรให้เจ้าหน้าที่หรือวิศวกรตรวจรายการอีกครั้ง</p>
      </header>
      {blocks.map(([t, list]) => (
        <Card key={t}>
          <h2 className="text-lg font-semibold text-navy-900">{t}</h2>
          <dl className="mt-2 grid sm:grid-cols-[16rem_minmax(0,1fr)]">
            {list.map(([a, b]) => (
              <div key={a} className="contents">
                <dt className="border-t border-slate-100 py-2.5 pr-3 font-semibold">{a}</dt>
                <dd className="border-slate-100 pb-2.5 text-slate-700 sm:border-t sm:py-2.5">{b}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
    </div>
  );
}
