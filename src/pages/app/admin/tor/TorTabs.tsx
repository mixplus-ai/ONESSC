import { useEffect, useState } from "react";
import { Alert, Badge, Button, Empty, Input, Loading, Select } from "../../../../components/ui";
import { StatusBadge } from "../../../../components/tor/TorPieces";
import { supabase } from "../../../../lib/supabase";
import { exportCsv, exportXlsx, type Cell, type Sheet } from "../../../../lib/reports";
import {
  ACTION_LABEL, DUP_KIND_LABEL, STAGE_LABEL, STATUS_LABEL, bkkDate, bkkEndIso, bkkStartIso, errText, fmtBkk, fmtKwp, loadNames, useT,
  type TorDocRequest, type TorDocType, type TorDuplicate, type TorEvent, type TorItem, type TorRegistration, type TorStatus,
} from "../../../../lib/tor";

// ---------------------------------------------------------------------------
// Project Lookup (Sales): tor_lookup() returns limited columns only
// ---------------------------------------------------------------------------
interface LookupRow { reg_no: string; legacy_reg_id: string | null; project_name: string; project_no: string | null; egp_no: string | null; agency: string | null; province: string | null; status: TorStatus; submitted_at: string; match: string; score: number; company_name: string | null; sales_name: string | null }
export function LookupTab({ onOpen }: { onOpen?: (id: string) => void }) {
  const { t, lang } = useT();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<LookupRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 3) { setErr(t("พิมพ์อย่างน้อย 3 ตัวอักษร", "Type at least 3 characters")); return; }
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("tor_lookup", { p_q: q.trim() });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setRows((data ?? []) as LookupRow[]);
  }
  async function openReg(regNo: string) {
    if (!onOpen) return;
    const { data } = await supabase.from("tor_registrations").select("id").eq("reg_no", regNo).maybeSingle();
    if (data) onOpen((data as { id: string }).id);
  }
  const MATCH: Record<string, [string, string]> = { registration_id: ["เลขทะเบียนตรง", "Registration ID"], project_no: ["เลขโครงการตรง", "Project no."], egp_no: ["เลข e-GP ตรง", "e-GP no."], name: ["ชื่อคล้าย", "Similar name"] };
  return (
    <div className="space-y-4">
      <form onSubmit={go} className="flex flex-wrap gap-2">
        <Input className="!w-full sm:!w-[28rem]" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("เลขโครงการ / เลข e-GP / Registration ID (TOR-…) / ชื่อโครงการ", "Project no. / e-GP no. / Registration ID (TOR-…) / project name")} />
        <Button type="submit" loading={busy}>{t("ค้นหา", "Search")}</Button>
      </form>
      <p className="text-xs text-slate-500">{t("แสดงเฉพาะข้อมูลที่จำเป็นต่อการตรวจว่าโครงการเคยลงทะเบียนแล้วหรือไม่ (ไม่แสดงผู้สมัคร สินค้า และไฟล์)", "Shows only what is needed to see whether a project is already registered (no applicant, products or files)")}</p>
      {err && <Alert>{err}</Alert>}
      {rows === null ? null : !rows.length ? (
        <Alert tone="green">{t("ไม่พบโครงการนี้ในระบบ ยังไม่เคยลงทะเบียน", "Not found: this project has not been registered")}</Alert>
      ) : (
        <>
          <Alert tone="amber">{t(`พบ ${rows.length} รายการที่ตรงหรือใกล้เคียง`, `${rows.length} matching or similar registration(s)`)}</Alert>
          <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            <table className="w-full min-w-[48rem] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>
                <th className="px-3 py-2">Registration ID</th><th className="px-3 py-2">{t("โครงการ", "Project")}</th><th className="px-3 py-2">{t("เลขโครงการ / e-GP", "Project / e-GP no.")}</th>
                <th className="px-3 py-2">{t("ลงทะเบียนเมื่อ", "Registered")}</th><th className="px-3 py-2">{t("สถานะ", "Status")}</th><th className="px-3 py-2">{t("ตรงกันที่", "Match")}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.reg_no} className={onOpen ? "cursor-pointer hover:bg-slate-50" : ""} onClick={() => openReg(r.reg_no)}>
                    <td className="px-3 py-2 font-mono text-xs">{r.reg_no}{r.legacy_reg_id && <span className="block text-[11px] text-slate-400">{r.legacy_reg_id}</span>}</td>
                    <td className="px-3 py-2"><span className="font-medium">{r.project_name}</span><span className="block text-xs text-slate-500">{[r.agency, r.province, r.company_name, r.sales_name && `${t("เซลล์", "Sales")}: ${r.sales_name}`].filter(Boolean).join(" · ")}</span></td>
                    <td className="px-3 py-2 text-xs">{[r.project_no, r.egp_no].filter(Boolean).join(" / ") || "-"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtBkk(r.submitted_at, lang, false)}</td>
                    <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                    <td className="px-3 py-2 text-xs">{MATCH[r.match]?.[lang === "en" ? 1 : 0]}{r.match === "name" ? ` ${Math.round(Number(r.score) * 100)}%` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Duplicate Check: exact project / e-GP no. and name similarity ≥ threshold
// ---------------------------------------------------------------------------
type DupRow = TorDuplicate & { reg?: Pick<TorRegistration, "id" | "reg_no" | "project_name" | "project_no" | "egp_no" | "agency" | "company_name">; match?: DupRow["reg"] };
export function DuplicatesTab({ onOpen, tick, onChanged }: { onOpen: (id: string) => void; tick: number; onChanged: () => void }) {
  const { t, lang } = useT();
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState<DupRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    setRows(null);
    let q = supabase.from("tor_duplicates").select("*").order("created_at", { ascending: true }).limit(300);
    if (status) q = q.eq("status", status);
    const { data } = await q;
    const list = (data ?? []) as DupRow[];
    const ids = [...new Set(list.flatMap((d) => [d.registration_id, d.match_id]))];
    if (ids.length) {
      const { data: regs } = await supabase.from("tor_registrations").select("id, reg_no, project_name, project_no, egp_no, agency, company_name").in("id", ids);
      const by = new Map(((regs ?? []) as NonNullable<DupRow["reg"]>[]).map((r) => [r.id, r]));
      list.forEach((d) => { d.reg = by.get(d.registration_id); d.match = by.get(d.match_id); });
    }
    setRows(list);
  };
  useEffect(() => { load(); }, [status, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  async function resolve(id: string, s: string) {
    const { error } = await supabase.rpc("tor_resolve_duplicate", { p_dup: id, p_status: s, p_note: null });
    if (error) setErr(errText(error)); else { load(); onChanged(); }
  }
  const side = (r: DupRow["reg"]) => r && (
    <button type="button" className="min-w-0 text-left hover:underline" onClick={() => onOpen(r.id)}>
      <span className="font-mono text-xs">{r.reg_no}</span><span className="block font-medium">{r.project_name}</span>
      <span className="block text-xs text-slate-500">{[r.project_no, r.egp_no, r.agency, r.company_name].filter(Boolean).join(" · ")}</span>
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">{t("รอตรวจ", "Open")}</option><option value="duplicate">{t("ซ้ำจริง", "Duplicate")}</option><option value="not_duplicate">{t("ไม่ซ้ำ", "Not duplicate")}</option><option value="">{t("ทั้งหมด", "All")}</option>
        </Select>
        <p className="text-xs text-slate-500">{t("ตรวจ Exact Match ของเลขโครงการ / e-GP และความคล้ายของชื่อโครงการตั้งแต่เกณฑ์ที่ตั้งไว้ (ค่าเริ่มต้น 90%) · ระบบไม่ปฏิเสธคำขออัตโนมัติ", "Exact project / e-GP no. match and project-name similarity from the set threshold (default 90%) · never rejects automatically")}</p>
      </div>
      {err && <Alert>{err}</Alert>}
      {rows === null ? <Loading /> : !rows.length ? <Empty>{t("ไม่มีรายการ", "Nothing here")}</Empty> : (
        <div className="space-y-2">
          {rows.map((d) => (
            <div key={d.id} className="grid items-center gap-3 rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200 md:grid-cols-[1fr_auto_1fr_auto]">
              <div>{side(d.reg)}</div>
              <div className="text-center"><Badge tone={d.kind === "name" ? "amber" : "red"}>{DUP_KIND_LABEL[d.kind][lang === "en" ? 1 : 0]}</Badge><p className="mt-1 text-lg font-bold text-navy-900">{Math.round(Number(d.score) * 100)}%</p></div>
              <div>{side(d.match)}</div>
              <div className="flex gap-2">
                {d.status === "open" ? <>
                  <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={() => resolve(d.id, "not_duplicate")}>{t("ไม่ซ้ำ", "Not duplicate")}</Button>
                  <Button variant="danger" className="!px-2.5 !py-1 text-xs" onClick={() => resolve(d.id, "duplicate")}>{t("ซ้ำจริง", "Duplicate")}</Button>
                </> : <>
                  <Badge tone={d.status === "duplicate" ? "red" : "green"}>{d.status === "duplicate" ? t("ซ้ำจริง", "Duplicate") : t("ไม่ซ้ำ", "Not duplicate")}</Badge>
                  <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => resolve(d.id, "open")}>{t("เปิดใหม่", "Reopen")}</button>
                </>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Document Requests
// ---------------------------------------------------------------------------
export function DocumentsTab({ onOpen, tick }: { onOpen: (id: string) => void; tick: number }) {
  const { t, lang } = useT();
  const [status, setStatus] = useState("requested");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<(TorDocRequest & { reg?: Pick<TorRegistration, "id" | "reg_no" | "project_name" | "status" | "company_name" | "project_no" | "egp_no" | "legacy_reg_id"> })[] | null>(null);
  const [types, setTypes] = useState<Map<string, TorDocType>>(new Map());
  useEffect(() => {
    setRows(null);
    (async () => {
      let q = supabase.from("tor_doc_requests").select("*").order("created_at", { ascending: true }).limit(500);
      if (status) q = q.eq("status", status);
      const [{ data }, { data: ty }] = await Promise.all([q, supabase.from("tor_doc_types").select("*")]);
      const list = (data ?? []) as NonNullable<typeof rows>;
      setTypes(new Map(((ty ?? []) as TorDocType[]).map((x) => [x.id, x])));
      const ids = [...new Set(list.map((d) => d.registration_id))];
      if (ids.length) {
        const { data: regs } = await supabase.from("tor_registrations").select("id, reg_no, project_name, status, company_name, stage, project_no, egp_no, legacy_reg_id").in("id", ids).neq("stage", "draft");
        const by = new Map(((regs ?? []) as NonNullable<NonNullable<typeof rows>[number]["reg"]>[]).map((r) => [r.id, r]));
        list.forEach((d) => { d.reg = by.get(d.registration_id); });
      }
      setRows(list.filter((d) => d.reg));
    })();
  }, [status, tick]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows && (words.length ? rows.filter((d) => {
    const ty = types.get(d.doc_type_id);
    const hay = [ty?.name_th, ty?.name_en, d.other_text, d.doc_no, d.reg?.reg_no, d.reg?.legacy_reg_id, d.reg?.project_name, d.reg?.project_no, d.reg?.egp_no, d.reg?.company_name].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  }) : rows);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="!w-full sm:!w-96" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={t("ค้นหา ชื่อโครงการ / เลขทะเบียน TOR / เลขโครงการ / e-GP / เลขเอกสาร / บริษัท", "Search project / TOR no. / project no. / e-GP / doc no. / company")} />
        <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="requested">{t("รอออกเอกสาร", "Requested")}</option><option value="issued">{t("ออกแล้ว", "Issued")}</option><option value="">{t("ทั้งหมด", "All")}</option>
        </Select>
        {shown && <span className="text-xs text-slate-500">{t(`${shown.length} รายการ`, `${shown.length} items`)}</span>}
      </div>
      {rows === null || shown === null ? <Loading /> : !shown.length ? <Empty>{t("ไม่มีรายการ", "Nothing here")}</Empty> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-2">{t("เอกสาร", "Document")}</th><th className="px-3 py-2">Registration</th><th className="px-3 py-2">{t("สถานะโครงการ", "Project status")}</th><th className="px-3 py-2">{t("เลขเอกสาร", "Doc no.")}</th><th className="px-3 py-2">{t("ขอเมื่อ", "Requested")}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((d) => {
                const ty = types.get(d.doc_type_id);
                return (
                  <tr key={d.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onOpen(d.registration_id)}>
                    <td className="px-3 py-2"><span className="font-medium">{ty ? (lang === "en" && ty.name_en ? ty.name_en : ty.name_th) : "?"}</span>{d.other_text && <span className="block text-xs text-slate-500">{d.other_text}</span>}</td>
                    <td className="px-3 py-2"><span className="font-mono text-xs">{d.reg?.reg_no}</span><span className="block text-xs text-slate-500">{d.reg?.project_name} · {d.reg?.company_name}</span></td>
                    <td className="px-3 py-2">{d.reg && <StatusBadge status={d.reg.status} />}</td>
                    <td className="px-3 py-2 font-mono text-xs">{d.doc_no ?? "-"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtBkk(d.created_at, lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-slate-500">{t("กดแถวเพื่อเปิดคำขอ แล้วกด \"ออกเอกสาร\" ในหัวข้อเอกสารที่ขอ · ประเภท/แม่แบบ/รูปแบบเลขเอกสารตั้งค่าได้ที่ TOR Settings", "Open a row, then \"Issue\" under Requested documents · types, templates and numbering are in TOR Settings")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reports & Export (Excel / CSV)
// ---------------------------------------------------------------------------
export function ReportsTab() {
  const { t, lang } = useT();
  const today = bkkDate();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ n: number; kwp: number; by: Record<string, number> } | null>(null);

  async function load(): Promise<{ regs: TorRegistration[]; items: TorItem[] }> {
    const regs: TorRegistration[] = [];
    for (let p = 0; ; p++) {
      let q = supabase.from("tor_registrations").select("*").neq("stage", "draft").gte("submitted_at", bkkStartIso(from)).lte("submitted_at", bkkEndIso(to)).order("submitted_at").range(p * 1000, p * 1000 + 999);
      if (status) q = q.eq("status", status);
      const { data } = await q;
      regs.push(...((data ?? []) as TorRegistration[]));
      if (!data || data.length < 1000) break;
    }
    const items: TorItem[] = [];
    for (let i = 0; i < regs.length; i += 200) {
      const { data } = await supabase.from("tor_registration_items").select("*").in("registration_id", regs.slice(i, i + 200).map((r) => r.id));
      items.push(...((data ?? []) as TorItem[]));
    }
    return { regs, items };
  }
  useEffect(() => {
    load().then(({ regs }) => setSummary({ n: regs.length, kwp: regs.reduce((s, r) => s + Number(r.total_kwp), 0), by: regs.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {}) }));
  }, [from, to, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function exp(kind: "xlsx" | "csv") {
    setBusy(true); setMsg(null);
    try {
      const { regs, items } = await load();
      const names = await loadNames(regs.flatMap((r) => [r.reviewer_id, r.decided_by]));
      const L = (x: [string, string]) => x[lang === "en" ? 1 : 0];
      const header = ["Registration ID", "Legacy ID", t("ส่งเมื่อ", "Submitted"), t("สถานะ", "Status"), t("ขั้นตอน", "Stage"), t("ชื่อโครงการ", "Project name"), t("เลขโครงการ", "Project no."), "e-GP", "TOR",
        t("หน่วยงาน", "Agency"), t("จังหวัด", "Province"), t("อำเภอ", "District"), t("ตำบล", "Sub-district"), t("ขนาดโครงการ kWp", "Project size kWp"), t("กำลังติดตั้งรวม kWp", "Total kWp"),
        t("บริษัท", "Company"), t("เลขผู้เสียภาษี", "Tax ID"), t("ผู้สมัคร", "Applicant"), t("อีเมล", "E-mail"), t("โทร", "Phone"), t("เซลล์ที่ดูแล", "Sales in charge"), t("อาจซ้ำ", "Duplicate flag"),
        t("ผู้ตรวจ", "Reviewer"), t("ผู้พิจารณา", "Decided by"), t("พิจารณาเมื่อ", "Decided"), t("เหตุผล", "Reason")];
      const body: Cell[][] = regs.map((r) => [r.reg_no, r.legacy_reg_id, fmtBkk(r.legacy_created_at ?? r.submitted_at, lang), L(STATUS_LABEL[r.status]), L(STAGE_LABEL[r.stage]), r.project_name, r.project_no, r.egp_no, r.tor_no,
        r.agency, r.province, r.district, r.subdistrict, r.project_size_kwp == null ? null : Number(r.project_size_kwp), Number(r.total_kwp), r.company_name, r.company_tax_id, r.applicant_name, r.applicant_email, r.applicant_phone, r.sales_name,
        r.dup_flag ? "Y" : "", (r.reviewer_id && names.get(r.reviewer_id)) || null, (r.decided_by && names.get(r.decided_by)) || null, r.decided_at ? fmtBkk(r.decided_at, lang) : null, r.decision_reason]);
      const num = header.map((_, i) => i === 13 || i === 14);
      const s1: Sheet = { name: "Registrations", header, body, numeric: num };
      const byReg = new Map(regs.map((r) => [r.id, r]));
      const s2: Sheet = {
        name: "Products", header: ["Registration ID", t("ชื่อโครงการ", "Project"), "SKU", t("สินค้า", "Product"), t("แบรนด์", "Brand"), t("จำนวน", "Qty"), "W/unit", "kWp"],
        body: items.map((i) => [byReg.get(i.registration_id!)?.reg_no ?? null, byReg.get(i.registration_id!)?.project_name ?? null, i.sku, i.product_name, i.brand, Number(i.qty), Number(i.watt_per_unit), Number(i.kwp ?? 0)]),
        numeric: [false, false, false, false, false, true, true, true],
      };
      const fn = `TOR_${from}_${to}`;
      if (kind === "xlsx") await exportXlsx(`${fn}.xlsx`, [s1, s2]); else exportCsv(`${fn}.csv`, s1);
      setMsg(t(`ส่งออก ${regs.length} รายการแล้ว`, `Exported ${regs.length} rows`));
    } catch (x) { setMsg(errText(x)); }
    setBusy(false);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-600">{t("ส่งตั้งแต่", "From")}<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs text-slate-600">{t("ถึง", "To")}<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="text-xs text-slate-600">{t("สถานะ", "Status")}
          <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t("ทั้งหมด", "All")}</option>{(["in_progress", "approved", "rejected"] as TorStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s][lang === "en" ? 1 : 0]}</option>)}</Select>
        </label>
        <Button onClick={() => exp("xlsx")} loading={busy}>Excel (.xlsx)</Button>
        <Button variant="secondary" onClick={() => exp("csv")} disabled={busy}>CSV</Button>
      </div>
      {summary && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[[t("รายการ", "Registrations"), summary.n.toLocaleString()], [t("kWp รวม", "Total kWp"), fmtKwp(summary.kwp)], ...(["in_progress", "approved", "rejected"] as TorStatus[]).map((s) => [STATUS_LABEL[s][lang === "en" ? 1 : 0], String(summary.by[s] ?? 0)])].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"><p className="text-xs text-slate-500">{k}</p><p className="mt-1 text-xl font-bold text-navy-900">{v}</p></div>
          ))}
        </div>
      )}
      {msg && <Alert tone="navy">{msg}</Alert>}
      <p className="text-xs text-slate-500">{t("วันเวลาทั้งหมดเป็นเวลาไทย (Asia/Bangkok) · Excel มี 2 ชีต: รายการลงทะเบียน และสินค้า", "All times are Bangkok time · the Excel file has two sheets: registrations and products")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Activity Logs: every status change / edit / approval + e-mail log with retry
// ---------------------------------------------------------------------------
export function LogsTab({ onOpen }: { onOpen: (id: string) => void }) {
  const { t, lang } = useT();
  const [view, setView] = useState<"events" | "email">("events");
  const [page, setPage] = useState(0);
  const [action, setAction] = useState("");
  const [rows, setRows] = useState<(TorEvent & { reg_no?: string })[] | null>(null);
  const [mail, setMail] = useState<{ id: string; event_id: number; to_email: string; audience: string; status: string; attempts: number; error: string | null; sent_at: string | null; updated_at: string }[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (view === "events") {
      setRows(null);
      let q = supabase.from("tor_events").select("*").order("created_at", { ascending: false }).range(page * 50, page * 50 + 49);
      if (action) q = q.eq("action", action);
      q.then(async ({ data }) => {
        const list = (data ?? []) as (TorEvent & { reg_no?: string })[];
        const ids = [...new Set(list.map((e) => e.registration_id))];
        if (ids.length) {
          const { data: regs } = await supabase.from("tor_registrations").select("id, reg_no").in("id", ids);
          const by = new Map(((regs ?? []) as { id: string; reg_no: string | null }[]).map((r) => [r.id, r.reg_no ?? "-"]));
          list.forEach((e) => { e.reg_no = by.get(e.registration_id); });
        }
        setNames(await loadNames(list.map((e) => e.actor_id)));
        setRows(list);
      });
    } else {
      setMail(null);
      supabase.from("tor_email_log").select("*").order("updated_at", { ascending: false }).range(page * 50, page * 50 + 49).then(({ data }) => setMail((data ?? []) as NonNullable<typeof mail>));
    }
  }, [view, page, action, tick]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select className="!w-auto" value={view} onChange={(e) => { setView(e.target.value as "events"); setPage(0); }}>
          <option value="events">{t("ประวัติการเปลี่ยนสถานะ / แก้ไข / อนุมัติ", "Status changes, edits, approvals")}</option>
          <option value="email">{t("บันทึกการส่งอีเมล", "E-mail log")}</option>
        </Select>
        {view === "events" && (
          <Select className="!w-auto" value={action} onChange={(e) => { setAction(e.target.value); setPage(0); }}>
            <option value="">{t("ทุกกิจกรรม", "All actions")}</option>
            {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v[lang === "en" ? 1 : 0]}</option>)}
          </Select>
        )}
        <span className="ml-auto flex items-center gap-2 text-sm">
          <Button variant="secondary" className="!px-3 !py-1.5" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</Button>{page + 1}
          <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setPage(page + 1)} disabled={(view === "events" ? rows?.length ?? 0 : mail?.length ?? 0) < 50}>›</Button>
        </span>
      </div>
      {view === "events" ? (rows === null ? <Loading /> : !rows.length ? <Empty>{t("ไม่มีรายการ", "Nothing here")}</Empty> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-2">{t("เวลา", "Time")}</th><th className="px-3 py-2">Registration</th><th className="px-3 py-2">{t("กิจกรรม", "Action")}</th><th className="px-3 py-2">{t("ขั้นตอน", "Stage")}</th><th className="px-3 py-2">{t("โดย", "By")}</th><th className="px-3 py-2">{t("รายละเอียด", "Details")}</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((e) => (
                <tr key={e.id} className="cursor-pointer align-top hover:bg-slate-50" onClick={() => onOpen(e.registration_id)}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtBkk(e.created_at, lang)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{e.reg_no}</td>
                  <td className="px-3 py-2">{ACTION_LABEL[e.action]?.[lang === "en" ? 1 : 0] ?? e.action}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{e.from_stage || e.to_stage ? `${e.from_stage ?? "-"} → ${e.to_stage ?? "-"}` : ""}</td>
                  <td className="px-3 py-2 text-xs">{(e.actor_id && names.get(e.actor_id)) || (e.actor_id ? "-" : t("ระบบ", "System"))}</td>
                  <td className="max-w-[24rem] px-3 py-2 text-xs text-slate-600">{e.note}{e.changes && Object.keys(e.changes).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )) : (mail === null ? <Loading /> : !mail.length ? <Empty>{t("ยังไม่มีการส่งอีเมล", "No e-mails yet")}</Empty> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="px-3 py-2">{t("เวลา", "Time")}</th><th className="px-3 py-2">{t("ผู้รับ", "To")}</th><th className="px-3 py-2">{t("ผล", "Result")}</th><th className="px-3 py-2">{t("ครั้งที่", "Attempts")}</th><th className="px-3 py-2">Error</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {mail.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtBkk(m.sent_at ?? m.updated_at, lang)}</td>
                  <td className="px-3 py-2 text-xs">{m.to_email} <Badge>{m.audience}</Badge></td>
                  <td className="px-3 py-2"><Badge tone={m.status === "sent" ? "green" : "red"}>{m.status}</Badge></td>
                  <td className="px-3 py-2 text-xs">{m.attempts}</td>
                  <td className="max-w-[20rem] truncate px-3 py-2 text-xs text-red-700">{m.error}</td>
                  <td className="px-3 py-2">{m.status === "failed" && <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={async () => { await supabase.rpc("tor_email_retry", { p_log: m.id }); setTick((n) => n + 1); }}>{t("ส่งใหม่", "Retry")}</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <p className="text-xs text-slate-500">{t("ทุกการแก้ไขตาราง TOR ถูกเก็บใน Log การใช้งาน (audit_logs) ของระบบด้วย · อีเมลที่ส่งไม่สำเร็จจะลองใหม่อัตโนมัติสูงสุด 5 ครั้ง", "Every change to TOR tables is also kept in the system audit log · failed e-mails retry automatically up to 5 times")}</p>
    </div>
  );
}
