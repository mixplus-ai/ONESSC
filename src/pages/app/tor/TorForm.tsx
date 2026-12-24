import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Button, ButtonLink, Card, Field, Input, Loading, PageTitle, Select, Textarea, cx } from "../../../components/ui";
import { Stepper } from "../../../components/Stepper";
import { DistrictSelect, FileList, InfoGrid, ItemsTable, LangToggle } from "../../../components/tor/TorPieces";
import { CheckCircleIcon, PlusIcon, TrashIcon } from "../../../components/icons";
import { useAuth } from "../../../lib/auth";
import { supabase } from "../../../lib/supabase";
import { PROVINCES } from "../../../lib/provinces";
import {
  MAX_FILE_MB, errText, withdrawTor, fmtKwp, guessWatt, libraryMatches, loadLibrary, loadPickVariants, removeTorFile, uploadTorFile, useT, variantLabel,
  type PickVariant, type TorLibItem, type TorMyProject, type TorDocType, type TorFile, type TorItem, type TorRegistration, type TorSettings,
  isEditDoc,
} from "../../../lib/tor";

type Project = Pick<TorRegistration, "project_name" | "project_no" | "egp_no" | "tor_no" | "agency" | "province" | "district" | "subdistrict" | "project_size_kwp" | "details">;
const EMPTY: Project = { project_name: "", project_no: "", egp_no: "", tor_no: "", agency: "", province: "", district: "", subdistrict: "", project_size_kwp: null, details: "" };
interface DocPick { on: boolean; other_text: string }
interface SalesOption { id: string; full_name: string; position: string | null; phone: string | null; department: string }

/** Customer: 5-step TOR project registration (draft is saved at each step; submit is done by the server). */
export default function TorForm() {
  const { t, lang } = useT();
  const { profile } = useAuth();
  const nav = useNavigate();
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const step = Math.min(4, Math.max(0, Number(sp.get("step") ?? 0) || 0));
  const setStep = (n: number) => setSp((p) => { const q = new URLSearchParams(p); q.set("step", String(n)); return q; }, { replace: true });
  const token = useRef<string>(crypto.randomUUID());

  const [loading, setLoading] = useState(true);
  const [reg, setReg] = useState<TorRegistration | null>(null);
  const [company, setCompany] = useState<{ name: string; tax_id: string; address: string | null; branch: string | null; sales_member_id: string | null; co_sales_member_ids: string[] | null } | null>(null);
  const [salesList, setSalesList] = useState<SalesOption[]>([]);
  const [salesId, setSalesId] = useState("");
  const [settings, setSettings] = useState<TorSettings | null>(null);
  const [p, setP] = useState<Project>(EMPTY);
  const [items, setItems] = useState<TorItem[]>([]);
  const [types, setTypes] = useState<TorDocType[]>([]);
  const [docs, setDocs] = useState<Record<string, DocPick>>({});
  const [customs, setCustoms] = useState<string[]>([]);   // documents the customer types in ("+ เพิ่มรายการ"); staff upload them
  const [lib, setLib] = useState<TorLibItem[]>([]);         // document library: customers tick what they need (owner, 24 Dec)
  const [libPicks, setLibPicks] = useState<string[]>([]);
  const [libQ, setLibQ] = useState("");
  const [docNote, setDocNote] = useState("");
  const [files, setFiles] = useState<TorFile[]>([]);
  const [variants, setVariants] = useState<PickVariant[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ reg_no: string } | null>(null);
  const [agree, setAgree] = useState(false);
  const [myProjects, setMyProjects] = useState<TorMyProject[]>([]);   // projects staff registered for this company
  const [projectId, setProjectId] = useState("");

  const linked = profile?.company_status === "approved" && !!profile.company_id;

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [{ data: st }, { data: dt }, co, { data: tm }] = await Promise.all([
        supabase.from("tor_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("tor_doc_types").select("*").eq("is_active", true).order("sort"),
        profile?.company_id ? supabase.from("companies").select("name, tax_id, address, branch, sales_member_id, co_sales_member_ids").eq("id", profile.company_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("team_members").select("id, full_name, position, phone, department").order("sort").order("full_name"),
      ]);
      supabase.rpc("tor_my_projects").then(({ data }) => setMyProjects((data ?? []) as TorMyProject[]));
      loadLibrary().then(setLib);
      setSettings(st as TorSettings | null);
      setTypes((dt ?? []) as TorDocType[]);
      const coRow = co.data as typeof company;
      setCompany(coRow);
      setSalesList((tm ?? []) as SalesOption[]);
      if (coRow?.sales_member_id) setSalesId(coRow.sales_member_id);
      if (id) {
        const [{ data: r }, { data: it }, { data: dr }, { data: fl }] = await Promise.all([
          supabase.from("tor_registrations").select("*").eq("id", id).maybeSingle(),
          supabase.from("tor_registration_items").select("*").eq("registration_id", id).order("sort"),
          supabase.from("tor_doc_requests").select("*").eq("registration_id", id),
          supabase.from("tor_files").select("*").eq("registration_id", id).order("created_at"),
        ]);
        const rr = r as TorRegistration | null;
        if (rr && rr.status !== "draft") { nav(`/app/tor/${rr.id}`, { replace: true }); return; }
        setReg(rr);
        if (rr) {
          setP({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (rr as unknown as Record<string, unknown>)[k] ?? (k === "project_size_kwp" ? null : "")])) } as Project);
          setDocNote(rr.doc_note ?? "");
          if (rr.sales_member_id) setSalesId(rr.sales_member_id);
          setProjectId(rr.project_id ?? "");
        }
        setItems((it ?? []) as TorItem[]);
        const drs = (dr ?? []) as { doc_type_id: string; other_text: string | null; library_id?: string | null }[];
        setDocs(Object.fromEntries(drs.filter((d) => d.other_text == null).map((d) => [d.doc_type_id, { on: true, other_text: "" }])));
        setLibPicks(drs.filter((d) => d.library_id).map((d) => d.library_id!));
        setCustoms(drs.filter((d) => d.other_text != null && !d.library_id).map((d) => d.other_text ?? ""));
        setFiles((fl ?? []) as TorFile[]);
      }
      setLoading(false);
    })();
  }, [id, profile?.company_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // "ขอเอกสารรับรองโครงการ" from the project register: /app/tor/new?project=<id>
  const wantProject = sp.get("project");
  useEffect(() => {
    if (loading || !wantProject || projectId || !myProjects.some((x) => x.id === wantProject)) return;
    pickProject(wantProject);
    if (step === 0) setSp((q) => { const n = new URLSearchParams(q); n.delete("project"); return n; }, { replace: true });
  }, [loading, wantProject, myProjects]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if ((step === 2 || step === 3) && !variants) loadPickVariants().then(setVariants); }, [step, variants]);
  useEffect(() => { window.scrollTo({ top: 0 }); setErr(null); }, [step]);

  const salesGroups = useMemo(() => {
    const mineIds = [company?.sales_member_id, ...(company?.co_sales_member_ids ?? [])].filter(Boolean) as string[];
    const mine = mineIds.map((x) => salesList.find((m) => m.id === x)).filter(Boolean) as SalesOption[];
    // a sales picked earlier stays in the list even if it is not in the sales department
    const rest = salesList.filter((m) => !mineIds.includes(m.id) && (m.department === "sales" || m.id === salesId));
    return { mine, rest };
  }, [company, salesList, salesId]);
  const fromRegister = !!projectId;
  function pickProject(v: string) {
    setProjectId(v);
    const x = myProjects.find((m) => m.id === v);
    if (!x) return;
    setP((cur) => ({ ...cur, project_name: x.project_name, province: x.province ?? "", district: x.district ?? "", details: cur.details?.trim() ? cur.details : (x.details ?? "") }));
    if (!salesId && x.sales_member_id) setSalesId(x.sales_member_id);
    // pre-tick the documents staff noted for the TOR (only when nothing is picked yet)
    const nothing = !Object.values(docs).some((d) => d.on) && !customs.some((c) => c.trim()) && !libPicks.length;
    if (nothing) {
      // only the letters: general documents are downloaded from the project itself (owner, 24 Dec)
      const ok = new Set(types.filter((d) => isEditDoc(d)).map((d) => d.id));
      setDocs(Object.fromEntries(x.doc_type_ids.filter((id) => ok.has(id)).map((id) => [id, { on: true, other_text: "" }])));
    }
  }
  const salesName = salesList.find((m) => m.id === salesId)?.full_name ?? reg?.sales_name ?? null;
  const STEPS = [t("ข้อมูลผู้สมัคร", "Applicant"), t("ข้อมูลโครงการ", "Project"), t("สินค้า", "Products"), t("เอกสาร", "Documents"), t("ตรวจสอบและส่ง", "Review & Submit")];
  const totalKwp = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.watt_per_unit) || 0) / 1000, 0);
  const otherType = types.find((d) => d.is_other);
  const pickedDocs = types.filter((d) => !d.is_other && docs[d.id]?.on);
  const libDocs = libPicks.map((x) => lib.find((l) => l.id === x)).filter(Boolean) as TorLibItem[];
  const customDocs = otherType ? customs.map((c) => c.trim()).filter((c) => c && !libDocs.some((l) => l.doc_type_id === otherType.id && l.title === c)) : [];
  // library documents for the products in this request (same product → same brand → general)
  const libFit = useMemo(() => libraryMatches(lib, items.map((i) => ({ product_id: variants?.find((v) => v.id === i.variant_id)?.product_id ?? null, brand: i.brand }))), [lib, items, variants]);
  const typeName = (id: string) => { const d = types.find((x) => x.id === id); return d ? (lang === "en" && d.name_en ? d.name_en : d.name_th) : ""; };

  // ---- validation (the server checks the same again on submit) ----
  const stepErrors = (s: number): string[] => {
    const e: string[] = [];
    if (s === 0) {
      if (!linked) e.push(t("ยังไม่ได้ผูกบัญชีกับบริษัทที่อนุมัติแล้ว", "Account is not linked to an approved company"));
      if (!profile?.full_name?.trim()) e.push(t("กรุณากรอกชื่อ-นามสกุลในข้อมูลส่วนตัว", "Add your full name on your profile"));
      if (!profile?.phone?.trim()) e.push(t("กรุณากรอกเบอร์โทรในข้อมูลส่วนตัว", "Add your phone number on your profile"));
      if (!salesId) e.push(t("กรุณาเลือกเซลล์ที่ดูแล", "Choose your sales contact"));
    }
    if (s === 1) {
      if (!projectId) e.push(t("กรุณาเลือกชื่อโครงการจากโครงการที่ลงทะเบียนไว้", "Choose the project from your registered projects"));
      if (!p.project_no?.trim() && !p.egp_no?.trim()) e.push(t("กรุณากรอกเลขโครงการ หรือเลข e-GP อย่างน้อย 1 ช่อง", "Enter the project no. or the e-GP no."));
      if (!p.agency?.trim()) e.push(t("กรุณากรอกชื่อหน่วยงาน", "Enter the agency"));
      if (!p.province?.trim()) e.push(t("กรุณาเลือกจังหวัด", "Choose the province"));
    }
    if (s === 2) {
      if (!items.length) e.push(t("กรุณาเพิ่มสินค้าอย่างน้อย 1 รายการ", "Add at least one product"));
      if (items.some((i) => !(Number(i.qty) > 0))) e.push(t("จำนวนต้องมากกว่า 0", "Quantity must be more than 0"));
    }
    if (s === 3) {
      if (!pickedDocs.length && !customDocs.length && !libDocs.length) e.push(t("กรุณาเลือกเอกสารที่ต้องการอย่างน้อย 1 รายการ", "Choose at least one document"));
      if (new Set(customDocs).size !== customDocs.length) e.push(t("มีรายการเอกสารที่พิมพ์ซ้ำกัน", "A typed document is listed twice"));
      if (settings?.require_files && !files.some((f) => f.kind === "attachment")) e.push(t("กรุณาแนบเอกสารอย่างน้อย 1 ไฟล์", "Attach at least one file"));
    }
    return e;
  };

  // ---- save the current step to the draft ----
  async function ensureDraft(): Promise<string> {
    if (reg) return reg.id;
    const ins = await supabase.from("tor_registrations").insert({ client_token: token.current, sales_member_id: salesId || null }).select().single();
    let row = ins.data as TorRegistration | null;
    if (ins.error) {
      // double click: the first insert already made the draft
      const again = await supabase.from("tor_registrations").select("*").eq("client_token", token.current).maybeSingle();
      if (!again.data) throw ins.error;
      row = again.data as TorRegistration;
    }
    setReg(row!);
    return row!.id;
  }

  async function saveStep(s: number) {
    const rid = await ensureDraft();
    if (s === 0 && salesId && reg?.sales_member_id !== salesId) {
      const { data, error } = await supabase.from("tor_registrations").update({ sales_member_id: salesId }).eq("id", rid).select().single();
      if (error) throw error;
      setReg(data as TorRegistration);
    }
    if (s === 1) {
      const body = { ...p, project_id: projectId || null, project_size_kwp: p.project_size_kwp === null || (p.project_size_kwp as unknown) === "" ? null : Number(p.project_size_kwp) };
      const { error } = await supabase.from("tor_registrations").update(body).eq("id", rid);
      if (error) throw error;
    }
    if (s === 2) {
      const del = await supabase.from("tor_registration_items").delete().eq("registration_id", rid);
      if (del.error) throw del.error;
      if (items.length) {
        const { data, error } = await supabase.from("tor_registration_items").insert(items.map((i, n) => ({
          registration_id: rid, variant_id: i.variant_id, sku: i.sku, product_name: i.product_name, brand: i.brand, category: i.category,
          qty: Number(i.qty), watt_per_unit: Number(i.watt_per_unit) || 0, sort: n,
        }))).select();
        if (error) throw error;
        setItems((data ?? []) as TorItem[]);
      }
    }
    if (s === 3) {
      const { error: e1 } = await supabase.from("tor_registrations").update({ doc_note: docNote || null }).eq("id", rid);
      if (e1) throw e1;
      const del = await supabase.from("tor_doc_requests").delete().eq("registration_id", rid);
      if (del.error) throw del.error;
      const rows = [
        ...pickedDocs.map((d) => ({ registration_id: rid, doc_type_id: d.id, other_text: null as string | null })),
        ...libDocs.map((l) => ({ registration_id: rid, doc_type_id: l.doc_type_id, other_text: l.title.slice(0, 500), library_id: l.id })),
        ...customDocs.map((c) => ({ registration_id: rid, doc_type_id: otherType!.id, other_text: c.slice(0, 500) })),
      ];
      if (rows.length) {
        const { error } = await supabase.from("tor_doc_requests").insert(rows);
        if (error) throw error;
      }
    }
    return rid;
  }

  async function next() {
    const e = stepErrors(step);
    if (e.length) { setErr(e.join(" · ")); return; }
    setBusy(true); setErr(null);
    try {
      const rid = await saveStep(step);
      if (!id) nav(`/app/tor/${rid}/edit?step=${step + 1}`, { replace: true });
      else setStep(step + 1);
    } catch (x) { setErr(errText(x)); }
    setBusy(false);
  }

  async function submit() {
    const all = [0, 1, 2, 3].flatMap(stepErrors);
    if (all.length) { setErr(all.join(" · ")); return; }
    if (!agree) { setErr(t("กรุณายืนยันว่าข้อมูลถูกต้อง", "Please confirm the information is correct")); return; }
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("tor_submit", { p_id: reg!.id });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setDone({ reg_no: (data as { reg_no: string }).reg_no });
  }

  async function onFiles(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true); setErr(null);
    try {
      const rid = await ensureDraft();
      for (const f of Array.from(list)) { const row = await uploadTorFile(rid, f); setFiles((s) => [...s, row]); }
    } catch (x) { setErr(errText(x)); }
    setBusy(false);
  }

  async function deleteDraft() {
    if (!reg || !confirm(t("ลบฉบับร่างนี้?", "Delete this draft?"))) return;
    setBusy(true);
    try { await withdrawTor(reg.id); nav("/app/tor"); } catch (x) { setErr(errText(x)); setBusy(false); }
  }

  if (loading) return <Loading />;
  if (done) {
    return (
      <div className="mx-auto max-w-xl space-y-4 py-6 text-center">
        <CheckCircleIcon className="mx-auto h-14 w-14 text-emerald-500" />
        <h1 className="text-2xl font-bold text-navy-900">{t("ส่งลงทะเบียนโครงการแล้ว", "Registration submitted")}</h1>
        <p className="text-slate-600">{t("เลขทะเบียนโครงการของคุณ", "Your Registration ID")}</p>
        <p className="font-mono text-2xl font-bold tracking-wide text-navy-900">{done.reg_no}</p>
        <p className="text-sm text-slate-500">{t("สถานะ: กำลังดำเนินการ ระบบส่งอีเมลยืนยันให้คุณแล้ว ทีมงานจะตรวจสอบตามลำดับที่ส่ง และแจ้งผลทางอีเมล", "Status: In Progress. A confirmation e-mail is on its way. We review requests in the order received and will e-mail you the result.")}</p>
        <div className="flex justify-center gap-2 pt-2">
          <ButtonLink to={`/app/tor/${reg!.id}`}>{t("ดูสถานะ", "View status")}</ButtonLink>
          <ButtonLink to="/app/tor" variant="secondary">{t("รายการของฉัน", "My registrations")}</ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageTitle
        title={t("ลงทะเบียนขอเอกสารรับรองโครงการ", "Project certificate document request")}
        subtitle={reg ? t("บันทึกฉบับร่างอัตโนมัติเมื่อกดถัดไป", "Draft is saved each time you press Next") : undefined}
        actions={<><LangToggle /><ButtonLink to="/app/tor" variant="secondary">{t("รายการของฉัน", "My registrations")}</ButtonLink></>}
      />
      <Stepper steps={STEPS} current={step} />
      {settings?.form_notice && step === 0 && <Alert tone="navy">{settings.form_notice}</Alert>}

      <Card>
        {step === 0 && (
          <div className="space-y-5">
            <h2 className="font-semibold text-navy-900">1. {t("ข้อมูลผู้สมัคร (Applicant Information)", "Applicant Information")}</h2>
            <p className="text-sm text-slate-500">{t("ดึงจากบัญชีและบริษัทที่ผูกไว้ หากต้องการแก้ไข กรุณาแก้ที่หน้าข้อมูลส่วนตัว", "Taken from your account and linked company. To change it, edit your profile.")}</p>
            <InfoGrid rows={[
              [t("ชื่อ-นามสกุล", "Full name"), profile?.full_name],
              [t("อีเมล", "E-mail"), profile?.email],
              [t("เบอร์โทร", "Phone"), profile?.phone],
              [t("ตำแหน่ง", "Position"), profile?.position],
              [t("บริษัท", "Company"), company?.name ?? profile?.company_name],
              [t("เลขประจำตัวผู้เสียภาษี", "Tax ID"), company?.tax_id ?? profile?.tax_id],
              [t("ที่อยู่บริษัท", "Company address"), company?.address],
              [t("สาขา", "Branch"), company?.branch],
            ]} />
            <Link to="/app/profile" className="inline-block text-sm font-semibold text-navy-700 hover:underline">{t("แก้ไขข้อมูลส่วนตัว →", "Edit profile →")}</Link>
            <Field required label={t("เซลล์ที่ดูแล", "Sales in charge")}
              hint={t("ระบบเลือกเซลล์ที่ดูแลบริษัทของคุณให้ก่อน เปลี่ยนได้หากโครงการนี้มีเซลล์คนอื่นดูแล", "We pre-select your company's sales. Change it if another sales handles this project.")}>
              <Select value={salesId} onChange={(e) => setSalesId(e.target.value)}>
                <option value="">{t("— เลือกเซลล์ —", "— Choose sales —")}</option>
                {salesGroups.mine.length > 0 && (
                  <optgroup label={t("เซลล์ที่ดูแลบริษัทของคุณ", "Your company's sales")}>
                    {salesGroups.mine.map((m) => <option key={m.id} value={m.id}>{salesLabel(m)}</option>)}
                  </optgroup>
                )}
                <optgroup label={t("เซลล์ทั้งหมด", "All sales")}>
                  {salesGroups.rest.map((m) => <option key={m.id} value={m.id}>{salesLabel(m)}</option>)}
                </optgroup>
              </Select>
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <h2 className="font-semibold text-navy-900">2. {t("ข้อมูลโครงการ (Project Information)", "Project Information")}</h2>
            {myProjects.length === 0 && !fromRegister && (
              <Alert tone="amber">{p.project_name?.trim() ? t(`ฉบับร่างนี้กรอกชื่อโครงการเอง ("${p.project_name}") ตอนนี้ต้องเลือกจากโครงการที่ลงทะเบียนไว้เท่านั้น กรุณาลงทะเบียนโครงการก่อน`, "This draft has a typed project name; please register the project and pick it") : t("ต้องลงทะเบียนโครงการก่อน แล้วจึงเลือกชื่อโครงการที่นี่ (หรือกด \"ขอเอกสารรับรองโครงการ\" จากหน้าลงทะเบียนโครงการ)", "Register the project first, then pick it here.")} <Link className="font-semibold underline" to="/app/tor-projects">{t("ไปที่ลงทะเบียนโครงการ", "Go to project register")}</Link></Alert>
            )}
            <Field label={t("ชื่อโครงการ", "Project name")} required
                hint={<>{t("โครงการที่บริษัทของคุณลงทะเบียนไว้ ระบบจะเติมชื่อโครงการ จังหวัด อำเภอ และเอกสารที่ต้องการให้", "Your company's registered projects; name, location and documents are filled in")} · <Link className="underline" to="/app/tor-projects">{t("ลงทะเบียนโครงการใหม่", "Register a new project")}</Link></>}>
                <Select value={projectId} onChange={(e) => pickProject(e.target.value)}>
                  <option value="" disabled>{myProjects.length ? t("— เลือกโครงการที่ลงทะเบียนไว้ —", "— Choose a registered project —") : t("ยังไม่มีโครงการที่ลงทะเบียน", "No registered project yet")}</option>
                  {myProjects.map((x) => <option key={x.id} value={x.id}>{x.project_name}{x.province ? ` · ${x.province}` : ""}</option>)}
                  {fromRegister && !myProjects.some((x) => x.id === projectId) && <option value={projectId}>{p.project_name}</option>}
                </Select>
              </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("เลขโครงการ", "Project no.")} hint={t("กรอกเลขโครงการ หรือ e-GP อย่างน้อย 1 ช่อง", "Project no. or e-GP no. required")}><Input value={p.project_no ?? ""} maxLength={100} onChange={(e) => setP({ ...p, project_no: e.target.value })} /></Field>
              <Field label={t("เลข e-GP", "e-GP no.")}><Input value={p.egp_no ?? ""} maxLength={100} onChange={(e) => setP({ ...p, egp_no: e.target.value })} /></Field>
              <Field label={t("เลข TOR", "TOR no.")}><Input value={p.tor_no ?? ""} maxLength={100} onChange={(e) => setP({ ...p, tor_no: e.target.value })} /></Field>
            </div>
            <Field label={t("ชื่อหน่วยงาน", "Agency")} required><Input value={p.agency ?? ""} maxLength={300} onChange={(e) => setP({ ...p, agency: e.target.value })} placeholder={t("เช่น องค์การบริหารส่วนตำบล…", "e.g. Subdistrict Administrative Organization …")} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("จังหวัด", "Province")} required>
                <Select value={p.province ?? ""} disabled={fromRegister} onChange={(e) => setP({ ...p, province: e.target.value, district: "", subdistrict: "" })}>
                  <option value="">{t("เลือกจังหวัด", "Choose")}</option>
                  {PROVINCES.map((v) => <option key={v}>{v}</option>)}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field label={t("อำเภอ / เขต", "District")} hint={p.province ? undefined : t("เลือกจังหวัดก่อน รายการอำเภอจะขึ้นตามจังหวัด", "Choose the province first")}>
                  <DistrictSelect province={p.province} value={p.district} onChange={(v) => setP({ ...p, district: v })} />
                </Field>
              </div>
            </div>
            <Field label={t("ขนาดโครงการ (kWp)", "Project size (kWp)")} hint={t("ตาม TOR (ถ้ามี) · กำลังติดตั้งรวมจากรายการสินค้าคำนวณให้ในขั้นถัดไป", "As stated in the TOR · the installed total is calculated from the products in the next step")}>
              <Input type="number" min={0} step="0.001" value={p.project_size_kwp ?? ""} onChange={(e) => setP({ ...p, project_size_kwp: e.target.value === "" ? null : Number(e.target.value) })} />
            </Field>
            <Field label={t("รายละเอียดเพิ่มเติม", "Additional details")}><Textarea value={p.details ?? ""} maxLength={5000} onChange={(e) => setP({ ...p, details: e.target.value })} /></Field>
          </div>
        )}

        {step === 2 && <ProductsStep items={items} setItems={setItems} variants={variants} totalKwp={totalKwp} />}

        {step === 3 && (
          <div className="space-y-5">
            <h2 className="font-semibold text-navy-900">4. {t("ขอเอกสาร (Document Request)", "Document Request")}</h2>
            <Alert tone="navy">{t("ขอได้เฉพาะหนังสือแต่งตั้งตัวแทนจำหน่าย (MAF) และหนังสือรับประกัน ซึ่งดาวน์โหลดได้เมื่อ SPPM อนุมัติ · เอกสารทั่วไป เช่น Datasheet และใบรับรองมาตรฐาน ให้เลือกและดาวน์โหลดได้ทันทีที่หน้า \"ลงทะเบียนโครงการ\"",
              "Only the dealer appointment (MAF) and warranty letters are requested here; they download after SPPM approval. Pick and download general documents (datasheets, certificates) on the Project register page.")}{" "}
              <Link to="/app/tor-projects" className="font-semibold underline">{t("ไปหน้าลงทะเบียนโครงการ", "Open the project register")}</Link></Alert>
            <div className="grid gap-2">
              {/* general types stay visible only on drafts that already ticked them */}
              {types.filter((d) => !d.is_other && (isEditDoc(d) || docs[d.id]?.on)).map((d) => {
                const v = docs[d.id] ?? { on: false, other_text: "" };
                return (
                  <div key={d.id} className={cx("rounded-xl p-3 ring-1", v.on ? "bg-navy-50/50 ring-navy-200" : "ring-slate-200")}>
                    <label className="flex cursor-pointer items-center gap-3 text-sm">
                      <input type="checkbox" className="h-4 w-4" checked={v.on} onChange={(e) => setDocs({ ...docs, [d.id]: { ...v, on: e.target.checked } })} />
                      <span className="font-medium">{lang === "en" && d.name_en ? d.name_en : d.name_th}</span>
                      {lang === "th" && d.name_en && <span className="text-xs text-slate-400">{d.name_en}</span>}
                    </label>
                  </div>
                );
              })}
            </div>
            {lib.length > 0 && libPicks.length > 0 && <LibraryPicker lib={lib} fit={libFit} picks={libPicks} setPicks={setLibPicks} q={libQ} setQ={setLibQ} typeName={typeName} />}
            {otherType && customs.length > 0 && (
              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-700">{lib.length ? t("ไม่พบในรายการด้านบน? พิมพ์ชื่อเอกสารเอง เจ้าหน้าที่จะอัปโหลดให้", "Not in the list above? Type the name; our staff upload it") : t("เอกสารอื่นที่ต้องการ (พิมพ์ชื่อเอกสารเอง เจ้าหน้าที่จะอัปโหลดให้)", "Other documents you need (type the name; our staff upload them)")}</p>
                <div className="grid gap-2">
                  {customs.map((c, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input value={c} maxLength={500} autoFocus={!c} placeholder={t("เช่น หนังสือรับรองผลงานติดตั้ง", "e.g. installation reference letter")}
                        onChange={(e) => setCustoms(customs.map((x, j) => (j === i ? e.target.value : x)))} />
                      <button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label={t("ลบรายการ", "Remove")} title={t("ลบรายการ", "Remove")}
                        onClick={() => setCustoms(customs.filter((_, j) => j !== i))}><TrashIcon className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
                <Button variant="secondary" className="mt-2 !py-1.5 text-sm" onClick={() => setCustoms([...customs, ""])}><PlusIcon className="h-4 w-4" />{t("เพิ่มรายการ", "Add item")}</Button>
              </div>
            )}
            <Field label={t("รายละเอียดเพิ่มเติมเกี่ยวกับเอกสาร", "More about the documents")}><Textarea rows={3} value={docNote} maxLength={2000} onChange={(e) => setDocNote(e.target.value)} placeholder={t("เช่น ต้องการภายในวันที่ / ส่งถึงหน่วยงาน…", "e.g. needed by / addressed to …")} /></Field>
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">{t("แนบเอกสาร (TOR, ประกาศ, แบบ ฯลฯ)", "Attachments (TOR, announcement, drawings …)")}{settings?.require_files && <span className="text-red-500"> *</span>}</p>
              <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 hover:border-navy-300">
                <PlusIcon className="h-6 w-6" />
                {t(`เลือกไฟล์ได้หลายไฟล์ · สูงสุด ${MAX_FILE_MB} MB ต่อไฟล์ · เก็บแบบส่วนตัว`, `Pick several files · up to ${MAX_FILE_MB} MB each · stored privately`)}
                <input type="file" multiple className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.zip" />
              </label>
              <div className="mt-2"><FileList files={files} onRemove={async (f) => { await removeTorFile(f); setFiles((s) => s.filter((x) => x.id !== f.id)); }} /></div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6">
            <h2 className="font-semibold text-navy-900">5. {t("ตรวจสอบและส่ง (Review & Submit)", "Review & Submit")}</h2>
            <ReviewBlock title={t("ผู้สมัคร", "Applicant")} onEdit={() => setStep(0)}>
              <InfoGrid rows={[[t("ชื่อ", "Name"), profile?.full_name], [t("อีเมล / โทร", "E-mail / phone"), `${profile?.email ?? ""} · ${profile?.phone ?? ""}`], [t("บริษัท", "Company"), company?.name], [t("เลขผู้เสียภาษี", "Tax ID"), company?.tax_id], [t("เซลล์ที่ดูแล", "Sales in charge"), salesName]]} />
            </ReviewBlock>
            <ReviewBlock title={t("โครงการ", "Project")} onEdit={() => setStep(1)}>
              <InfoGrid rows={[
                [t("ชื่อโครงการ", "Project name"), p.project_name], [t("หน่วยงาน", "Agency"), p.agency],
                [t("เลขโครงการ", "Project no."), p.project_no], [t("เลข e-GP", "e-GP no."), p.egp_no], [t("เลข TOR", "TOR no."), p.tor_no],
                [t("ที่ตั้ง", "Location"), [p.district, p.province].filter(Boolean).join(" · ")],
                [t("ขนาดโครงการ", "Project size"), p.project_size_kwp != null ? fmtKwp(p.project_size_kwp) : null], [t("รายละเอียด", "Details"), p.details],
              ]} />
            </ReviewBlock>
            <ReviewBlock title={t("สินค้า", "Products")} onEdit={() => setStep(2)}><ItemsTable items={items} /></ReviewBlock>
            <ReviewBlock title={t("เอกสาร", "Documents")} onEdit={() => setStep(3)}>
              <ul className="list-disc pl-5 text-sm">{pickedDocs.map((d) => <li key={d.id}>{lang === "en" && d.name_en ? d.name_en : d.name_th}</li>)}{libDocs.map((l) => <li key={`l-${l.id}`}>{l.title} <span className="text-xs text-slate-500">· {typeName(l.doc_type_id)}</span></li>)}{customDocs.map((c) => <li key={`c-${c}`}>{c}</li>)}</ul>
              {docNote && <p className="mt-2 text-sm text-slate-600">{docNote}</p>}
              <p className="mt-2 text-sm text-slate-500">{t("ไฟล์แนบ", "Attachments")}: {files.length}</p>
            </ReviewBlock>
            <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              {t("ข้าพเจ้ายืนยันว่าข้อมูลถูกต้อง และยินยอมให้บริษัทใช้ข้อมูลนี้เพื่อตรวจสอบและออกเอกสารประกอบโครงการ", "I confirm the information is correct and agree that it is used to review this registration and issue the documents.")}
            </label>
          </div>
        )}

        {err && <div className="mt-5"><Alert>{err}</Alert></div>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
          <div className="flex gap-2">
            {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)} disabled={busy}>{t("ย้อนกลับ", "Back")}</Button>}
            {reg && <Button variant="ghost" className="text-red-600" onClick={deleteDraft} disabled={busy}><TrashIcon className="h-4 w-4" />{t("ลบฉบับร่าง", "Delete draft")}</Button>}
          </div>
          {step < 4
            ? <Button onClick={next} loading={busy} disabled={step === 0 && !linked}>{t("บันทึกและถัดไป", "Save & next")}</Button>
            : <Button variant="sun" onClick={submit} loading={busy}>{t("ส่งลงทะเบียน", "Submit registration")}</Button>}
        </div>
      </Card>
    </div>
  );
}

function ReviewBlock({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <div className="rounded-xl p-4 ring-1 ring-slate-200">
      <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold text-navy-900">{title}</h3><button type="button" onClick={onEdit} className="text-xs font-semibold text-navy-700 hover:underline">{t("แก้ไข", "Edit")}</button></div>
      {children}
    </div>
  );
}

function ProductsStep({ items, setItems, variants, totalKwp }: { items: TorItem[]; setItems: (f: TorItem[]) => void; variants: PickVariant[] | null; totalKwp: number }) {
  const { t } = useT();
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!variants || s.length < 2) return [];
    return variants.filter((v) => `${v.sku} ${variantLabel(v)} ${v.product?.brand?.name ?? ""}`.toLowerCase().includes(s)).slice(0, 12);
  }, [q, variants]);
  const add = (v: PickVariant) => {
    setItems([...items, { variant_id: v.id, sku: v.sku, product_name: variantLabel(v), brand: v.product?.brand?.name ?? null, category: v.product?.category?.name ?? null, qty: 1, watt_per_unit: guessWatt(v) }]);
    setQ("");
  };
  const upd = (n: number, patch: Partial<TorItem>) => setItems(items.map((i, k) => (k === n ? { ...i, ...patch } : i)));
  return (
    <div className="space-y-4">
      <h2 className="font-semibold text-navy-900">3. {t("ข้อมูลสินค้า (Product Information)", "Product Information")}</h2>
      <div className="relative">
        <Field label={t("ค้นหาสินค้าจากรายการสินค้าของบริษัท", "Search the product master")} hint={t("พิมพ์รหัสสินค้า รุ่น หรือแบรนด์ อย่างน้อย 2 ตัวอักษร", "Type a SKU, model or brand (2+ characters)")}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={variants ? "เช่น LR7, SE10K, TCL" : t("กำลังโหลดสินค้า…", "Loading products…")} />
        </Field>
        {!!hits.length && (
          <ul className="absolute inset-x-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
            {hits.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => add(v)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <span className="min-w-0"><span className="block truncate font-medium">{variantLabel(v)}</span><span className="text-xs text-slate-500">{v.product?.brand?.name ?? ""} · {v.sku}</span></span>
                  <PlusIcon className="h-4 w-4 shrink-0 text-navy-600" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!items.length ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{t("ยังไม่มีสินค้า ค้นหาแล้วกดเพื่อเพิ่ม", "No products yet. Search and click to add.")}</p> : (
        <div className="space-y-2">
          {items.map((i, n) => (
            <div key={n} className="grid items-end gap-2 rounded-xl p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_7rem_7rem_6rem_auto]">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{i.product_name}</p><p className="text-xs text-slate-500">{[i.brand, i.sku].filter(Boolean).join(" · ")}</p></div>
              <Field label={t("จำนวน", "Qty")}><Input type="number" min={1} step="1" value={i.qty} onChange={(e) => upd(n, { qty: Number(e.target.value) })} /></Field>
              <Field label={t("W ต่อแผง", "W per panel")}><Input type="number" min={0} step="1" value={i.watt_per_unit} onChange={(e) => upd(n, { watt_per_unit: Number(e.target.value) })} /></Field>
              <div className="pb-2.5 text-right text-sm"><span className="block text-xs text-slate-500">kWp</span>{((Number(i.qty) || 0) * (Number(i.watt_per_unit) || 0) / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 })}</div>
              <button type="button" onClick={() => setItems(items.filter((_, k) => k !== n))} className="mb-1.5 rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label={t("ลบ", "Remove")}><TrashIcon className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between rounded-xl bg-navy-900 px-4 py-3 text-white">
        <span className="text-sm">{t("กำลังติดตั้งรวม (คำนวณจาก W ต่อแผง × จำนวน)", "Total installed capacity (W per panel × qty)")}</span>
        <span className="text-xl font-bold">{fmtKwp(totalKwp)}</span>
      </div>
      <p className="text-xs text-slate-500">{t("แผงโซลาร์: ระบบเติม W ต่อแผงจากรุ่นสินค้าให้ แก้ได้ · อินเวอร์เตอร์และอุปกรณ์อื่นใส่ 0 (ไม่นับใน kWp)", "Panels: W per panel is filled from the model and can be changed · inverters and accessories use 0 (not counted in kWp)")}</p>
    </div>
  );
}

function salesLabel(m: SalesOption) {
  return [m.full_name, m.position, m.phone].filter(Boolean).join(" · ");
}

/** Step 4: documents from the library (staff uploaded them once). Matches for the chosen products first, search for the rest. */
function LibraryPicker({ lib, fit, picks, setPicks, q, setQ, typeName }: {
  lib: TorLibItem[]; fit: { item: TorLibItem; why: "product" | "brand" | "general" }[]; picks: string[]; setPicks: (v: string[]) => void;
  q: string; setQ: (v: string) => void; typeName: (id: string) => string;
}) {
  const { t } = useT();
  const toggle = (id: string, on: boolean) => setPicks(on ? [...picks, id] : picks.filter((x) => x !== id));
  const shown = new Set(fit.map((f) => f.item.id));
  const needle = q.trim().toLowerCase();
  const found = needle.length >= 2
    ? lib.filter((l) => !shown.has(l.id) && `${l.title} ${l.brand?.name ?? ""} ${l.product?.name ?? ""} ${typeName(l.doc_type_id)}`.toLowerCase().includes(needle)).slice(0, 30)
    : [];
  // picked earlier but not in the matches (e.g. products changed): keep them visible so they can be unticked
  const extra = lib.filter((l) => picks.includes(l.id) && !shown.has(l.id) && !found.some((f) => f.id === l.id));
  const row = (l: TorLibItem, tag?: string) => (
    <label key={l.id} className={cx("flex cursor-pointer items-start gap-3 rounded-xl p-3 text-sm ring-1", picks.includes(l.id) ? "bg-navy-50/50 ring-navy-200" : "ring-slate-200")}>
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={picks.includes(l.id)} onChange={(e) => toggle(l.id, e.target.checked)} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-navy-900">{l.title}</span>
        <span className="block text-xs text-slate-500">{[typeName(l.doc_type_id), l.product?.name ?? l.brand?.name].filter(Boolean).join(" · ")}</span>
      </span>
      {tag && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{tag}</span>}
    </label>
  );
  return (
    <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="text-sm font-semibold text-navy-900">{t("เลือกเอกสารจากคลังเอกสาร", "Pick from our document library")}</p>
      <p className="mb-2 text-xs text-slate-500">{t("เอกสารที่ตรงกับสินค้าในคำขอนี้ขึ้นก่อน ติ๊กรายการที่ต้องการได้เลย ไม่ต้องพิมพ์เอง", "Documents for the products in this request come first. Tick what you need, no typing.")}</p>
      <div className="grid gap-2">
        {fit.map((f) => row(f.item, f.why === "product" ? t("ตรงรุ่น", "model") : f.why === "brand" ? t("ตรงแบรนด์", "brand") : undefined))}
        {extra.map((l) => row(l))}
        {!fit.length && !extra.length && <p className="text-xs text-slate-500">{t("ยังไม่มีเอกสารในคลังสำหรับสินค้าที่เลือก ค้นหาด้านล่างหรือพิมพ์ชื่อเอกสารเอง", "Nothing in the library for these products yet. Search below or type the name.")}</p>}
      </div>
      <div className="mt-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาเอกสารอื่นในคลัง เช่น ชื่อรุ่น แบรนด์ มอก.", "Search the library: model, brand, standard…")} />
        {needle.length >= 2 && <div className="mt-2 grid gap-2">{found.length ? found.map((l) => row(l)) : <p className="text-xs text-slate-500">{t("ไม่พบ ลองคำอื่น หรือพิมพ์ชื่อเอกสารเองด้านล่าง", "Nothing found. Try another word or type it below.")}</p>}</div>}
      </div>
    </div>
  );
}
