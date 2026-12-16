import { useEffect, useMemo, useState } from "react";
import { Gate } from "../../../components/AppLayout";
import { Alert, Badge, Button, Card, Empty, Input, Loading, PageTitle, cx } from "../../../components/ui";
import { useAuth } from "../../../lib/auth";
import { selectAll, useRows } from "../../../lib/content";
import { errorMessage, supabase } from "../../../lib/supabase";
import { Avatar } from "../../../components/Avatar";
import { CARE_ROLE_LABEL, CareTeamPicker } from "../../../components/CareTeam";
import type { Company, Profile, TeamMember } from "../../../lib/types";
import { RankBadge } from "../../../components/catalog";
import type { PriceRank } from "../../../lib/catalog";
import { Select } from "../../../components/ui";
import { SalesScopeNote } from "../../../components/SalesScope";

function PendingList({ onChange }: { onChange: () => void }) {
  const pending = useRows<Profile>(() =>
    supabase.from("profiles").select("*").eq("company_status", "pending").order("updated_at"),
  );
  const taxIds = useMemo(() => [...new Set(pending.rows.map((u) => u.tax_id).filter(Boolean))] as string[], [pending.rows]);
  const companies = useRows<Company>(() => (taxIds.length ? supabase.from("companies").select("*").in("tax_id", taxIds) : Promise.resolve({ data: [], error: null })), [taxIds.join(",")]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function review(u: Profile, approve: boolean) {
    setBusy(u.id);
    setErr("");
    const { error } = await supabase.rpc("review_company_link", { p_user_id: u.id, p_approve: approve });
    setBusy(null);
    if (error) return setErr(errorMessage(error));
    pending.reload();
    companies.reload();
    onChange();
  }

  if (pending.loading) return <Loading />;
  if (!pending.rows.length) return <Empty>ไม่มีคำขอผูกบริษัทที่รออนุมัติ</Empty>;
  return (
    <div className="space-y-3">
      {err && <Alert>{err}</Alert>}
      {pending.rows.map((u) => {
        const existing = companies.rows.find((c) => c.tax_id === u.tax_id);
        const nameDiffers = existing && existing.name.trim() !== (u.company_name ?? "").trim();
        return (
          <Card key={u.id} className="!p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-semibold text-navy-900">{u.company_name}</p>
                <p className="text-sm text-slate-600">เลขผู้เสียภาษี {u.tax_id}</p>
                <p className="mt-1 text-sm text-slate-500">ขอโดย {u.full_name || "-"} · {u.email}{u.phone ? ` · ${u.phone}` : ""}</p>
                {existing ? (
                  <p className={cx("mt-2 text-xs", nameDiffers ? "text-amber-700" : "text-emerald-700")}>
                    มีบริษัทนี้ในระบบแล้ว: “{existing.name}” {nameDiffers && "(ชื่อที่กรอกไม่ตรง ตรวจสอบก่อนอนุมัติ)"}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">บริษัทใหม่ จะถูกสร้างเมื่ออนุมัติ</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button onClick={() => review(u, true)} loading={busy === u.id}>อนุมัติ</Button>
                <Button variant="secondary" onClick={() => review(u, false)} disabled={busy === u.id}>ไม่อนุมัติ</Button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function CarePerson({ role, m, extra = [] }: { role: "sales" | "support"; m: TeamMember | undefined; extra?: TeamMember[] }) {
  const all = [m, ...extra].filter(Boolean) as TeamMember[];
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl bg-slate-50 px-3 py-1.5 ring-1 ring-slate-200" title={all.map((x) => x.full_name).join(", ")}>
      {all.length ? (
        <div className="flex shrink-0 -space-x-2">
          {all.slice(0, 3).map((x) => <Avatar key={x.id} url={x.photo_url} name={x.full_name} className="h-8 w-8 text-xs ring-2 ring-slate-50" />)}
        </div>
      ) : <span className="h-8 w-8 shrink-0 rounded-full bg-slate-200" />}
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-sun-600">{CARE_ROLE_LABEL[role]}{all.length > 1 ? ` (${all.length} คน)` : ""}</p>
        <p className={cx("truncate text-sm", all.length ? "font-medium text-navy-900" : "text-slate-400")}>
          {all.length ? all[0].full_name : "ยังไม่กำหนด"}
          {all.length > 1 && <span className="font-normal text-slate-500"> +{all.slice(1).map((x) => x.full_name).join(", ")}</span>}
        </p>
      </div>
    </div>
  );
}

function CompanyRow({ c, members, team, ranks, plus, onSaved }: { c: Company; members: Profile[]; team: Map<string, TeamMember>; ranks: PriceRank[]; plus: boolean; onSaved: () => void }) {
  const rank = ranks.find((r) => r.code === c.price_rank);
  async function setRank(code: string) {
    const { error } = await supabase.rpc("set_company_rank", { p_company_id: c.id, p_rank: code });
    if (error) return setErr(errorMessage(error));
    onSaved();
  }
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(c.name);
  const [phone, setPhone] = useState(c.phone ?? "");
  const [address, setAddress] = useState(c.address ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    const { error } = await supabase.from("companies").update({ name: name.trim(), phone: phone || null, address: address || null }).eq("id", c.id);
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    setEdit(false);
    onSaved();
  }

  return (
    <Card className="!p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">{c.name}{rank && <RankBadge rank={{ ...rank, plus }} />}</p>
          <p className="text-sm text-slate-500">เลขผู้เสียภาษี {c.tax_id}{c.phone ? ` · ${c.phone}` : ""}</p>
        </div>
        <div className="grid min-w-0 flex-1 gap-2 sm:max-w-md sm:grid-cols-2">
          <CarePerson role="sales" m={c.sales_member_id ? team.get(c.sales_member_id) : undefined} extra={(c.co_sales_member_ids ?? []).map((id) => team.get(id)).filter((x): x is TeamMember => !!x)} />
          <CarePerson role="support" m={c.support_member_id ? team.get(c.support_member_id) : undefined} />
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="navy">{members.length} ผู้ใช้</Badge>
          <Button variant="secondary" className="!py-1.5" onClick={() => setEdit((e) => !e)}>{edit ? "ปิด" : "แก้ไข"}</Button>
        </div>
      </div>
      {members.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">สมาชิก: {members.map((m) => m.full_name || m.email).join(", ")}</p>
      )}
      {edit && (
        <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อบริษัท" />
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="เบอร์โทร" />
          <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="ที่อยู่" />
          {err && <div className="sm:col-span-3"><Alert>{err}</Alert></div>}
          <div className="sm:col-span-3"><Button onClick={save} loading={busy}>บันทึก</Button></div>
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-3 sm:col-span-3">
            <p className="text-sm font-semibold text-navy-900">Rank ราคา</p>
            <Select value={c.price_rank ?? ""} onChange={(e) => setRank(e.target.value)} className="!w-56">
              <option value="">ไม่มี Rank (ราคาปกติ)</option>
              {ranks.filter((r) => r.is_active || r.code === c.price_rank).map((r) => <option key={r.code} value={r.code}>Rank {r.name}</option>)}
            </Select>
            <a href={`/app/admin/pricing?company=${c.id}`} className="text-sm font-semibold text-navy-700 hover:underline">ตั้งราคาเฉพาะบริษัท (Rank+)</a>
          </div>
          <div className="border-t border-slate-200 pt-3 sm:col-span-3">
            <p className="mb-2 text-sm font-semibold text-navy-900">ทีมงานที่ดูแล</p>
            <CareTeamPicker company={c} onSaved={onSaved} />
          </div>
        </div>
      )}
    </Card>
  );
}

export default function Companies() {
  const { can } = useAuth();
  const [tab, setTab] = useState<"pending" | "all">("pending");
  const companies = useRows<Company>(() => selectAll((a, b) => supabase.from("companies").select("*").order("name").order("id").range(a, b)));
  const members = useRows<Profile>(() => supabase.from("profiles").select("*").eq("company_status", "approved"));
  const teamRows = useRows<TeamMember>(() => supabase.from("team_members").select("*"));
  const team = useMemo(() => new Map(teamRows.rows.map((m) => [m.id, m])), [teamRows.rows]);
  const ranks = useRows<PriceRank>(() => supabase.from("price_ranks").select("*").order("sort"));
  const own = useRows<{ company_id: string }>(() => supabase.from("company_prices").select("company_id"));
  const plusSet = useMemo(() => new Set(own.rows.map((r) => r.company_id)), [own.rows]);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return companies.rows;
    const names = (c: Company) => [c.sales_member_id, ...(c.co_sales_member_ids ?? [])].map((id) => (id ? team.get(id)?.full_name ?? "" : "")).join(" ").toLowerCase();
    return companies.rows.filter((c) => c.name.toLowerCase().includes(s) || c.tax_id.includes(s) || names(c).includes(s));
  }, [companies.rows, q, team]);
  const [limit, setLimit] = useState(100);
  useEffect(() => setLimit(100), [q]);

  return (
    <Gate allow={can("companies")}>
      <PageTitle title="บริษัทลูกค้า" subtitle="อนุมัติการผูกผู้ใช้กับบริษัทด้วยเลขผู้เสียภาษี และดูรายชื่อบริษัท" />
      <SalesScopeNote pending={tab === "pending"} />
      <div className="mb-5 inline-flex rounded-lg bg-slate-200/60 p-1">
        {(["pending", "all"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("rounded-md px-4 py-1.5 text-sm font-medium", tab === t ? "bg-white text-navy-900 shadow-sm" : "text-slate-600")}>
            {t === "pending" ? "รออนุมัติ" : `บริษัททั้งหมด (${companies.rows.length})`}
          </button>
        ))}
      </div>
      {tab === "pending" ? (
        <PendingList onChange={() => { companies.reload(); members.reload(); }} />
      ) : (
        <>
          <Input placeholder="ค้นหาชื่อบริษัท เลขผู้เสียภาษี หรือชื่อเซลล์" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-sm" />
          {companies.loading ? (
            <Loading />
          ) : shown.length ? (
            <div className="space-y-3">
              {shown.slice(0, limit).map((c) => (
                <CompanyRow key={c.id} c={c} members={members.rows.filter((m) => m.company_id === c.id)} team={team} ranks={ranks.rows} plus={plusSet.has(c.id)} onSaved={companies.reload} />
              ))}
              {shown.length > limit && (
                <div className="flex items-center justify-center gap-3 pt-2 text-sm text-slate-500">
                  แสดง {limit.toLocaleString()} จาก {shown.length.toLocaleString()} บริษัท
                  <Button variant="secondary" onClick={() => setLimit((n) => n + 200)}>แสดงเพิ่ม</Button>
                </div>
              )}
            </div>
          ) : (
            <Empty>ยังไม่มีบริษัท</Empty>
          )}
        </>
      )}
    </Gate>
  );
}
