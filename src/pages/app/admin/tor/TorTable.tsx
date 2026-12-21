import { useEffect, useState, type ReactNode } from "react";
import { Badge, Button, Empty, Input, Loading, Select, cx } from "../../../../components/ui";
import { StageBadge, StatusBadge } from "../../../../components/tor/TorPieces";
import { useAuth } from "../../../../lib/auth";
import { PROVINCES } from "../../../../lib/provinces";
import { supabase } from "../../../../lib/supabase";
import { DUP_KIND_LABEL, SPPM_LABEL, STAGE_LABEL, bkkEndIso, bkkStartIso, fmtBkk, fmtKwp, loadNames, useT, type TorRegistration, type TorSppm, type TorStage } from "../../../../lib/tor";

export interface TableProps {
  stages?: TorStage[];          // fixed stage filter (tabs)
  fifo?: boolean;               // queue: oldest first, no other sort
  mineToggle?: boolean;         // review: "only mine"
  sppm?: boolean;               // SPPM card: filter by SPPM result, SPPM column
  noSppm?: boolean;             // Decision card: leave out what already went on to SPPM
  statusFirst?: boolean;        // status column in front
  allowDrafts?: boolean;
  onOpen: (id: string) => void;
  toolbar?: ReactNode;
  reloadKey?: number;
}

const PAGE = 25;
const SORTS: { key: string; th: string; en: string }[] = [
  { key: "submitted_at", th: "วันที่ส่ง", en: "Submitted" },
  { key: "reg_no", th: "เลขทะเบียน", en: "Registration ID" },
  { key: "project_name", th: "ชื่อโครงการ", en: "Project name" },
  { key: "province", th: "จังหวัด", en: "Province" },
  { key: "total_kwp", th: "kWp", en: "kWp" },
  { key: "updated_at", th: "แก้ไขล่าสุด", en: "Updated" },
];

/** Search, filter, sort and paginate registrations on the server (count = exact). */
export function TorTable({ stages, fifo, mineToggle, sppm, noSppm, statusFirst, allowDrafts, onOpen, toolbar, reloadKey }: TableProps) {
  const { t, lang } = useT();
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [qq, setQq] = useState("");
  const [province, setProvince] = useState("");
  const [sales, setSales] = useState("");
  const [salesList, setSalesList] = useState<{ id: string; full_name: string }[]>([]);
  useEffect(() => {
    supabase.from("team_members").select("id, full_name").eq("department", "sales").order("sort").order("full_name")
      .then(({ data }) => setSalesList((data ?? []) as { id: string; full_name: string }[]));
  }, []);
  const [stage, setStage] = useState("");
  const [dupOnly, setDupOnly] = useState(false);
  const [mine, setMine] = useState(false);
  const [sppmF, setSppmF] = useState<TorSppm | "">("");
  const [dups, setDups] = useState<Map<string, { reg_no: string; kind: keyof typeof DUP_KIND_LABEL; score: number }[]>>(new Map());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("submitted_at");
  const [asc, setAsc] = useState(false);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<TorRegistration[] | null>(null);
  const [count, setCount] = useState(0);
  const [names, setNames] = useState<Map<string, string>>(new Map());

  useEffect(() => { const h = setTimeout(() => setQq(q), 300); return () => clearTimeout(h); }, [q]);
  useEffect(() => { setPage(0); }, [qq, province, sales, stage, dupOnly, mine, sppmF, from, to, sort, asc]);

  useEffect(() => {
    let alive = true;
    setRows(null);
    let req = supabase.from("tor_registrations").select("*", { count: "exact" });
    if (stages?.length) req = req.in("stage", stages);
    else if (!allowDrafts) req = req.neq("stage", "draft");
    if (stage) req = req.eq("stage", stage);
    if (province) req = req.eq("province", province);
    if (sales) req = req.eq("sales_member_id", sales);
    if (dupOnly) req = req.eq("dup_flag", true);
    if (mine && profile) req = req.eq("reviewer_id", profile.id);
    if (noSppm) req = req.is("sppm_status", null);
    if (sppm) req = sppmF ? req.eq("sppm_status", sppmF) : req.not("sppm_status", "is", null);
    if (from) req = req.gte("submitted_at", bkkStartIso(from));
    if (to) req = req.lte("submitted_at", bkkEndIso(to));
    const s = qq.trim().replace(/[,()*%\\]/g, " ").trim();
    if (s) req = req.or(["reg_no", "legacy_reg_id", "project_name", "project_no", "egp_no", "tor_no", "agency", "company_name", "sales_name"].map((c) => `${c}.ilike.*${s}*`).join(","));
    if (sppm) req = req.order("sppm_decided_at", { ascending: false, nullsFirst: true });   // not yet approved by SPPM first
    req = fifo ? req.order("submitted_at", { ascending: true }).order("queue_seq", { ascending: true }) : req.order(sort, { ascending: asc, nullsFirst: false });
    req.range(page * PAGE, page * PAGE + PAGE - 1).then(async ({ data, count: c }) => {
      if (!alive) return;
      const list = (data ?? []) as TorRegistration[];
      setRows(list);
      setCount(c ?? 0);
      setNames(await loadNames(list.map((r) => r.reviewer_id)));
      // remark: which registration each row may duplicate (open or confirmed matches)
      const ids = list.filter((r) => r.dup_flag).map((r) => r.id);
      const m = new Map<string, { reg_no: string; kind: keyof typeof DUP_KIND_LABEL; score: number }[]>();
      if (ids.length) {
        const { data: du } = await supabase.from("tor_duplicates").select("registration_id, match_id, kind, score").in("registration_id", ids).neq("status", "not_duplicate").order("score", { ascending: false });
        const dl = (du ?? []) as { registration_id: string; match_id: string; kind: keyof typeof DUP_KIND_LABEL; score: number }[];
        const { data: mr } = dl.length ? await supabase.from("tor_registrations").select("id, reg_no").in("id", [...new Set(dl.map((d) => d.match_id))]) : { data: [] };
        const regNo = new Map(((mr ?? []) as { id: string; reg_no: string | null }[]).map((x) => [x.id, x.reg_no ?? "?"]));
        dl.forEach((d) => { const a = m.get(d.registration_id) ?? []; if (!a.some((x) => x.reg_no === regNo.get(d.match_id))) a.push({ reg_no: regNo.get(d.match_id) ?? "?", kind: d.kind, score: Number(d.score) }); m.set(d.registration_id, a); });
      }
      if (alive) setDups(m);
    });
    return () => { alive = false; };
  }, [qq, province, sales, stage, dupOnly, mine, sppmF, from, to, sort, asc, page, reloadKey, stages?.join(), noSppm, fifo, allowDrafts, profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = Math.max(1, Math.ceil(count / PAGE));
  const statusCell = (r: TorRegistration) => (
    <td className="px-3 py-2">
      <span className="flex flex-wrap gap-1">
        <StageBadge stage={r.stage} />
        {r.stage !== r.status && r.status !== "in_progress" && <StatusBadge status={r.status} />}
        {r.sppm_status && <Badge tone={SPPM_LABEL[r.sppm_status][2]}>{SPPM_LABEL[r.sppm_status][lang === "en" ? 1 : 0]}</Badge>}
        {r.dup_flag && <Badge tone="red">{t("อาจซ้ำ", "Duplicate?")}</Badge>}
      </span>
    </td>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Input className="!w-full sm:!w-72" placeholder={t("ค้นหา เลขทะเบียน / ชื่อ / เลขโครงการ / e-GP / หน่วยงาน / บริษัท / เซลล์", "Search ID / name / project no. / e-GP / agency / company / sales")} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="!w-auto" value={province} onChange={(e) => setProvince(e.target.value)} aria-label={t("จังหวัด", "Province")}>
          <option value="">{t("ทุกจังหวัด", "All provinces")}</option>
          {PROVINCES.map((p) => <option key={p}>{p}</option>)}
        </Select>
        <Select className="!w-auto" value={sales} onChange={(e) => setSales(e.target.value)} aria-label={t("เซลล์ที่ดูแล", "Sales in charge")}>
          <option value="">{t("ทุกเซลล์", "All sales")}</option>
          {salesList.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </Select>
        {sppm && (
          <Select className="!w-auto" value={sppmF} onChange={(e) => setSppmF(e.target.value as TorSppm | "")} aria-label="SPPM">
            <option value="">{t("SPPM ทุกสถานะ", "All SPPM")}</option>
            {(Object.keys(SPPM_LABEL) as TorSppm[]).map((k) => <option key={k} value={k}>{SPPM_LABEL[k][lang === "en" ? 1 : 0]}</option>)}
          </Select>
        )}
        {(!stages || stages.length > 1) && (
          <Select className="!w-auto" value={stage} onChange={(e) => setStage(e.target.value)} aria-label={t("ขั้นตอน", "Stage")}>
            <option value="">{stages ? t("ทุกสถานะในหัวข้อนี้", "Every status here") : t("ทุกขั้นตอน", "All stages")}</option>
            {(stages ?? (Object.keys(STAGE_LABEL) as TorStage[])).filter((k) => allowDrafts || k !== "draft").map((k) => <option key={k} value={k}>{STAGE_LABEL[k][lang === "en" ? 1 : 0]}</option>)}
          </Select>
        )}
        <label className="flex items-center gap-1 text-xs text-slate-600">{t("ส่งตั้งแต่", "From")}<Input type="date" className="!w-auto !py-2" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="flex items-center gap-1 text-xs text-slate-600">{t("ถึง", "To")}<Input type="date" className="!w-auto !py-2" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={dupOnly} onChange={(e) => setDupOnly(e.target.checked)} />{t("เฉพาะที่อาจซ้ำ", "Possible duplicates")}</label>
        {mineToggle && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />{t("เฉพาะที่ฉันรับ", "Only mine")}</label>}
        {!fifo && (
          <span className="flex items-center gap-1">
            <Select className="!w-auto" value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t("เรียงตาม", "Sort by")}>
              {SORTS.map((s) => <option key={s.key} value={s.key}>{t("เรียง: ", "Sort: ")}{lang === "en" ? s.en : s.th}</option>)}
            </Select>
            <Button variant="secondary" className="!px-3" onClick={() => setAsc(!asc)} aria-label={t("สลับลำดับ", "Toggle order")}>{asc ? "↑" : "↓"}</Button>
          </span>
        )}
        <span className="ml-auto flex gap-2">{toolbar}</span>
      </div>
      {fifo && <p className="text-xs text-slate-500">{t("เรียงตามวันเวลาที่ส่ง (FIFO) · คำขอทั้งหมดเข้าคิวกลาง ไม่ส่งตรงถึงเซลล์", "Ordered by submission time (FIFO) · every request goes to the central queue, never straight to a salesperson")}</p>}
      {rows === null ? <Loading /> : !rows.length ? <Empty>{t("ไม่มีรายการ", "Nothing here")}</Empty> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                {fifo && <th className="px-3 py-2">#</th>}
                {statusFirst && <th className="px-3 py-2">{t("สถานะ", "Status")}</th>}
                <th className="px-3 py-2">{t("เลขทะเบียน", "Registration ID")}</th>
                <th className="px-3 py-2">{t("ส่งเมื่อ", "Submitted")}</th>
                <th className="px-3 py-2">{t("โครงการ / หน่วยงาน", "Project / agency")}</th>
                <th className="px-3 py-2">{t("บริษัท / เซลล์", "Company / sales")}</th>
                <th className="px-3 py-2 text-right">kWp</th>
                {!statusFirst && <th className="px-3 py-2">{t("สถานะ", "Status")}</th>}
                <th className="px-3 py-2">{t("ผู้ตรวจ", "Reviewer")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, n) => (
                <tr key={r.id} onClick={() => onOpen(r.id)} className="cursor-pointer hover:bg-slate-50">
                  {fifo && <td className="px-3 py-2 text-slate-400">{page * PAGE + n + 1}</td>}
                  {statusFirst && statusCell(r)}
                  <td className="px-3 py-2 font-mono text-xs">
                    {r.reg_no ?? "-"}
                    {r.legacy_reg_id && <span className="block text-[11px] text-slate-400">{t("เดิม", "Legacy")}: {r.legacy_reg_id}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtBkk(r.legacy_created_at ?? r.submitted_at, lang)}</td>
                  <td className="max-w-[22rem] px-3 py-2">
                    <span className="line-clamp-2 font-medium text-navy-900">{r.project_name ?? "-"}</span>
                    <span className="block truncate text-xs text-slate-500">{[r.agency, r.province].filter(Boolean).join(" · ")}</span>
                    {dups.get(r.id)?.map((d) => (
                      <span key={d.reg_no} className="mt-0.5 block text-xs font-medium text-red-600">
                        ⚠ {t("ซ้ำกับ", "Duplicates")} <span className="font-mono">{d.reg_no}</span> ({DUP_KIND_LABEL[d.kind][lang === "en" ? 1 : 0]}{d.kind === "name" ? ` ${Math.round(d.score * 100)}%` : ""})
                      </span>
                    ))}
                  </td>
                  <td className="max-w-[14rem] truncate px-3 py-2 text-xs">{r.company_name ?? "-"}<span className="block truncate text-slate-500">{r.sales_name ? `${t("เซลล์", "Sales")}: ${r.sales_name}` : ""}</span></td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-xs">{fmtKwp(r.total_kwp)}</td>
                  {!statusFirst && statusCell(r)}
                  <td className="px-3 py-2 text-xs">{(r.reviewer_id && names.get(r.reviewer_id)) || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{t("ทั้งหมด", "Total")} {count.toLocaleString()} {t("รายการ", "rows")}</span>
        <span className="flex items-center gap-2">
          <Button variant="secondary" className="!px-3 !py-1.5" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</Button>
          <span className={cx("tabular-nums")}>{page + 1} / {pages}</span>
          <Button variant="secondary" className="!px-3 !py-1.5" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>›</Button>
        </span>
      </div>
    </div>
  );
}
