import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { PROVINCES } from "../../../lib/provinces";
import { UserRankPicker, type PriceAccessRow } from "../../../components/UserRankPicker";
import { CompaniesTable } from "./CompaniesTable";

function PendingList({ onChange }: { onChange: () => void }) {
  const pending = useRows<Profile>(() =>
    supabase.from("profiles").select("*").eq("company_status", "pending").order("updated_at"),
  );
  const taxIds = useMemo(() => [...new Set(pending.rows.map((u) => u.tax_id).filter(Boolean))] as string[], [pending.rows]);
  const companies = useRows<Company>(() => (taxIds.length ? supabase.from("companies").select("*").in("tax_id", taxIds) : Promise.resolve({ data: [], error: null })), [taxIds.join(",")]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  async function review(u: Profile, approve: boolean, openPrices = false) {
    setBusy(u.id);
    setErr("");
    const { error } = await supabase.rpc("review_company_link", { p_user_id: u.id, p_approve: approve });
    const e2 = !error && approve && openPrices ? (await supabase.rpc("set_user_price_access", { p_user_id: u.id, p_open: true })).error : null;
    setBusy(null);
    if (error || e2) return setErr(errorMessage(error ?? e2));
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
                <Button onClick={() => review(u, true)} loading={busy === u.id}>อนุมัติ (ราคาปกติ)</Button>
                {existing && (
                  <Button variant="secondary" onClick={() => review(u, true, true)} disabled={busy === u.id}>อนุมัติ + เปิดราคา Rank</Button>
                )}
                <Button variant="secondary" onClick={() => review(u, false)} disabled={busy === u.id}>ไม่อนุมัติ</Button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function CarePerson({ role, m, extra = [], onClick, open }: { role: "sales" | "support"; m: TeamMember | undefined; extra?: TeamMember[]; onClick?: () => void; open?: boolean }) {
  const all = [m, ...extra].filter(Boolean) as TeamMember[];
  return (
    <button type="button" onClick={onClick} aria-expanded={open}
      className={cx("group flex w-full min-w-0 items-center gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-left ring-1 ring-slate-200 transition hover:bg-white hover:ring-navy-400", open && "bg-white ring-2 ring-navy-500")}
      title={`${all.length ? all.map((x) => x.full_name).join(", ") : "ยังไม่กำหนด"} · กดเพื่อแก้ไข`}>
      {all.length ? (
        <div className="flex shrink-0 -space-x-2">
          {all.slice(0, 3).map((x) => <Avatar key={x.id} url={x.photo_url} name={x.full_name} className="h-8 w-8 text-xs ring-2 ring-slate-50" />)}
        </div>
      ) : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-200 text-base font-bold text-slate-500 group-hover:bg-navy-100 group-hover:text-navy-700">+</span>}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-sun-600">{CARE_ROLE_LABEL[role]}{all.length > 1 ? ` (${all.length} คน)` : ""}</p>
        <p className={cx("truncate text-sm", all.length ? "font-medium text-navy-900" : "text-slate-400")}>
          {all.length ? all[0].full_name : "ยังไม่กำหนด · กดเพื่อเลือก"}
          {all.length > 1 && <span className="font-normal text-slate-500"> +{all.slice(1).map((x) => x.full_name).join(", ")}</span>}
        </p>
      </div>
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-navy-600" aria-hidden><path d="M13.6 3.3a2 2 0 0 1 2.8 2.8l-8.8 8.8-3.6.8.8-3.6 8.8-8.8Z" /></svg>
    </button>
  );
}

const personLabel = (m: TeamMember) => `${m.full_name}${m.position ? ` · ${m.position}` : ""}`;

/** Small panel under a care chip: change the person right away (saves on pick). */
function CareQuickEdit({ role, c, team, salesTeam, supportTeam, onPatch, onClose }: { role: "sales" | "support"; c: Company; team: Map<string, TeamMember>; salesTeam: TeamMember[]; supportTeam: TeamMember[]; onPatch: (c: Company) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.("[data-care-chip]")) onClose(); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [onClose]);
  async function update(patch: Partial<Company>) {
    setBusy(true);
    setMsg("กำลังบันทึก…");
    const { data, error } = await supabase.from("companies").update(patch).eq("id", c.id).select().single();
    setBusy(false);
    if (error) return setMsg(errorMessage(error));
    setMsg("บันทึกแล้ว ✓");
    onPatch(data as Company);
  }
  const co = c.co_sales_member_ids ?? [];
  const opts = (list: TeamMember[], current?: string | null) => {
    const l = current && !list.some((m) => m.id === current) && team.get(current) ? [team.get(current)!, ...list] : list;
    return l.map((m) => <option key={m.id} value={m.id}>{personLabel(m)}</option>);
  };
  return (
    <div ref={ref} className="absolute left-0 right-0 top-full z-30 mt-2 rounded-xl bg-white p-3 shadow-xl ring-1 ring-slate-200 sm:left-auto sm:w-80">
      {role === "sales" ? (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">เซลล์หลัก</span>
            <Select autoFocus value={c.sales_member_id ?? ""} disabled={busy}
              onChange={(e) => update({ sales_member_id: e.target.value || null, co_sales_member_ids: co.filter((x) => x !== e.target.value) })}>
              <option value="">— ยังไม่กำหนด —</option>
              {opts(salesTeam, c.sales_member_id)}
            </Select>
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">เซลล์ร่วมดูแล</span>
            <div className="flex flex-wrap gap-1.5">
              {co.map((id) => {
                const m = team.get(id);
                return (
                  <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 py-0.5 pl-0.5 pr-2 text-xs ring-1 ring-slate-200">
                    <Avatar url={m?.photo_url ?? null} name={m?.full_name ?? "?"} className="h-5 w-5 text-[9px]" />
                    {m?.full_name ?? "ไม่พบในทีมงาน"}
                    <button type="button" disabled={busy} onClick={() => update({ co_sales_member_ids: co.filter((x) => x !== id) })} className="text-slate-400 hover:text-red-600" aria-label="เอาออก">×</button>
                  </span>
                );
              })}
            </div>
            <Select value="" disabled={busy} className="mt-1.5" onChange={(e) => e.target.value && update({ co_sales_member_ids: [...co, e.target.value] })}>
              <option value="">+ เพิ่มเซลล์ร่วมดูแล</option>
              {salesTeam.filter((m) => m.id !== c.sales_member_id && !co.includes(m.id)).map((m) => <option key={m.id} value={m.id}>{personLabel(m)}</option>)}
            </Select>
          </div>
        </div>
      ) : (
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-slate-600">ซัพพอร์ตที่ดูแล</span>
          <Select autoFocus value={c.support_member_id ?? ""} disabled={busy} onChange={(e) => update({ support_member_id: e.target.value || null })}>
            <option value="">— ยังไม่กำหนด —</option>
            {opts(supportTeam, c.support_member_id)}
          </Select>
        </label>
      )}
      <div className="mt-2 flex items-center justify-between">
        <span className={cx("text-xs", msg.startsWith("บันทึกแล้ว") ? "text-emerald-600" : "text-slate-500")}>{msg || "เลือกแล้วบันทึกทันที"}</span>
        <button type="button" onClick={onClose} className="text-xs font-semibold text-navy-700 hover:underline">ปิด</button>
      </div>
    </div>
  );
}

/** Per member: rank prices closed, the company's rank, or a rank of their own (sales picks). */
function MemberPriceAccess({ c, members, accessBy, ranks, plus, onChanged }: { c: Company; members: Profile[]; accessBy: Map<string, PriceAccessRow>; ranks: PriceRank[]; plus: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const customers = members.filter((m) => m.role === "user");
  const closed = customers.filter((m) => accessBy.get(m.id)?.company_id !== c.id).map((m) => m.id);
  async function openAll() {
    setBusy(true);
    setErr("");
    for (const id of closed) {
      const { error } = await supabase.rpc("set_user_price_access", { p_user_id: id, p_open: true });
      if (error) { setErr(errorMessage(error)); break; }
    }
    setBusy(false);
    onChanged();
  }
  return (
    <div className="border-t border-slate-200 pt-3 sm:col-span-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-navy-900">Rank ราคารายคน</p>
        <span className="text-xs text-slate-500">
          ยังไม่เปิด = ราคาปกติ + ข้อความ "ติดต่อเซลล์เพื่อดูราคาพิเศษ" · เลือก Rank แยกแต่ละคนได้ เช่น พนักงาน Gold จัดซื้อ Platinum คนอื่นจะไม่เห็นราคาของกันและกัน
        </span>
        {closed.length > 1 && (
          <Button variant="secondary" className="ml-auto !py-1" loading={busy} onClick={openAll}>เปิดตาม Rank บริษัทให้ทุกคน ({closed.length})</Button>
        )}
      </div>
      {customers.length === 0 ? (
        <p className="text-sm text-slate-500">ยังไม่มีลูกค้าผูกกับบริษัทนี้</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg bg-white ring-1 ring-slate-200">
          {customers.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{m.full_name || m.email}<span className="ml-2 text-xs text-slate-500">{m.email}</span></span>
              <UserRankPicker userId={m.id} company={c} ranks={ranks} hasCompanyPrices={plus} access={accessBy.get(m.id)} onChanged={onChanged} />
            </li>
          ))}
        </ul>
      )}
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
    </div>
  );
}

function CompanyRow({ c, members, team, salesTeam, supportTeam, ranks, plus, accessBy, onAccessChanged, onSaved, onPatch, selected, onToggle }: { c: Company; members: Profile[]; team: Map<string, TeamMember>; salesTeam: TeamMember[]; supportTeam: TeamMember[]; ranks: PriceRank[]; plus: boolean; accessBy: Map<string, PriceAccessRow>; onAccessChanged: () => void; onSaved: () => void; onPatch: (c: Company) => void; selected: boolean; onToggle: () => void }) {
  const [quick, setQuick] = useState<"sales" | "support" | null>(null);
  const closeQuick = useCallback(() => setQuick(null), []);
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
  const [province, setProvince] = useState(c.province ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save() {
    setBusy(true);
    const { error } = await supabase.from("companies").update({ name: name.trim(), phone: phone || null, address: address || null, province: province || null }).eq("id", c.id);
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    setEdit(false);
    onSaved();
  }

  return (
    <Card className={cx("!p-4", selected && "ring-2 ring-navy-400")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <input type="checkbox" checked={selected} onChange={onToggle} className="mt-1.5 h-4 w-4 shrink-0 accent-navy-700" aria-label="เลือกบริษัทนี้" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 font-semibold text-navy-900">{c.name}{rank && <RankBadge rank={{ ...rank, plus }} />}</p>
            <p className="text-sm text-slate-500">เลขผู้เสียภาษี {c.tax_id}{c.phone ? ` · ${c.phone}` : ""}{c.province ? ` · จ.${c.province}` : ""}</p>
          </div>
        </div>
        <div className="grid min-w-0 flex-1 gap-2 sm:max-w-md sm:grid-cols-2">
          {(["sales", "support"] as const).map((role) => (
            <div key={role} className="relative min-w-0" data-care-chip>
              <CarePerson role={role} open={quick === role} onClick={() => setQuick((q) => (q === role ? null : role))}
                m={role === "sales" ? (c.sales_member_id ? team.get(c.sales_member_id) : undefined) : (c.support_member_id ? team.get(c.support_member_id) : undefined)}
                extra={role === "sales" ? (c.co_sales_member_ids ?? []).map((id) => team.get(id)).filter((x): x is TeamMember => !!x) : []} />
              {quick === role && <CareQuickEdit role={role} c={c} team={team} salesTeam={salesTeam} supportTeam={supportTeam} onPatch={onPatch} onClose={closeQuick} />}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="navy">{members.length} ผู้ใช้</Badge>
          <Button variant="secondary" className="!py-1.5" onClick={() => setEdit((e) => !e)}>{edit ? "ปิด" : "แก้ไข"}</Button>
        </div>
      </div>
      {members.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">สมาชิก: {members.map((m) => `${m.full_name || m.email}${m.role === "user" && (rank || plus) ? (accessBy.get(m.id)?.company_id === c.id ? ` ✓${ranks.find((r) => r.code === (accessBy.get(m.id)?.rank_code ?? c.price_rank))?.name ?? "ราคา Rank"}` : " (ราคาปกติ)") : ""}`).join(", ")}</p>
      )}
      {edit && (
        <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-4">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อบริษัท" />
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="เบอร์โทร" />
          <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="ที่อยู่" />
          <Select value={province} onChange={(e) => setProvince(e.target.value)}>
            <option value="">— จังหวัด —</option>
            {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
          {err && <div className="sm:col-span-4"><Alert>{err}</Alert></div>}
          <div className="sm:col-span-4"><Button onClick={save} loading={busy}>บันทึก</Button></div>
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-3 sm:col-span-4">
            <p className="text-sm font-semibold text-navy-900">Rank ราคาของบริษัท</p>
            <Select value={c.price_rank ?? ""} onChange={(e) => setRank(e.target.value)} className="!w-56">
              <option value="">ไม่มี Rank (ราคาปกติ)</option>
              {ranks.filter((r) => r.is_active || r.code === c.price_rank).map((r) => <option key={r.code} value={r.code}>Rank {r.name}</option>)}
            </Select>
            <a href={`/app/admin/pricing?company=${c.id}`} className="text-sm font-semibold text-navy-700 hover:underline">ตั้งราคาเฉพาะบริษัท (Rank+)</a>
          </div>
          <MemberPriceAccess c={c} members={members} accessBy={accessBy} ranks={ranks} plus={plus} onChanged={onAccessChanged} />
          <div className="border-t border-slate-200 pt-3 sm:col-span-4">
            <p className="mb-2 text-sm font-semibold text-navy-900">ทีมงานที่ดูแล</p>
            <CareTeamPicker company={c} onSaved={onSaved} />
          </div>
        </div>
      )}
    </Card>
  );
}

type BulkAction = "sales" | "add_co" | "remove_co" | "support" | "province";
const BULK_LABEL: Record<BulkAction, string> = {
  sales: "ตั้งเซลล์หลัก",
  add_co: "เพิ่มเซลล์ร่วมดูแล",
  remove_co: "เอาเซลล์ร่วมดูแลออก",
  support: "ตั้งซัพพอร์ต",
  province: "ตั้งจังหวัด",
};

/** Sticky bar: apply one change to every selected company. */
function BulkBar({ ids, salesTeam, supportTeam, onDone, canDelete, memberCount, names }: { ids: string[]; salesTeam: TeamMember[]; supportTeam: TeamMember[]; onDone: (deleted?: string[]) => void; canDelete: boolean; memberCount: (id: string) => number; names: (id: string) => string }) {
  const [action, setAction] = useState<BulkAction>("sales");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => setValue(""), [action]);
  const people = action === "support" ? supportTeam : salesTeam;
  const needsValue = action === "add_co" || action === "remove_co";

  async function apply() {
    if (needsValue && !value) return setMsg("เลือกเซลล์ก่อน");
    const patch: Record<string, string> =
      action === "sales" ? { sales_member_id: value } :
      action === "support" ? { support_member_id: value } :
      action === "province" ? { province: value } :
      action === "add_co" ? { add_co_sales: value } : { remove_co_sales: value };
    setBusy(true);
    setMsg("");
    let changed = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const { data, error } = await supabase.rpc("companies_bulk_update", { p_ids: ids.slice(i, i + 500), p_patch: patch });
      if (error) { setBusy(false); return setMsg(errorMessage(error)); }
      changed += (data as number) ?? 0;
    }
    setBusy(false);
    setMsg(`บันทึกแล้ว ${changed.toLocaleString()} บริษัท`);
    onDone();
  }

  async function remove() {
    const withUsers = ids.filter((id) => memberCount(id) > 0);
    const del = ids.filter((id) => memberCount(id) === 0);
    if (!del.length) return setMsg("บริษัทที่เลือกมีผู้ใช้ผูกอยู่ทั้งหมด จึงลบไม่ได้");
    const sample = del.slice(0, 5).map(names).join(", ") + (del.length > 5 ? ` และอีก ${del.length - 5} บริษัท` : "");
    const ok = window.confirm(
      `ลบถาวร ${del.length.toLocaleString()} บริษัท: ${sample}\n\n` +
      "แต้มบริษัทและราคาเฉพาะบริษัทของบริษัทเหล่านี้จะถูกลบไปด้วย และกู้คืนไม่ได้" +
      (withUsers.length ? `\n(ข้าม ${withUsers.length} บริษัทที่มีผู้ใช้ผูกอยู่)` : "") + "\n\nยืนยันลบ?",
    );
    if (!ok) return;
    setBusy(true);
    setMsg("");
    const done: string[] = [];
    for (let i = 0; i < del.length; i += 200) {
      const part = del.slice(i, i + 200);
      const { data, error } = await supabase.from("companies").delete().in("id", part).select("id");
      if (error) { setBusy(false); setMsg(errorMessage(error)); onDone(done); return; }
      done.push(...((data ?? []) as { id: string }[]).map((r) => r.id));
    }
    setBusy(false);
    setMsg(`ลบแล้ว ${done.length.toLocaleString()} บริษัท${withUsers.length ? ` · ข้าม ${withUsers.length} บริษัทที่มีผู้ใช้` : ""}`);
    onDone(done);
  }

  return (
    <div className="sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-navy-900 p-3 text-sm text-white shadow-lg">
      <span className="font-semibold">เลือก {ids.length.toLocaleString()} บริษัท</span>
      <Select value={action} onChange={(e) => setAction(e.target.value as BulkAction)} className="!w-52 !text-slate-900">
        {(Object.keys(BULK_LABEL) as BulkAction[]).map((k) => <option key={k} value={k}>{BULK_LABEL[k]}</option>)}
      </Select>
      {action === "province" ? (
        <Select value={value} onChange={(e) => setValue(e.target.value)} className="!w-52 !text-slate-900">
          <option value="">— ไม่ระบุจังหวัด —</option>
          {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
      ) : (
        <Select value={value} onChange={(e) => setValue(e.target.value)} className="!w-56 !text-slate-900">
          <option value="">{needsValue ? "— เลือกเซลล์ —" : "— ไม่กำหนด (ล้างค่า) —"}</option>
          {people.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </Select>
      )}
      <Button onClick={apply} loading={busy} className="!bg-sun-500 !text-navy-900">ใช้กับที่เลือก</Button>
      {canDelete && <Button variant="secondary" onClick={remove} disabled={busy} className="!bg-red-600 !text-white !ring-0 hover:!bg-red-700">ลบที่เลือก</Button>}
      {msg && <span className="text-white/80">{msg}</span>}
    </div>
  );
}

export default function Companies() {
  const { can, isAdmin } = useAuth();
  const [view, setView] = useState<"cards" | "table">("cards");
  const [tab, setTab] = useState<"pending" | "all">("pending");
  const companies = useRows<Company>(() => selectAll((a, b) => supabase.from("companies").select("*").order("name").order("id").range(a, b)));
  const members = useRows<Profile>(() => selectAll((a, b) => supabase.from("profiles").select("*").eq("company_status", "approved").order("id").range(a, b)));
  const teamRows = useRows<TeamMember>(() => supabase.from("team_members").select("*"));
  const team = useMemo(() => new Map(teamRows.rows.map((m) => [m.id, m])), [teamRows.rows]);
  const memberCount = useMemo(() => {
    const n = new Map<string, number>();
    members.rows.forEach((m) => m.company_id && n.set(m.company_id, (n.get(m.company_id) ?? 0) + 1));
    return n;
  }, [members.rows]);
  const ranks = useRows<PriceRank>(() => supabase.from("price_ranks").select("*").order("sort"));
  const own = useRows<{ company_id: string }>(() => supabase.from("company_prices").select("company_id"));
  const plusSet = useMemo(() => new Set(own.rows.map((r) => r.company_id)), [own.rows]);
  const access = useRows<PriceAccessRow>(() => selectAll((a, b) => supabase.from("user_price_access").select("user_id, company_id, rank_code, company_prices").order("user_id").range(a, b)));
  const accessBy = useMemo(() => new Map(access.rows.map((r) => [r.user_id, r])), [access.rows]);
  const [q, setQ] = useState("");
  const [fSales, setFSales] = useState("");
  const [fSupport, setFSupport] = useState("");
  const [fProv, setFProv] = useState("");
  const NONE = "__none__";
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const names = (c: Company) => [c.sales_member_id, ...(c.co_sales_member_ids ?? [])].map((id) => (id ? team.get(id)?.full_name ?? "" : "")).join(" ").toLowerCase();
    return companies.rows.filter((c) => {
      const sales = [c.sales_member_id, ...(c.co_sales_member_ids ?? [])].filter(Boolean);
      if (fSales && (fSales === NONE ? sales.length > 0 : !sales.includes(fSales))) return false;
      if (fSupport && (fSupport === NONE ? !!c.support_member_id : c.support_member_id !== fSupport)) return false;
      if (fProv && (fProv === NONE ? !!c.province : c.province !== fProv)) return false;
      return !s || c.name.toLowerCase().includes(s) || c.tax_id.includes(s) || names(c).includes(s);
    });
  }, [companies.rows, q, team, fSales, fSupport, fProv]);
  const [limit, setLimit] = useState(100);
  useEffect(() => setLimit(100), [q, fSales, fSupport, fProv]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setSel((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShownSelected = shown.length > 0 && shown.every((c) => sel.has(c.id));
  // people listed: their department, plus anyone already set in that role on some company
  const usedIn = useMemo(() => {
    const sales = new Set<string>(), support = new Set<string>();
    companies.rows.forEach((c) => {
      [c.sales_member_id, ...(c.co_sales_member_ids ?? [])].forEach((id) => id && sales.add(id));
      if (c.support_member_id) support.add(c.support_member_id);
    });
    return { sales, support };
  }, [companies.rows]);
  const byName = (a: TeamMember, b: TeamMember) => a.full_name.localeCompare(b.full_name, "th");
  const salesTeam = useMemo(() => teamRows.rows.filter((m) => m.department === "sales" || usedIn.sales.has(m.id)).sort(byName), [teamRows.rows, usedIn]);
  const supportTeam = useMemo(() => teamRows.rows.filter((m) => m.department !== "sales" || usedIn.support.has(m.id)).sort(byName), [teamRows.rows, usedIn]);
  const usedProv = useMemo(() => {
    const n = new Map<string, number>();
    companies.rows.forEach((c) => c.province && n.set(c.province, (n.get(c.province) ?? 0) + 1));
    return PROVINCES.filter((p) => n.has(p)).map((p) => [p, n.get(p)!] as const);
  }, [companies.rows]);
  const filtered = !!(q || fSales || fSupport || fProv);
  const patchCompany = useCallback((next: Company) => companies.setRows((rows) => rows.map((r) => (r.id === next.id ? next : r))), []); // eslint-disable-line react-hooks/exhaustive-deps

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
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input placeholder="ค้นหาชื่อบริษัท เลขผู้เสียภาษี หรือชื่อเซลล์" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
            <Select value={fSales} onChange={(e) => setFSales(e.target.value)} className="!w-48">
              <option value="">เซลล์: ทั้งหมด</option>
              <option value={NONE}>ยังไม่มีเซลล์</option>
              {salesTeam.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </Select>
            <Select value={fSupport} onChange={(e) => setFSupport(e.target.value)} className="!w-48">
              <option value="">ซัพพอร์ต: ทั้งหมด</option>
              <option value={NONE}>ยังไม่มีซัพพอร์ต</option>
              {supportTeam.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </Select>
            <Select value={fProv} onChange={(e) => setFProv(e.target.value)} className="!w-48">
              <option value="">จังหวัด: ทั้งหมด</option>
              <option value={NONE}>ยังไม่ระบุจังหวัด</option>
              {usedProv.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
            </Select>
            {filtered && <button className="text-sm font-semibold text-navy-700 hover:underline" onClick={() => { setQ(""); setFSales(""); setFSupport(""); setFProv(""); }}>ล้างตัวกรอง</button>}
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={allShownSelected}
                onChange={() => setSel((x) => { const n = new Set(x); shown.forEach((c) => (allShownSelected ? n.delete(c.id) : n.add(c.id))); return n; })} />
              เลือกทั้งหมดที่แสดง ({shown.length.toLocaleString()})
            </label>
            {sel.size > 0 && <button className="font-semibold text-slate-500 hover:underline" onClick={() => setSel(new Set())}>ยกเลิกที่เลือก</button>}
            <div className="ml-auto inline-flex rounded-lg bg-slate-200/60 p-1">
              {(["cards", "table"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={cx("rounded-md px-3 py-1 text-sm font-medium", view === v ? "bg-white text-navy-900 shadow-sm" : "text-slate-600")}>
                  {v === "cards" ? "การ์ด" : "ตาราง (แก้ไขหลายแถว)"}
                </button>
              ))}
            </div>
          </div>
          {sel.size > 0 && (
            <BulkBar ids={[...sel]} salesTeam={salesTeam} supportTeam={supportTeam} canDelete={isAdmin}
              memberCount={(id) => memberCount.get(id) ?? 0} names={(id) => companies.rows.find((c) => c.id === id)?.name ?? id}
              onDone={(deleted) => { if (deleted?.length) setSel((x) => { const n = new Set(x); deleted.forEach((d) => n.delete(d)); return n; }); companies.reload(); }} />
          )}
          {companies.loading ? (
            <Loading />
          ) : shown.length && view === "table" ? (
            <>
              <CompaniesTable rows={shown.slice(0, limit)} team={team} salesTeam={salesTeam} supportTeam={supportTeam} sel={sel} onToggle={toggle}
                onToggleAll={() => setSel((x) => { const n = new Set(x); const page = shown.slice(0, limit); const all = page.every((c) => n.has(c.id)); page.forEach((c) => (all ? n.delete(c.id) : n.add(c.id))); return n; })}
                onSaved={companies.reload} />
              {shown.length > limit && (
                <div className="flex items-center justify-center gap-3 pt-3 text-sm text-slate-500">
                  แสดง {limit.toLocaleString()} จาก {shown.length.toLocaleString()} บริษัท
                  <Button variant="secondary" onClick={() => setLimit((n) => n + 200)}>แสดงเพิ่ม</Button>
                </div>
              )}
            </>
          ) : shown.length ? (
            <div className="space-y-3">
              {shown.slice(0, limit).map((c) => (
                <CompanyRow key={c.id} c={c} members={members.rows.filter((m) => m.company_id === c.id)} team={team} salesTeam={salesTeam} supportTeam={supportTeam} ranks={ranks.rows} plus={plusSet.has(c.id)} accessBy={accessBy} onAccessChanged={access.reload} onSaved={companies.reload} onPatch={patchCompany} selected={sel.has(c.id)} onToggle={() => toggle(c.id)} />
              ))}
              {shown.length > limit && (
                <div className="flex items-center justify-center gap-3 pt-2 text-sm text-slate-500">
                  แสดง {limit.toLocaleString()} จาก {shown.length.toLocaleString()} บริษัท
                  <Button variant="secondary" onClick={() => setLimit((n) => n + 200)}>แสดงเพิ่ม</Button>
                </div>
              )}
            </div>
          ) : (
            <Empty>{filtered ? "ไม่พบบริษัทตามตัวกรอง" : "ยังไม่มีบริษัท"}</Empty>
          )}
        </>
      )}
    </Gate>
  );
}
