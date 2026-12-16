import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Gate } from "../../../../components/AppLayout";
import { Alert, Loading, PageTitle, cx } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { boardCache, boardStatus, duplicateIssueClaims, groupUnits, loadBoard, type BoardStatus, type Claim, type ClaimUnit } from "../../../../lib/claims";
import { errorMessage, supabase } from "../../../../lib/supabase";
import Board from "./Board";
import { ClaimAudit, ClaimDashboard } from "./Insights";
import LegacyLink from "./LegacyLink";
import Queue from "./Queue";
import ClaimSettingsTab from "./Settings";
import RmaReport from "./RmaReport";
import { BoardCtx, type BoardData, type BrandOpt, type StaffOpt } from "./shared";

type Tab = "queue" | "board" | "dashboard" | "audit" | "rma" | "legacy" | "settings";

export default function ClaimsAdmin() {
  const { isStaff, can } = useAuth();
  const canEdit = can("claims");
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "queue";
  const selected = params.get("claim");
  const setTab = (t: Tab) => setParams((p) => { p.set("tab", t); return p; }, { replace: true });
  const openClaim = (id: string | null) => setParams((p) => { p.set("tab", "board"); if (id) p.set("claim", id); else p.delete("claim"); return p; });

  const [claims, setClaims] = useState<Claim[]>(() => boardCache?.claims ?? []);
  const [units, setUnits] = useState<ClaimUnit[]>(() => boardCache?.units ?? []);
  const [staff, setStaff] = useState<StaffOpt[]>([]);
  const [brands, setBrands] = useState<BrandOpt[]>([]);
  const [loading, setLoading] = useState(!boardCache);
  const [err, setErr] = useState("");
  const [loadedAt, setLoadedAt] = useState<Date | null>(() => boardCache?.at ?? null);

  const reload = useCallback(async () => {
    try {
      const b = await loadBoard();
      setClaims(b.claims);
      setUnits(b.units);
      setLoadedAt(new Date());
      setErr("");
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    if (!isStaff) return;
    Promise.all([
      reload(),
      supabase.from("profiles").select("id, full_name, email, role").in("role", ["admin", "staff"]).eq("is_active", true).order("full_name").then(({ data }) => setStaff((data ?? []) as StaffOpt[])),
      supabase.from("brands").select("id, name, slug").order("sort").order("name").then(({ data }) => setBrands((data ?? []) as BrandOpt[])),
    ]).finally(() => setLoading(false));
  }, [isStaff, reload]);
  // new claims from customers show up without a manual refresh: reload when the tab comes back and every 2 minutes
  useEffect(() => {
    if (!isStaff) return;
    const onVisible = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", onVisible);
    const t = window.setInterval(() => { if (document.visibilityState === "visible") reload(); }, 120_000);
    return () => { document.removeEventListener("visibilitychange", onVisible); window.clearInterval(t); };
  }, [isStaff, reload]);

  const value: BoardData = useMemo(() => {
    const unitsBy = groupUnits(units);
    const dup = duplicateIssueClaims(units);
    const statusBy = new Map<string, BoardStatus>(claims.map((c) => [c.id, boardStatus(c, unitsBy.get(c.id) ?? [], dup.has(c.id))]));
    return { claims, units, unitsBy, statusBy, staff, brands, canEdit, reload, loadedAt };
  }, [claims, units, staff, brands, canEdit, reload, loadedAt]);

  const newCount = claims.filter((c) => c.source === "customer" && c.status === "submitted").length;
  // 7 tabs grouped into 4 menus: work queue, claim register, reports, settings (old ?tab= links still work)
  type Group = "queue" | "board" | "reports" | "admin";
  const groupOf: Record<Tab, Group> = { queue: "queue", board: "board", dashboard: "reports", audit: "reports", rma: "reports", legacy: "admin", settings: "admin" };
  const group = groupOf[tab] ?? "queue";
  const groups: { key: Group; label: string; hint: string; count?: number; first: Tab }[] = [
    { key: "queue", label: "งานที่ต้องทำ", hint: "เคลมที่ลูกค้าแจ้งออนไลน์ · รับเรื่อง อัปเดตสถานะ", count: newCount, first: "queue" },
    { key: "board", label: "ทะเบียนเคลม", hint: "ค้นหาเคลมทั้งหมด · ผัง 5 ขั้นตอน · เปิดใบเคลมใหม่", first: "board" },
    { key: "reports", label: "รายงาน", hint: "แดชบอร์ด · รายงานตรวจสอบ · RMA", first: "dashboard" },
    ...(canEdit ? [{ key: "admin" as Group, label: "ตั้งค่า", hint: "ตั้งค่าเคลม · ผูกเคลมเก่ากับลูกค้า", first: "settings" as Tab }] : []),
  ];
  const subTabs: Partial<Record<Group, { key: Tab; label: string }[]>> = {
    reports: [{ key: "dashboard", label: "แดชบอร์ด" }, { key: "audit", label: "รายงานตรวจสอบ" }, { key: "rma", label: "รายงาน RMA" }],
    admin: [{ key: "settings", label: "ตั้งค่าเคลม" }, { key: "legacy", label: "ผูกเคลมเก่ากับลูกค้า" }],
  };

  return (
    <Gate allow={can("claims.view") || can("claims")}>
      <PageTitle title="งานบริการและเคลม" subtitle={canEdit ? "เลือกเมนูด้านล่าง · เริ่มจาก “งานที่ต้องทำ” เพื่อดูเคลมที่รอดำเนินการ" : "ดูเคลมได้ทั้งหมด · อัปเดตสถานะได้เฉพาะเคลมที่คุณรับเรื่อง"} />
      <div className={cx("mb-4 grid gap-2", groups.length === 4 ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-3")} role="tablist">
        {groups.map((g) => (
          <button key={g.key} role="tab" aria-selected={group === g.key} onClick={() => setTab(g.first)}
            className={cx("rounded-xl p-3 text-left ring-1 transition", group === g.key ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-navy-900 ring-slate-200 hover:ring-navy-300")}>
            <span className="flex items-center gap-2 font-semibold">{g.label}{g.count ? <span className="rounded-full bg-sun-500 px-2 text-xs text-navy-950">{g.count}</span> : null}</span>
            <span className={cx("mt-0.5 block text-xs", group === g.key ? "text-white/75" : "text-slate-500")}>{g.hint}</span>
          </button>
        ))}
      </div>
      {subTabs[group] && (
        <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
          {subTabs[group]!.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={cx("-mb-px border-b-2 px-3 py-2 text-sm font-medium", tab === t.key ? "border-navy-700 text-navy-900" : "border-transparent text-slate-500 hover:text-navy-800")}>{t.label}</button>
          ))}
        </div>
      )}
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {loading ? <Loading /> : (
        <BoardCtx.Provider value={value}>
          {tab === "queue" && <Queue onOpenBoard={openClaim} />}
          {tab === "board" && <Board selected={selected} onSelect={openClaim} />}
          {tab === "dashboard" && <ClaimDashboard />}
          {tab === "audit" && <ClaimAudit onOpen={openClaim} />}
          {tab === "rma" && <RmaReport />}
          {tab === "legacy" && canEdit && <LegacyLink />}
          {tab === "settings" && canEdit && <ClaimSettingsTab />}
        </BoardCtx.Provider>
      )}
    </Gate>
  );
}
