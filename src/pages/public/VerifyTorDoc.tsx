import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ShieldIcon } from "../../components/icons";
import { Alert, Loading } from "../../components/ui";
import { supabase } from "../../lib/supabase";

interface Result {
  doc_title: string;
  doc_no: string | null;
  doc_date: string | null;
  project_name: string | null;
  project_no: string | null;
  egp_no: string | null;
  agency: string | null;
  company_name: string | null;
  doc_status: "requested" | "issued" | "cancelled";
  ssc_status: string;
  ssc_at: string | null;
  sppm_status: "pending" | "approved" | "rejected" | null;
  sppm_at: string | null;
  valid: boolean;
}

const thDate = (d: string | null) => d ? new Date(d.length === 10 ? `${d}T00:00:00+07:00` : d).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long", year: "numeric" }) : "-";

/** Public check of a MAF / warranty letter — the QR printed on the letter opens this page. */
export default function VerifyTorDoc() {
  const { token } = useParams();
  const [res, setRes] = useState<Result | null | undefined>(undefined);

  useEffect(() => {
    if (!token || !/^[0-9a-f-]{36}$/i.test(token)) { setRes(null); return; }
    supabase.rpc("tor_verify_doc", { p_token: token }).then(({ data }) => setRes(((data as Result[] | null) ?? [])[0] ?? null));
  }, [token]);

  const step = (ok: boolean, wait: boolean, name: string, at: string | null) => (
    <li className="flex items-start gap-2">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${ok ? "bg-emerald-600" : wait ? "bg-amber-500" : "bg-red-600"}`}>{ok ? "✓" : wait ? "…" : "✕"}</span>
      <span><b>{name}</b> <span className="text-slate-600">{ok ? `อนุมัติแล้ว${at ? ` · ${thDate(at)}` : ""}` : wait ? "รอการอนุมัติ" : "ไม่อนุมัติ"}</span></span>
    </li>
  );

  return (
    <div className="container-x py-12">
      <div className="mx-auto max-w-xl rounded-3xl bg-white p-7 shadow-sm ring-1 ring-slate-200">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-navy-50 text-navy-700"><ShieldIcon className="h-6 w-6" /></span>
        <h1 className="mt-4 text-2xl font-bold text-navy-900">ตรวจสอบเอกสาร</h1>
        <p className="text-sm text-slate-500">หนังสือแต่งตั้งตัวแทนจำหน่าย / หนังสือรับประกันผลิตภัณฑ์และรับรองคุณสมบัติ</p>
        <div className="mt-6">
          {res === undefined && <Loading />}
          {res === null && <Alert>ไม่พบเอกสารนี้ในระบบ เอกสารอาจไม่ใช่ฉบับจริง โปรดติดต่อบริษัท สยาม โซล่า เซลล์ จำกัด</Alert>}
          {res && (
            <>
              <div className={`rounded-2xl p-5 ring-1 ${res.valid ? "bg-emerald-50 ring-emerald-200" : res.doc_status === "cancelled" || res.ssc_status === "rejected" || res.sppm_status === "rejected" ? "bg-red-50 ring-red-200" : "bg-amber-50 ring-amber-200"}`}>
                <p className={`font-semibold ${res.valid ? "text-emerald-700" : res.doc_status === "cancelled" ? "text-red-700" : "text-amber-800"}`}>
                  {res.valid ? "✓ เอกสารถูกต้อง สินค้านี้ผ่านการอนุมัติจาก บริษัท สยาม โซล่า เซลล์ จำกัด และ บริษัท โซลาร์ พีพีเอ็ม จำกัด"
                    : res.doc_status === "cancelled" ? "✕ เอกสารนี้ถูกยกเลิกแล้ว ใช้อ้างอิงไม่ได้"
                    : "เอกสารนี้ยังไม่สมบูรณ์ (ยังไม่ผ่านการอนุมัติครบ หรือยังไม่ออกเอกสาร)"}
                </p>
                <dl className="mt-4 grid grid-cols-[7.5rem_1fr] gap-y-1.5 text-sm">
                  <dt className="text-slate-500">เอกสาร</dt><dd className="font-semibold text-navy-900">{res.doc_title}</dd>
                  <dt className="text-slate-500">เลขที่เอกสาร</dt><dd className="font-mono">{res.doc_no ?? "-"}</dd>
                  <dt className="text-slate-500">วันที่ออกเอกสาร</dt><dd>{thDate(res.doc_date)}</dd>
                  <dt className="text-slate-500">ชื่อโครงการ</dt><dd>{res.project_name ?? "-"}</dd>
                  <dt className="text-slate-500">เลขที่โครงการ</dt><dd>{res.egp_no || res.project_no || "-"}</dd>
                  {res.agency && <><dt className="text-slate-500">หน่วยงาน</dt><dd>{res.agency}</dd></>}
                  {res.company_name && <><dt className="text-slate-500">ผู้แทนจำหน่าย</dt><dd>{res.company_name}</dd></>}
                </dl>
                <ul className="mt-4 space-y-1.5 text-sm">
                  {step(res.ssc_status === "approved", res.ssc_status === "in_progress", "บริษัท สยาม โซล่า เซลล์ จำกัด", res.ssc_at)}
                  {step(res.sppm_status === "approved", res.sppm_status !== "rejected" && res.ssc_status !== "rejected", "บริษัท โซลาร์ พีพีเอ็ม จำกัด", res.sppm_at)}
                </ul>
              </div>
            </>
          )}
          <div className="mt-5 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            ⚠ คำเตือน: เอกสารนี้ห้ามปลอมแปลงหรือคัดทำใหม่โดยไม่ได้รับอนุญาต
          </div>
          <p className="mt-3 text-xs text-slate-500">ข้อมูลที่แสดงต้องตรงกับเอกสารที่ท่านถืออยู่ทุกประการ หากไม่ตรง โปรดแจ้งบริษัท สยาม โซล่า เซลล์ จำกัด</p>
        </div>
      </div>
    </div>
  );
}
