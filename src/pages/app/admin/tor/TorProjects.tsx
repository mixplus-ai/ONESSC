import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, ButtonLink, Field, Input, Loading, Modal, PageTitle, Select, Textarea, cx } from "../../../../components/ui";
import { DistrictSelect, LangToggle } from "../../../../components/tor/TorPieces";
import { EditIcon, PlusIcon, TrashIcon } from "../../../../components/icons";
import { useAuth } from "../../../../lib/auth";
import { supabase } from "../../../../lib/supabase";
import { PROVINCES } from "../../../../lib/provinces";
import { errText, fmtBkk, torSimilarity, useT, type TorDocType, type TorProject, type TorStatus } from "../../../../lib/tor";
import { StatusBadge } from "../../../../components/tor/TorPieces";

type Member = { id: string; full_name: string; department: string | null };
type Row = TorProject & { company?: { name: string } | null };
type Req = { id: string; reg_no: string | null; status: TorStatus; project_id: string };
type Draft = Omit<TorProject, "id" | "created_by" | "created_name" | "created_at" | "updated_at">;
const EMPTY: Draft = {
  project_name: "", province: "", district: "", details: "", note: "", coord_company: "", contact_name: "", contact_phone: "",
  sales_member_id: null, company_id: null, doc_type_ids: [], other_docs: [],
};

/** Two projects are the same work when their names match ≥ threshold and they are not in different provinces. */
function sameWork(a: Pick<TorProject, "project_name" | "province">, b: Pick<TorProject, "project_name" | "province">, th: number) {
  if (a.province && b.province && a.province !== b.province) return 0;
  const s = torSimilarity(a.project_name, b.project_name);
  return s >= th ? s : 0;
}

/** Union-find over all projects → groups of possible duplicates (display only, nothing is merged). */
function groupProjects(rows: Row[], th: number) {
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const best = new Map<number, number>();
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const s = sameWork(rows[i], rows[j], th);
      if (!s) continue;
      const a = find(i), b = find(j);
      if (a !== b) parent[b] = a;
      best.set(i, Math.max(best.get(i) ?? 0, s));
      best.set(j, Math.max(best.get(j) ?? 0, s));
    }
  const out = new Map<number, { rows: Row[]; score: number }>();
  rows.forEach((r, i) => {
    const k = find(i);
    const g = out.get(k) ?? { rows: [], score: 0 };
    g.rows.push(r);
    g.score = Math.max(g.score, best.get(i) ?? 0);
    out.set(k, g);
  });
  return [...out.values()];
}

/**
 * "ลงทะเบียนโครงการ": customers register and check their own company's projects (/app/tor-projects);
 * staff view them at /app/admin/tor-projects — Sales see only their customers', TOR Admin / Approver see all (RLS enforces it).
 */
export default function TorProjects({ mode = "staff" }: { mode?: "customer" | "staff" }) {
  const { t, lang } = useT();
  const { can, profile } = useAuth();
  const customer = mode === "customer";
  const linked = profile?.company_status === "approved" && !!profile?.company_id;
  const allowed = customer ? linked : can("tor.lookup") || can("tor.admin") || can("tor.approve");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [coSales, setCoSales] = useState<string | null>(null);
  const [types, setTypes] = useState<TorDocType[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [th, setTh] = useState(0.9);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [prov, setProv] = useState("");
  const [sales, setSales] = useState("");
  const [dupOnly, setDupOnly] = useState(false);
  const [edit, setEdit] = useState<{ id: string | null; d: Draft } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    Promise.all([
      supabase.from("tor_projects").select("*, company:companies(name)").order("created_at", { ascending: false }).limit(5000),
      supabase.from("tor_doc_types").select("*").eq("is_active", true).order("sort"),
      supabase.from("team_members").select("id, full_name, department").order("sort").order("full_name"),
      supabase.from("tor_settings").select("sim_threshold").eq("id", 1).maybeSingle(),
      customer ? supabase.from("tor_registrations").select("id, reg_no, status, project_id").not("project_id", "is", null) : Promise.resolve({ data: [] }),
      customer && profile?.company_id ? supabase.from("companies").select("sales_member_id").eq("id", profile.company_id).maybeSingle() : Promise.resolve({ data: null }),
    ]).then(([p, d, m, s, rq, co]) => {
      if (p.error) setErr(errText(p.error));
      setRows((p.data ?? []) as Row[]);
      setReqs((rq.data ?? []) as Req[]);
      setCoSales((co.data as { sales_member_id: string | null } | null)?.sales_member_id ?? null);
      setTypes(((d.data ?? []) as TorDocType[]).filter((x) => !x.is_other));
      setMembers((m.data ?? []) as Member[]);
      if (s.data?.sim_threshold) setTh(Number(s.data.sim_threshold));
    });
  }, [allowed, tick, customer, profile?.company_id]);

  const memberName = useMemo(() => new Map(members.map((m) => [m.id, m.full_name])), [members]);
  const typeName = useMemo(() => new Map(types.map((x) => [x.id, lang === "en" ? x.name_en || x.name_th : x.name_th])), [types, lang]);
  const groups = useMemo(() => groupProjects(rows ?? [], th), [rows, th]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hit = (r: Row) =>
      (!prov || r.province === prov) && (!sales || r.sales_member_id === sales) &&
      (!s || [r.project_name, r.district, r.province, r.details, r.note, r.coord_company, r.contact_name, r.contact_phone, r.company?.name]
        .some((v) => (v ?? "").toLowerCase().includes(s)));
    return groups.filter((g) => (!dupOnly || g.rows.length > 1) && g.rows.some(hit));
  }, [groups, q, prov, sales, dupOnly]);
  const dupCount = groups.filter((g) => g.rows.length > 1).length;

  if (!profile) return <Loading />;
  if (!allowed) return <Alert tone="amber">{customer
    ? <>{t("ต้องผูกบัญชีกับบริษัทที่อนุมัติแล้วก่อนลงทะเบียนโครงการ", "Link your account to an approved company first")} · <Link className="underline" to="/app/profile">{t("ข้อมูลส่วนตัว", "Profile")}</Link></>
    : "คุณไม่มีสิทธิ์เข้าถึงหน้านี้ หากต้องการใช้งานกรุณาติดต่อ Admin"}</Alert>;
  const canEdit = (r: Row) => customer ? r.company_id === profile.company_id : can("tor.admin");

  async function remove(r: Row) {
    if (!window.confirm(t(`ลบโครงการ "${r.project_name}" ?`, `Delete "${r.project_name}"?`))) return;
    const { error } = await supabase.from("tor_projects").delete().eq("id", r.id);
    if (error) setErr(errText(error)); else setTick((n) => n + 1);
  }

  const row = (r: Row) => (
    <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-semibold text-navy-900">{r.project_name}</p>
        <p className="text-xs text-slate-500">{[r.district, r.province].filter(Boolean).join(" · ") || "-"}</p>
        {r.details && <p className="mt-1 line-clamp-2 text-sm text-slate-700">{r.details}</p>}
        {r.note && <p className="mt-1 text-xs text-amber-700">{t("หมายเหตุ", "Note")}: {r.note}</p>}
        {!customer && r.company?.name && <p className="mt-1 text-xs font-medium text-navy-700">{t("ลูกค้า", "Customer")}: {r.company.name}</p>}
        {customer && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {reqs.filter((q) => q.project_id === r.id).map((q) => (
              <Link key={q.id} to={q.reg_no ? `/app/tor/${q.id}` : `/app/tor/${q.id}/edit`} className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200 hover:ring-navy-300">
                <span className="font-mono">{q.reg_no ?? t("ฉบับร่าง", "Draft")}</span><StatusBadge status={q.status} />
              </Link>
            ))}
            <ButtonLink to={`/app/tor/new?project=${r.id}`} variant="secondary" className="!px-3 !py-1 text-xs">{t("ขอเอกสารรับรองโครงการ", "Request certificate documents")}</ButtonLink>
          </div>
        )}
      </div>
      <div className="min-w-0 basis-56 text-sm">
        <p className="text-xs text-slate-500">{t("บริษัท / ผู้ประสานงาน", "Coordinator")}</p>
        <p className="text-navy-900">{r.coord_company || "-"}</p>
        {(r.contact_name || r.contact_phone) && <p className="text-xs text-slate-600">{[r.contact_name, r.contact_phone].filter(Boolean).join(" · ")}</p>}
      </div>
      <div className="min-w-0 basis-40 text-sm">
        <p className="text-xs text-slate-500">{t("เซลล์ที่ดูแล", "Sales")}</p>
        <p className="text-navy-900">{(r.sales_member_id && memberName.get(r.sales_member_id)) || "-"}</p>
      </div>
      <div className="min-w-0 basis-56 text-sm">
        <p className="text-xs text-slate-500">{t("เอกสารที่ต้องการในการวาง TOR", "Documents for the TOR")}</p>
        <div className="mt-0.5 flex flex-wrap gap-1">
          {[...r.doc_type_ids.map((id) => typeName.get(id)).filter(Boolean) as string[], ...r.other_docs].map((n, i) => <Badge key={i} tone="navy">{n}</Badge>)}
          {!r.doc_type_ids.length && !r.other_docs.length && <span className="text-slate-400">-</span>}
        </div>
      </div>
      <div className="ml-auto flex items-start gap-1 text-right">
        <div className="mr-2 text-xs text-slate-500">
          <p>{fmtBkk(r.created_at, lang)}</p>
          {r.created_name && <p>{t("โดย", "by")} {r.created_name}</p>}
        </div>
        {canEdit(r) && <>
          <button type="button" className="rounded-lg p-2 text-navy-700 hover:bg-navy-50" title={t("แก้ไข", "Edit")} aria-label={t("แก้ไข", "Edit")}
            onClick={() => setEdit({ id: r.id, d: pick(r) })}><EditIcon className="h-4 w-4" /></button>
          <button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")}
            onClick={() => remove(r)}><TrashIcon className="h-4 w-4" /></button>
        </>}
      </div>
    </li>
  );

  return (
    <div className="space-y-4">
      <PageTitle title={t("ลงทะเบียนโครงการ", "Project register")}
        subtitle={customer
          ? t("ลงทะเบียนโครงการของบริษัทคุณ ตรวจสอบโครงการที่ลงไว้ และกดขอเอกสารรับรองโครงการจากโครงการได้เลย", "Register your company's projects, check them, and request certificate documents from a project")
          : t(`โครงการที่ลูกค้าลงทะเบียน${can("tor.admin") || can("tor.approve") ? " (ทุกบริษัท)" : " (เฉพาะลูกค้าที่คุณดูแล)"} · จัดกลุ่มงานซ้ำเมื่อชื่อโครงการตรงกัน ≥ ${Math.round(th * 100)}%`,
              `Projects registered by customers · grouped as duplicates when names match ≥ ${Math.round(th * 100)}%`)}
        actions={<div className="flex items-center gap-2"><LangToggle />
          {customer && <Button variant="sun" onClick={() => setEdit({ id: null, d: { ...EMPTY, sales_member_id: coSales } })}><PlusIcon className="h-4 w-4" />{t("ลงทะเบียนโครงการ", "New project")}</Button>}</div>} />
      {err && <Alert>{err}</Alert>}
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา ชื่อโครงการ / บริษัท / ผู้ประสานงาน", "Search name / company / contact")} />
        <Select className="max-w-[12rem]" value={prov} onChange={(e) => setProv(e.target.value)}>
          <option value="">{t("ทุกจังหวัด", "All provinces")}</option>
          {PROVINCES.map((v) => <option key={v}>{v}</option>)}
        </Select>
        {!customer && <Select className="max-w-[14rem]" value={sales} onChange={(e) => setSales(e.target.value)}>
          <option value="">{t("ทุกเซลล์", "All sales")}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
        </Select>}
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={dupOnly} onChange={(e) => setDupOnly(e.target.checked)} />
          {t("เฉพาะกลุ่มงานซ้ำ", "Duplicate groups only")}{dupCount ? ` (${dupCount})` : ""}
        </label>
      </div>
      {!rows ? <Loading /> : !shown.length ? (
        <p className="rounded-2xl bg-white p-8 text-center text-slate-500 ring-1 ring-slate-200">{rows.length ? t("ไม่พบโครงการตามที่ค้นหา", "No matching projects") : (customer ? t("ยังไม่มีโครงการ กด \"ลงทะเบียนโครงการ\" เพื่อเริ่ม", "No projects yet") : t("ยังไม่มีโครงการที่ลูกค้าลงทะเบียน", "No projects yet"))}</p>
      ) : (
        <div className="space-y-3">
          {shown.map((g) => g.rows.length > 1 ? (
            <section key={g.rows[0].id} className="overflow-hidden rounded-2xl bg-white ring-2 ring-red-300">
              <header className="flex flex-wrap items-center gap-2 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">
                {t(`กลุ่มงานซ้ำ ${g.rows.length} รายการ`, `Duplicate group · ${g.rows.length}`)}
                <span className="font-normal">· {t("ชื่อโครงการตรงกัน", "names match")} {Math.round(g.score * 100)}%</span>
              </header>
              <ul className="divide-y divide-slate-100">{g.rows.map(row)}</ul>
            </section>
          ) : (
            <ul key={g.rows[0].id} className="rounded-2xl bg-white ring-1 ring-slate-200">{row(g.rows[0])}</ul>
          ))}
          <p className="text-sm text-slate-500">{t(`ทั้งหมด ${rows.length} โครงการ`, `${rows.length} projects`)}</p>
        </div>
      )}
      {edit && <ProjectForm customer={customer} init={edit} rows={rows ?? []} th={th} types={types} members={members}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); setTick((n) => n + 1); }} />}
    </div>
  );
}

const pick = (r: Row): Draft => ({
  project_name: r.project_name, province: r.province ?? "", district: r.district ?? "", details: r.details ?? "", note: r.note ?? "",
  coord_company: r.coord_company ?? "", contact_name: r.contact_name ?? "", contact_phone: r.contact_phone ?? "",
  sales_member_id: r.sales_member_id, company_id: r.company_id, doc_type_ids: r.doc_type_ids ?? [], other_docs: r.other_docs ?? [],
});

function ProjectForm({ customer, init, rows, th, types, members, onClose, onSaved }: {
  customer: boolean; init: { id: string | null; d: Draft }; rows: Row[]; th: number; types: TorDocType[]; members: Member[];
  onClose: () => void; onSaved: () => void;
}) {
  const { t } = useT();
  const [d, setD] = useState<Draft>(init.d);
  const [others, setOthers] = useState<string[]>(init.d.other_docs.length ? init.d.other_docs : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const similar = useMemo(() => d.project_name.trim().length < 4 ? [] : rows
    .filter((r) => r.id !== init.id)
    .map((r) => ({ r, s: sameWork(r, { project_name: d.project_name, province: d.province }, th) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5), [d.project_name, d.province, rows, init.id, th]);

  async function save() {
    const name = d.project_name.trim();
    const other = others.map((s) => s.trim()).filter(Boolean);
    if (!name) { setErr(t("กรุณากรอกชื่อโครงการ", "Enter the project name")); return; }
    if (!d.province) { setErr(t("กรุณาเลือกจังหวัด", "Choose the province")); return; }
    if (!d.sales_member_id) { setErr(t("กรุณาเลือกเซลล์ที่ดูแลงาน", "Choose the sales person")); return; }
    if (new Set(other.map((s) => s.toLowerCase())).size !== other.length) { setErr(t("มีรายการเอกสารที่พิมพ์ซ้ำกัน", "A typed document is listed twice")); return; }
    const clean = (s: string | null) => (s ?? "").trim() || null;
    const body = {
      project_name: name, province: clean(d.province), district: clean(d.district), details: clean(d.details), note: clean(d.note),
      coord_company: clean(d.coord_company), contact_name: clean(d.contact_name), contact_phone: clean(d.contact_phone),
      sales_member_id: d.sales_member_id, doc_type_ids: d.doc_type_ids, other_docs: other,
      ...(customer || !init.id ? {} : { company_id: d.company_id }),
    };
    setBusy(true); setErr(null);
    const { error } = init.id
      ? await supabase.from("tor_projects").update(body).eq("id", init.id)
      : await supabase.from("tor_projects").insert(body);
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }

  const toggle = (id: string) => set({ doc_type_ids: d.doc_type_ids.includes(id) ? d.doc_type_ids.filter((x) => x !== id) : [...d.doc_type_ids, id] });
  return (
    <Modal open onClose={onClose} wide title={init.id ? t("แก้ไขโครงการ", "Edit project") : t("ลงทะเบียนโครงการ", "New project")}
      footer={<div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("ยกเลิก", "Cancel")}</Button>
        <Button loading={busy} onClick={save}>{t("บันทึก", "Save")}</Button>
      </div>}>
      <div className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label={t("ชื่อโครงการ", "Project name")} required>
          <Input value={d.project_name} maxLength={300} onChange={(e) => set({ project_name: e.target.value })} placeholder={t("เช่น โครงการติดตั้งระบบโซลาร์เซลล์ อบต.…", "e.g. Solar rooftop for …")} />
        </Field>
        {similar.length > 0 && (
          <Alert tone="amber">
            <p className="font-semibold">{t("อาจซ้ำกับโครงการที่ลงทะเบียนไว้แล้ว (จะถูกจัดอยู่กลุ่มเดียวกัน)", "May duplicate existing projects (will be grouped together)")}</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {similar.map(({ r, s }) => <li key={r.id}>{r.project_name} · {[r.district, r.province].filter(Boolean).join(" ")} · {t("ตรงกัน", "match")} {Math.round(s * 100)}%{r.created_name ? ` · ${r.created_name}` : ""}</li>)}
            </ul>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("จังหวัด", "Province")} required>
            <Select value={d.province ?? ""} onChange={(e) => set({ province: e.target.value, district: "" })}>
              <option value="">{t("— เลือกจังหวัด —", "— Choose province —")}</option>
              {PROVINCES.map((v) => <option key={v}>{v}</option>)}
            </Select>
          </Field>
          <Field label={t("อำเภอ / เขต", "District")}>
            <DistrictSelect province={d.province} value={d.district} onChange={(v) => set({ district: v })} />
          </Field>
        </div>
        <Field label={t("รายละเอียด", "Details")}>
          <Textarea rows={3} maxLength={5000} value={d.details ?? ""} onChange={(e) => set({ details: e.target.value })} placeholder={t("ขนาดระบบ หน่วยงาน งบประมาณ ช่วงเวลา ฯลฯ", "Size, agency, budget, timing …")} />
        </Field>
        <Field label={t("หมายเหตุ", "Note")}>
          <Textarea rows={2} maxLength={2000} value={d.note ?? ""} onChange={(e) => set({ note: e.target.value })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("บริษัทผู้ประสานงาน", "Coordinating company")}>
            <Input value={d.coord_company ?? ""} maxLength={300} onChange={(e) => set({ coord_company: e.target.value })} />
          </Field>
          <Field label={t("บุคคลประสานงาน", "Contact person")} >
            <Input value={d.contact_name ?? ""} maxLength={200} onChange={(e) => set({ contact_name: e.target.value })} />
          </Field>
          <Field label={t("เบอร์โทร / ไลน์", "Phone / LINE")}>
            <Input value={d.contact_phone ?? ""} maxLength={100} onChange={(e) => set({ contact_phone: e.target.value })} />
          </Field>
        </div>
        <Field label={t("เซลล์ที่ดูแลงาน", "Sales in charge")} required>
          <Select value={d.sales_member_id ?? ""} onChange={(e) => set({ sales_member_id: e.target.value || null })}>
            <option value="">{t("— เลือกเซลล์ —", "— Choose sales —")}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
          </Select>
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-navy-900">{t("เอกสารที่ต้องการในการวาง TOR", "Documents needed for the TOR")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {types.map((x) => (
              <label key={x.id} className={cx("flex items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1", d.doc_type_ids.includes(x.id) ? "bg-navy-50 ring-navy-300" : "ring-slate-200")}>
                <input type="checkbox" checked={d.doc_type_ids.includes(x.id)} onChange={() => toggle(x.id)} />
                {x.name_th}
              </label>
            ))}
          </div>
          {others.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input value={s} maxLength={200} placeholder={t("พิมพ์ชื่อเอกสาร", "Type the document name")}
                onChange={(e) => setOthers(others.map((x, j) => (j === i ? e.target.value : x)))} />
              <button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label={t("ลบรายการ", "Remove")}
                onClick={() => setOthers(others.filter((_, j) => j !== i))}><TrashIcon className="h-4 w-4" /></button>
            </div>
          ))}
          <Button variant="secondary" type="button" onClick={() => setOthers([...others, ""])}><PlusIcon className="h-4 w-4" />{t("เพิ่มรายการ", "Add item")}</Button>
        </fieldset>
      </div>
    </Modal>
  );
}

