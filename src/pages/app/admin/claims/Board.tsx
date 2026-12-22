import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Card, Empty, Input, Select, cx } from "../../../../components/ui";
import { BOARD_STATUS, CLAIM_STATUS, SHEET_HEADER, claimYear, download, sheetRows, snKey, toCsv, type BoardStatus, type Claim } from "../../../../lib/claims";
import ClaimDetail, { Pips } from "./Detail";
import { BulkDocsModal, NewClaimModal, PasteModal } from "./Tools";
import { useBoard } from "./shared";

type Scope = "all" | "claim_no" | "pcode" | "sn" | "doc" | "case" | "company";
const SCOPES: { key: Scope; label: string }[] = [
  { key: "all", label: "ทุกช่อง" },
  { key: "claim_no", label: "เลขเคลม" },
  { key: "pcode", label: "รหัสสินค้า" },
  { key: "sn", label: "SN (ทุกขั้นตอน)" },
  { key: "doc", label: "เลขใบสำคัญ / เลขที่เบิก" },
  { key: "case", label: "Case ID / SiteID" },
  { key: "company", label: "ชื่อบริษัท" },
];

/** "26-0123" → 260123 (year then running no.), for range filters; null if not a claim no. */
const claimNoKey = (s: string) => { const m = /^\s*(\d{2})\s*-+\s*(\d{1,6})\s*$/.exec(s); return m ? Number(m[1]) * 1_000_000 + Number(m[2]) : null; };
/** the claim's day: voucher date if keyed, else the day it was opened (Bangkok) */
const claimDay = (c: Claim) => c.voucher_date ?? new Date(c.created_at).toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });

export default function Board({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const { claims, unitsBy, statusBy, canEdit, reload, loadedAt, brands } = useBoard();
  const [scope, setScope] = useState<Scope>("all");
  const [q, setQ] = useState("");
  const [year, setYear] = useState<number | "all">("all");
  const [brand, setBrand] = useState("");
  const [status, setStatus] = useState<BoardStatus | "all">("all");
  const [desc, setDesc] = useState(true);
  // date range (วันที่ใบสำคัญ, else the day the claim was opened) and claim no. range
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [noFrom, setNoFrom] = useState("");
  const [noTo, setNoTo] = useState("");
  const [tool, setTool] = useState<"" | "new" | "paste" | "import" | "docs">("");
  const [showFilters, setShowFilters] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        document.getElementById("claim-search")?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const years = useMemo(() => [...new Set(claims.map(claimYear))].sort((a, b) => b - a), [claims]);
  const needle = q.trim().toLowerCase();
  const snNeedle = snKey(q.trim());
  const match = (c: Claim): string | null => {
    if (!needle) return "";
    const units = unitsBy.get(c.id) ?? [];
    const has = (v: string | null | undefined) => Boolean(v && v.toLowerCase().includes(needle));
    const checks: Record<Exclude<Scope, "all">, () => string | null> = {
      claim_no: () => (has(c.claim_no) || has(c.legacy_ref) ? "" : null),
      pcode: () => { const u = units.find((x) => [x.pcode, x.ret_pcode, x.rcv_pcode, x.ok_pcode].some(has)); return u ? `รหัส ${u.pcode}` : has(c.model) ? "" : null; },
      sn: () => {
        for (const u of units) for (const k of ["iss_sn", "ret_sn", "rcv_sn", "ok_sn"] as const) if (u[k] && snKey(u[k]).includes(snNeedle)) return `${k.replace("_sn", "").toUpperCase()} ${u[k]}`;
        return c.reported_sns.some((s) => snKey(s).includes(snNeedle)) ? "SN ที่ลูกค้าแจ้ง" : null;
      },
      doc: () => { if (has(c.voucher_no)) return `ใบสำคัญ ${c.voucher_no}`; const u = units.find((x) => [x.iss_doc, x.ret_doc, x.rcv_doc, x.ok_doc].some(has)); return u ? `เลขที่เบิก ${[u.iss_doc, u.ret_doc, u.rcv_doc, u.ok_doc].find(has)}` : null; },
      case: () => (has(c.case_id) ? `Case ${c.case_id}` : has(c.site_id) ? `Site ${c.site_id}` : null),
      company: () => (has(c.company_name) || has(c.contact_name) ? "" : null),
    };
    if (scope !== "all") return checks[scope]();
    for (const k of Object.keys(checks) as Exclude<Scope, "all">[]) { const r = checks[k](); if (r !== null) return r; }
    return null;
  };
  const nFrom = claimNoKey(noFrom), nTo = claimNoKey(noTo);
  const base = claims.filter((c) => {
    if (year !== "all" && claimYear(c) !== year) return false;
    if (brand && c.brand_id !== brand) return false;
    if (from || to) { const d = claimDay(c); if ((from && d < from) || (to && d > to)) return false; }
    if (nFrom != null || nTo != null) { const k = claimNoKey(c.claim_no); if (k == null || (nFrom != null && k < nFrom) || (nTo != null && k > nTo)) return false; }
    return true;
  });
  const nFilters = [brand, year !== "all", from, to, noFrom.trim(), noTo.trim()].filter(Boolean).length;
  const counts = { all: base.length, open: 0, done: 0, problem: 0 } as Record<BoardStatus | "all", number>;
  let unitsTotal = 0;
  for (const c of base) { counts[statusBy.get(c.id) ?? "open"]++; unitsTotal += unitsBy.get(c.id)?.length ?? 0; }
  const list = base
    .filter((c) => status === "all" || statusBy.get(c.id) === status)
    .map((c) => ({ c, hit: match(c) }))
    .filter((x) => x.hit !== null)
    .sort((a, b) => (desc ? b.c.claim_no.localeCompare(a.c.claim_no, "en", { numeric: true }) : a.c.claim_no.localeCompare(b.c.claim_no, "en", { numeric: true })));
  const sel = claims.find((c) => c.id === selected) ?? null;

  function exportCsv() {
    const rows: (string | number)[][] = [];
    for (const { c } of list) {
      const st = BOARD_STATUS[statusBy.get(c.id) ?? "open"].label;
      for (const r of sheetRows([c], unitsBy)) rows.push([...r, st]);
    }
    download(`claims-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([[...SHEET_HEADER, "สถานะ"], ...rows]));
  }

  return (
    <div>
      {/* one toolbar: search, filters, new claim, other tools */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select className="!w-auto" value={scope} onChange={(e) => setScope(e.target.value as Scope)} aria-label="ค้นหาใน">
          {SCOPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
        <Input id="claim-search" className="min-w-[12rem] flex-1" placeholder='ค้นหาเลขเคลม บริษัท SN รหัสสินค้า (กด "/")' value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant={showFilters || nFilters ? "primary" : "secondary"} onClick={() => setShowFilters((v) => !v)}>
          ตัวกรอง{nFilters ? ` (${nFilters})` : ""} {showFilters ? "▴" : "▾"}
        </Button>
        {canEdit && <Button variant="sun" onClick={() => setTool("new")}>+ เปิดใบเคลมใหม่</Button>}
        <div className="relative" ref={menuRef}>
          <Button variant="secondary" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}>เครื่องมือ ▾</Button>
          {menu && (
            <div role="menu" className="absolute right-0 z-20 mt-1 w-64 overflow-hidden rounded-xl bg-white py-1 text-sm shadow-lg ring-1 ring-slate-200">
              {canEdit && <>
                <MenuItem onClick={() => { setMenu(false); setTool("paste"); }}>วางใบเคลมจาก Excel</MenuItem>
                <MenuItem onClick={() => { setMenu(false); setTool("docs"); }}>กรอกเลขที่ใบเบิกทุกเคลม</MenuItem>
                <MenuItem onClick={() => { setMenu(false); setTool("import"); }}>นำเข้าจากชีตเดิม (A–Z)</MenuItem>
                <div className="my-1 border-t border-slate-100" />
              </>}
              <MenuItem onClick={() => { setMenu(false); exportCsv(); }}>ส่งออก CSV ({list.length.toLocaleString()} เคลม)</MenuItem>
              <MenuItem onClick={() => { setMenu(false); reload(); }}>รีเฟรชข้อมูล</MenuItem>
            </div>
          )}
        </div>
      </div>
      {showFilters && (
        <div className="mb-3 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
          <label className="text-xs text-slate-600">แบรนด์
            <Select className="mt-1 !w-auto !py-1.5 text-sm" value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">ทุกแบรนด์</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </label>
          <label className="text-xs text-slate-600">ปี
            <Select className="mt-1 !w-auto !py-1.5 text-sm" value={year} onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))}>
              <option value="all">ทุกปี</option>{years.map((y) => <option key={y} value={y}>ปี {y} (พ.ศ. {y + 543})</option>)}
            </Select>
          </label>
          <label className="text-xs text-slate-600">ตั้งแต่วันที่<Input type="date" className="mt-1 !w-auto !py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="text-xs text-slate-600">ถึงวันที่<Input type="date" className="mt-1 !w-auto !py-1.5" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="text-xs text-slate-600">เลขเคลมตั้งแต่<Input className="mt-1 !w-28 !py-1.5 font-mono" placeholder="26-0001" value={noFrom} onChange={(e) => setNoFrom(e.target.value)} /></label>
          <label className="text-xs text-slate-600">ถึงเลขเคลม<Input className="mt-1 !w-28 !py-1.5 font-mono" placeholder="26-0500" value={noTo} onChange={(e) => setNoTo(e.target.value)} /></label>
          {nFilters > 0 && <Button variant="ghost" className="!py-1.5" onClick={() => { setFrom(""); setTo(""); setNoFrom(""); setNoTo(""); setYear("all"); setBrand(""); }}>ล้างตัวกรอง</Button>}
          {((noFrom.trim() && nFrom == null) || (noTo.trim() && nTo == null)) && <span className="text-xs text-red-600">เลขเคลมใช้รูปแบบ 26-0001</span>}
          <span className="w-full text-xs text-slate-500">วันที่ = วันที่ใบสำคัญ (ถ้าไม่มี ใช้วันที่เปิดเคลม)</span>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {([["all", "ทั้งหมด"], ["open", "กำลังดำเนินการ"], ["problem", "ต้องตรวจสอบ"], ["done", "ปิดครบ 4 ขั้นตอน"]] as [BoardStatus | "all", string][]).map(([k, label]) => (
          <button key={k} onClick={() => setStatus(k)} className={cx("rounded-full px-3 py-1.5 text-sm ring-1 transition", status === k ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-navy-300")}>
            {label} <span className={cx("ml-1 font-bold", status !== k && k === "problem" && counts[k] > 0 && "text-red-600")}>{counts[k].toLocaleString()}</span>
          </button>
        ))}
        <span className="ml-auto text-xs text-slate-500">{unitsTotal.toLocaleString()} หน่วยสินค้า{loadedAt ? ` · ข้อมูล ณ ${loadedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>{list.length.toLocaleString()} เลขเคลม</span>
            <button className="underline" onClick={() => setDesc((d) => !d)}>{desc ? "ใหม่ → เก่า" : "เก่า → ใหม่"}</button>
          </div>
          {list.length === 0 ? <Empty>ไม่พบเคลม</Empty> : (
            <ul className="max-h-[75vh] space-y-1 overflow-y-auto pr-1">
              {list.slice(0, 400).map(({ c, hit }) => {
                const st = BOARD_STATUS[statusBy.get(c.id) ?? "open"];
                const units = unitsBy.get(c.id) ?? [];
                return (
                  <li key={c.id}>
                    <button onClick={() => onSelect(c.id)} className={cx("w-full rounded-xl p-3 text-left ring-1 transition", selected === c.id ? "bg-navy-50 ring-navy-300" : "bg-white ring-slate-200 hover:ring-navy-200")}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-navy-900">{c.claim_no}</span>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="truncate text-xs text-slate-600">{c.company_name ?? "-"}{c.main_company_name && <span className="text-slate-500"> · หลัก {c.main_company_name}</span>}{c.subcon_name && <span className="text-slate-500"> · ช่วง {c.subcon_name}</span>}</p>
                      {c.source === "customer" && <p className="text-[11px] text-sky-700">ลูกค้าแจ้งออนไลน์ · {CLAIM_STATUS[c.status].label}</p>}
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-slate-500">{hit || units[0]?.pcode || c.model || ""}</span>
                        <Pips claim={c} units={units} />
                      </div>
                    </button>
                  </li>
                );
              })}
              {list.length > 400 && <li className="p-2 text-center text-xs text-slate-500">แสดง 400 รายการแรก ค้นหาเพื่อกรองเพิ่ม</li>}
            </ul>
          )}
        </div>
        <div className="min-w-0">{sel ? <ClaimDetail claim={sel} /> : <Card><p className="text-sm text-slate-500">เลือกเลขเคลมทางซ้ายเพื่อดูและแก้ไขทั้ง 5 ขั้นตอน</p></Card>}</div>
      </div>

      {canEdit && (
        <>
          <NewClaimModal open={tool === "new"} onClose={() => setTool("")} onCreated={(no) => { const c = claims.find((x) => x.claim_no === no); if (c) onSelect(c.id); setQ(no); setScope("claim_no"); }} />
          <PasteModal open={tool === "paste"} onClose={() => setTool("")} mode="header" />
          <PasteModal open={tool === "import"} onClose={() => setTool("")} mode="full" />
          <BulkDocsModal open={tool === "docs"} onClose={() => setTool("")} />
        </>
      )}
    </div>
  );
}

function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" role="menuitem" onClick={onClick} className="block w-full px-4 py-2 text-left text-slate-700 hover:bg-slate-50">{children}</button>;
}
