// Company Entity: one place for the facts about the company. Contact details are the same row the website
// footer / contact page already use (site_settings.company), so nothing is stored twice.
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Loading, Select, Textarea } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { organizationLd, validateJsonLd, type CompanyInfo, type SeoEntity } from "../../../../lib/seo/core";
import { entityCompleteness, loadSeoSettings, saveSetting, siteOrigin } from "../../../../lib/seo/admin";

export function EntityTab() {
  const { can } = useAuth();
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [entity, setEntity] = useState<SeoEntity | null>(null);
  const [siteUrl, setSiteUrl] = useState("");
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loadSeoSettings().then((s) => { setCompany(s.company); setEntity(s.entity); setSiteUrl(s.cfg.site_url || siteOrigin()); }).catch((e) => setMsg({ ok: false, text: errorMessage(e) }));
    supabase.from("product_categories").select("id, name").order("sort").then(({ data }) => setCats((data ?? []) as { id: string; name: string }[]));
  }, []);
  if (!company || !entity) return msg ? <Alert>{msg.text}</Alert> : <Loading />;
  const c = (k: keyof CompanyInfo, v: string) => setCompany({ ...company, [k]: v });
  const e = <K extends keyof SeoEntity>(k: K, v: SeoEntity[K]) => setEntity({ ...entity, [k]: v });
  const done = entityCompleteness(company, entity);
  const ld = organizationLd(company, entity, siteUrl);
  const issues = validateJsonLd([ld]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await saveSetting("company", company);
      await saveSetting("seo_entity", entity);
      setMsg({ ok: true, text: "บันทึกแล้ว Organization Schema อัปเดตอัตโนมัติ (หน้าเว็บจริงอัปเดตภายใน 5 นาที)" });
    } catch (x) { setMsg({ ok: false, text: errorMessage(x) }); }
    setBusy(false);
  };
  const lines = (v: string[]) => v.join("\n");
  const fromLines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
      <fieldset disabled={!can("seo")} className="space-y-5">
        <Card className="space-y-3">
          <h2 className="font-semibold text-navy-900">ชื่อและข้อมูลธุรกิจ</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="ชื่อแบรนด์ (ใช้เป็นชื่อเว็บใน Title)"><Input value={entity.brand_name} onChange={(x) => e("brand_name", x.target.value)} /></Field>
            <Field label="ประเภทธุรกิจ"><Input value={entity.business_type} onChange={(x) => e("business_type", x.target.value)} /></Field>
            <Field label="ชื่อที่แสดงบนเว็บ (ไทย)"><Input value={company.name_th} onChange={(x) => c("name_th", x.target.value)} /></Field>
            <Field label="ชื่อที่แสดงบนเว็บ (อังกฤษ)"><Input value={company.name_en} onChange={(x) => c("name_en", x.target.value)} /></Field>
            <Field label="ชื่อนิติบุคคล (ไทย)"><Input value={company.legal_name_th ?? ""} onChange={(x) => c("legal_name_th", x.target.value)} /></Field>
            <Field label="ชื่อนิติบุคคล (อังกฤษ)"><Input value={company.legal_name_en ?? ""} onChange={(x) => c("legal_name_en", x.target.value)} /></Field>
            <Field label="เลขประจำตัวผู้เสียภาษี"><Input value={company.tax_id ?? ""} onChange={(x) => c("tax_id", x.target.value)} /></Field>
            <Field label="ปีที่ก่อตั้ง (ค.ศ.)"><Input value={entity.founding_year} onChange={(x) => e("founding_year", x.target.value)} placeholder="เช่น 2012" /></Field>
          </div>
          <Field label="คำอธิบายบริษัท (ไทย)" hint="2–4 ประโยค บอกว่าบริษัทคือใคร ขายอะไร ให้ใคร ที่ไหน ใช้ใน Organization Schema, หน้าแรก และ llms.txt"><Textarea rows={4} value={entity.description_th} onChange={(x) => e("description_th", x.target.value)} /></Field>
          <Field label="คำอธิบายบริษัท (อังกฤษ)"><Textarea rows={3} value={entity.description_en} onChange={(x) => e("description_en", x.target.value)} /></Field>
          <Field label="กลุ่มลูกค้า" hint="บรรทัดละ 1 กลุ่ม"><Textarea rows={3} value={lines(entity.customer_groups)} onChange={(x) => e("customer_groups", fromLines(x.target.value))} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="พื้นที่ให้บริการ"><Select value={entity.area_served} onChange={(x) => e("area_served", x.target.value)}><option value="TH">ประเทศไทย</option><option value="">ไม่ระบุ</option></Select></Field>
            <Field label="โลโก้ (URL)" hint="อัปโหลดโลโก้ได้ที่ เนื้อหาเว็บ → ข้อมูลบริษัท"><Input value={company.logo_url ?? ""} onChange={(x) => c("logo_url", x.target.value)} /></Field>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold text-navy-900">ประเภทสินค้าหลัก (3 ประเภท)</h2>
          <p className="text-xs text-slate-500">กำหนดไว้ 3 ประเภทตามนโยบายบริษัท แก้ชื่อ คำอธิบาย และผูกกับหมวดหมู่สินค้าที่มีอยู่ได้ (ไม่สร้างหมวดหมู่ใหม่ซ้ำ)</p>
          {entity.product_types.map((t, i) => (
            <div key={t.key} className="grid gap-2 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2">
              <Field label={`ชื่อ (ไทย) · ${t.name_en}`}><Input value={t.name_th} onChange={(x) => e("product_types", entity.product_types.map((p, j) => (j === i ? { ...p, name_th: x.target.value } : p)))} /></Field>
              <Field label="หมวดหมู่สินค้าที่เกี่ยวข้อง">
                <select multiple className="block h-20 w-full rounded-lg bg-white text-sm ring-1 ring-slate-300" value={t.category_ids} onChange={(x) => e("product_types", entity.product_types.map((p, j) => (j === i ? { ...p, category_ids: [...x.target.selectedOptions].map((o) => o.value) } : p)))}>
                  {cats.map((cc) => <option key={cc.id} value={cc.id}>{cc.name}</option>)}
                </select>
              </Field>
              <div className="sm:col-span-2"><Field label="คำอธิบายสั้น"><Input value={t.description} onChange={(x) => e("product_types", entity.product_types.map((p, j) => (j === i ? { ...p, description: x.target.value } : p)))} /></Field></div>
            </div>
          ))}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold text-navy-900">ที่อยู่ ช่องทางติดต่อ และ Social Media</h2>
          <p className="text-xs text-slate-500">ข้อมูลชุดเดียวกับส่วนท้ายเว็บและหน้าติดต่อเรา แก้ที่นี่แล้วเปลี่ยนทุกที่</p>
          <Field label="ที่อยู่"><Textarea rows={2} value={company.address ?? ""} onChange={(x) => c("address", x.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="โทรศัพท์"><Input value={company.phone ?? ""} onChange={(x) => c("phone", x.target.value)} /></Field>
            <Field label="อีเมล"><Input value={company.email ?? ""} onChange={(x) => c("email", x.target.value)} /></Field>
            <Field label="เวลาทำการ"><Input value={company.office_hours ?? ""} onChange={(x) => c("office_hours", x.target.value)} /></Field>
            <Field label="LINE OA"><Input value={company.line_oa_url ?? ""} onChange={(x) => c("line_oa_url", x.target.value)} /></Field>
            <Field label="Facebook"><Input value={company.facebook_url ?? ""} onChange={(x) => c("facebook_url", x.target.value)} /></Field>
            <Field label="YouTube"><Input value={company.youtube_url ?? ""} onChange={(x) => c("youtube_url", x.target.value)} /></Field>
            <Field label="TikTok"><Input value={company.tiktok_url ?? ""} onChange={(x) => c("tiktok_url", x.target.value)} /></Field>
            <Field label="Instagram"><Input value={company.instagram_url ?? ""} onChange={(x) => c("instagram_url", x.target.value)} /></Field>
          </div>
          <Field label="ลิงก์โปรไฟล์อื่น (sameAs)" hint="บรรทัดละ 1 ลิงก์ เช่น LinkedIn, Google Business Profile, Wikipedia, DBD"><Textarea rows={3} value={lines(entity.same_as)} onChange={(x) => e("same_as", fromLines(x.target.value))} /></Field>
        </Card>
        {msg && <Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert>}
        {can("seo") && <Button onClick={save} loading={busy}>บันทึกข้อมูลบริษัท</Button>}
      </fieldset>

      <div className="space-y-4">
        <Card>
          <h2 className="mb-2 font-semibold text-navy-900">ความครบถ้วน {done.score}%</h2>
          <ul className="space-y-1 text-sm">
            {done.items.map((i) => <li key={i.label} className={i.ok ? "text-emerald-700" : "text-slate-500"}>{i.ok ? "✓" : "○"} {i.label}</li>)}
          </ul>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold text-navy-900">Organization Schema (JSON-LD)</h2>
          {issues.length ? issues.map((i, k) => <p key={k} className="text-xs text-amber-700">! {i.msg}</p>) : <Badge tone="green">ถูกต้อง</Badge>}
          <pre className="mt-2 max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{JSON.stringify(ld, null, 2)}</pre>
          <p className="mt-2 text-xs text-slate-500">สร้างจากข้อมูลที่กรอกเท่านั้น ช่องที่ว่างจะไม่ถูกใส่ใน Schema</p>
        </Card>
      </div>
    </div>
  );
}
