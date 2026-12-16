import { Link } from "react-router-dom";
import { Button } from "../../components/ui";
import { USED_CATEGORIES, openCookieSettings, useConsent } from "../../lib/consent";
import { H2, LegalPage, UL, thaiDate, useController } from "./Privacy";

const ANALYTICS_ROWS = [
  { name: "_ga, _ga_<ID>", kind: "เพื่อการวิเคราะห์ (ขอความยินยอม)", who: "Google Analytics", purpose: "แยกผู้เข้าชมแต่ละคนแบบไม่ระบุตัวตน เพื่อนับจำนวนและช่องทางที่เข้ามา", life: "สูงสุด 2 ปี" },
];
const ROWS: { name: string; kind: string; who: string; purpose: string; life: string }[] = [
  { name: "sb-…-auth-token", kind: "จำเป็น · Local Storage", who: "เว็บไซต์นี้ (Supabase Auth)", purpose: "จำการเข้าสู่ระบบ ให้คุณไม่ต้องล็อกอินทุกหน้า", life: "จนกว่าจะออกจากระบบ" },
  { name: "ssc_cookie_consent", kind: "จำเป็น · Local Storage", who: "เว็บไซต์นี้", purpose: "จำตัวเลือกคุกกี้ของคุณ และตัวระบุแบบสุ่มเพื่อบันทึกหลักฐานความยินยอม", life: "12 เดือน" },
  { name: "onessc.cart.v1", kind: "จำเป็น · Local Storage", who: "เว็บไซต์นี้", purpose: "เก็บสินค้าในตะกร้า", life: "จนกว่าจะล้างตะกร้า" },
  { name: "claimDraft:…", kind: "จำเป็น · Local Storage", who: "เว็บไซต์นี้", purpose: "เก็บร่างแบบฟอร์มแจ้งเคลมที่ยังไม่ส่ง ในเครื่องของคุณเท่านั้น", life: "จนกว่าจะส่งหรือล้างร่าง" },
  { name: "ad-popup", kind: "จำเป็น · Session Storage", who: "เว็บไซต์นี้", purpose: "ไม่แสดงป๊อปอัปโฆษณาซ้ำในการเข้าชมครั้งเดียวกัน", life: "จนปิดแท็บ" },
  { name: "navFolds และค่าการแสดงผลอื่น", kind: "จำเป็น · Local Storage", who: "เว็บไซต์นี้ (หลังบ้าน)", purpose: "จำการพับเมนูและคอลัมน์รายงานของพนักงาน", life: "ไม่มีวันหมดอายุ ลบได้จากเบราว์เซอร์" },
  { name: "คุกกี้ของ Google Maps", kind: "เพื่อการใช้งาน (ขอความยินยอม)", who: "Google", purpose: "แสดงแผนที่สำนักงานในหน้าติดต่อเรา", life: "ตามนโยบายของ Google" },
  { name: "คุกกี้ของ YouTube (youtube-nocookie)", kind: "เพื่อการใช้งาน (ขอความยินยอม)", who: "Google / YouTube", purpose: "เล่นวิดีโอที่ฝังในหน้าเว็บ", life: "ตามนโยบายของ Google" },
];

export default function Cookies() {
  const c = useController();
  const { consent } = useConsent();
  return (
    <LegalPage title="นโยบายคุกกี้ (Cookie Policy)" version={`ฉบับที่ ${c.p.policy_version} · มีผลตั้งแต่ ${thaiDate(c.p.effective_date)}`} current="cookies">
      <p>
        คุกกี้ คือไฟล์ข้อความขนาดเล็กที่เว็บไซต์บันทึกไว้ในเบราว์เซอร์ของคุณ เว็บไซต์นี้ใช้คุกกี้และเทคโนโลยีที่คล้ายกัน (Local Storage / Session Storage)
        ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 และแนวปฏิบัติเกี่ยวกับคุกกี้ของ สคส. โดย {c.name} เป็นผู้ควบคุมข้อมูล
      </p>

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-navy-50 p-4 text-sm">
        <span className="flex-1">
          ตัวเลือกปัจจุบันของคุณ: {consent ? <>คุกกี้เพื่อการใช้งาน <b>{consent.functional ? "อนุญาต" : "ไม่อนุญาต"}</b>{USED_CATEGORIES.includes("analytics") && <> · เพื่อการวิเคราะห์ <b>{consent.analytics ? "อนุญาต" : "ไม่อนุญาต"}</b></>} (บันทึกเมื่อ {new Date(consent.at).toLocaleString("th-TH")})</> : <b>ยังไม่ได้เลือก</b>}
        </span>
        <Button variant="secondary" onClick={openCookieSettings}>ตั้งค่าคุกกี้</Button>
      </div>

      <H2>ประเภทคุกกี้ที่เราใช้</H2>
      <UL>
        <li><b>คุกกี้ที่จำเป็น</b> ทำให้เว็บไซต์ทำงานได้ เช่น ระบบเข้าสู่ระบบและตะกร้า ใช้ฐานประโยชน์โดยชอบด้วยกฎหมาย/สัญญา จึงไม่ต้องขอความยินยอม และปิดไม่ได้</li>
        <li><b>คุกกี้เพื่อการใช้งาน</b> ใช้เมื่อแสดงเนื้อหาจาก Google Maps และ YouTube ซึ่งผู้ให้บริการอาจตั้งคุกกี้ของตนเอง <b>จะโหลดเมื่อคุณยินยอมเท่านั้น</b> ถ้าไม่ยินยอม จะเห็นกรอบให้กดโหลดเฉพาะครั้งนั้นแทน</li>
        {USED_CATEGORIES.includes("analytics")
          ? <li><b>คุกกี้เพื่อการวิเคราะห์</b> Google Analytics 4 / Google Tag Manager ใช้นับจำนวนผู้เข้าชมและช่องทางที่เข้ามา <b>จะโหลดเมื่อคุณยินยอมเท่านั้น</b> ไม่ใช้เพื่อโฆษณา</li>
          : <li><b>คุกกี้เพื่อการวิเคราะห์</b> ปัจจุบัน<b>ไม่ได้ใช้</b> หากเริ่มใช้ เราจะขอความยินยอมจากคุณก่อน</li>}
        <li><b>คุกกี้เพื่อการตลาด</b> ปัจจุบัน<b>ไม่ได้ใช้</b> หากเริ่มใช้ในอนาคต เราจะปรับนโยบายนี้และขอความยินยอมจากคุณก่อน</li>
      </UL>
      <p>ฟอนต์ของเว็บไซต์โหลดจากเซิร์ฟเวอร์ของเราเอง ไม่ส่งข้อมูลไปยัง Google Fonts</p>

      <H2>รายการคุกกี้และพื้นที่จัดเก็บ</H2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-slate-100 text-navy-900"><tr><th className="p-2">ชื่อ</th><th className="p-2">ประเภท</th><th className="p-2">ของใคร</th><th className="p-2">ใช้ทำอะไร</th><th className="p-2">อายุ</th></tr></thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {[...ROWS, ...(USED_CATEGORIES.includes("analytics") ? ANALYTICS_ROWS : [])].map((r) => (
              <tr key={r.name}><td className="p-2 font-mono text-xs">{r.name}</td><td className="p-2">{r.kind}</td><td className="p-2">{r.who}</td><td className="p-2">{r.purpose}</td><td className="p-2">{r.life}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <H2>การจัดการคุกกี้</H2>
      <p>
        คุณเปลี่ยนหรือถอนความยินยอมได้ทุกเมื่อจากปุ่ม "ตั้งค่าคุกกี้" ด้านบนหรือท้ายเว็บ และลบคุกกี้ได้จากการตั้งค่าเบราว์เซอร์ (Chrome, Safari, Edge, Firefox)
        การปิดคุกกี้ที่จำเป็นอาจทำให้เข้าสู่ระบบหรือใช้ตะกร้าไม่ได้ เราเก็บบันทึกตัวเลือกคุกกี้แบบไม่ระบุตัวตนเป็นหลักฐานไว้ {Math.round(c.p.retention_cookie_log_days / 365 * 10) / 10} ปี
      </p>
      <p>สอบถามเพิ่มเติม ดูช่องทางติดต่อใน <Link to="/privacy" className="font-medium text-navy-700 underline">นโยบายความเป็นส่วนตัว</Link></p>
    </LegalPage>
  );
}
