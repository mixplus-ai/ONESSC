import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Alert, Button, Field, Input, PasswordInput } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { errorMessage, supabase } from "../../lib/supabase";
import AuthShell from "./AuthShell";
import { usePrivacySettings } from "../../lib/privacy";

export default function Register() {
  const { session } = useAuth();
  const privacy = usePrivacySettings();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sentTo, setSentTo] = useState("");

  if (session) return <Navigate to="/app" replace />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password.length < 8) return setErr("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
    if (password !== String(f.get("password2"))) return setErr("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
    if (!f.get("consent")) return setErr("กรุณายอมรับข้อกำหนดการใช้งานและรับทราบนโยบายความเป็นส่วนตัว");
    const email = String(f.get("email")).trim().toLowerCase();
    setBusy(true);
    setErr("");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/app/profile`,
        data: {
          full_name: String(f.get("full_name")).trim(),
          phone: String(f.get("phone")).trim(),
          pdpa_consent: "true",
          marketing_consent: f.get("marketing") ? "true" : "false",
          privacy_version: privacy.policy_version,
        },
      },
    });
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    // Supabase returns a user with no identities when the email already exists
    if (data.user && data.user.identities?.length === 0) return setErr("อีเมลนี้สมัครสมาชิกแล้ว กรุณาเข้าสู่ระบบ");
    if (!data.session) setSentTo(email);
  }

  if (sentTo)
    return (
      <AuthShell title="ตรวจสอบอีเมลของคุณ">
        <Alert tone="green">
          เราส่งลิงก์ยืนยันไปที่ <b>{sentTo}</b> แล้ว กดลิงก์ในอีเมลเพื่อเปิดใช้บัญชี จากนั้นกรอกเลขผู้เสียภาษีบริษัทในหน้าโปรไฟล์
        </Alert>
        <p className="mt-6 text-center text-sm"><Link to="/login" className="font-semibold text-navy-700 hover:underline">ไปหน้าเข้าสู่ระบบ</Link></p>
      </AuthShell>
    );

  return (
    <AuthShell
      title="สมัครสมาชิก"
      subtitle="ใช้อีเมลเป็นชื่อผู้ใช้ หลังสมัครแล้วกรอกเลขผู้เสียภาษีเพื่อผูกกับบริษัท"
      footer={<>มีบัญชีแล้ว? <Link to="/login" className="font-semibold text-navy-700 hover:underline">เข้าสู่ระบบ</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="ชื่อ-นามสกุล" required><Input name="full_name" required autoComplete="name" /></Field>
        <Field label="เบอร์โทร"><Input name="phone" type="tel" autoComplete="tel" /></Field>
        <Field label="อีเมล" required><Input name="email" type="email" required autoComplete="email" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="รหัสผ่าน" required hint="อย่างน้อย 8 ตัวอักษร"><PasswordInput name="password" required minLength={8} autoComplete="new-password" /></Field>
          <Field label="ยืนยันรหัสผ่าน" required><PasswordInput name="password2" required autoComplete="new-password" /></Field>
        </div>
        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input type="checkbox" name="consent" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy-700" />
          <span>ข้าพเจ้ายอมรับ <Link to="/terms" target="_blank" className="font-medium text-navy-700 underline">ข้อกำหนดการใช้งาน</Link> และรับทราบ <Link to="/privacy" target="_blank" className="font-medium text-navy-700 underline">นโยบายความเป็นส่วนตัว</Link> ซึ่งอธิบายการใช้ข้อมูลเพื่อให้บริการตามบัญชีของฉัน <span className="text-red-500">*</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input type="checkbox" name="marketing" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy-700" />
          <span>ยินยอมรับข่าวสาร โปรโมชัน และกิจกรรมทางอีเมล โทรศัพท์ หรือ LINE (ไม่บังคับ ถอนได้ทุกเมื่อในหน้าโปรไฟล์)</span>
        </label>
        {err && <Alert>{err}</Alert>}
        <Button type="submit" loading={busy} className="w-full">สมัครสมาชิก</Button>
      </form>
    </AuthShell>
  );
}
