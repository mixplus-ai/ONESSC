import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSiteSettings } from "../../lib/content";
import { openCookieSettings } from "../../lib/consent";
import { usePrivacySettings, type PrivacySettings } from "../../lib/privacy";

/** Shared shell for the legal pages (privacy, cookies, terms). */
export function LegalPage({ title, version, children, current }: { title: string; version?: ReactNode; children: ReactNode; current: "privacy" | "cookies" | "terms" }) {
  const tabs = [
    { to: "/privacy", key: "privacy", label: "นโยบายความเป็นส่วนตัว" },
    { to: "/cookies", key: "cookies", label: "นโยบายคุกกี้" },
    { to: "/terms", key: "terms", label: "ข้อกำหนดการใช้งาน" },
  ];
  return (
    <div className="container-x py-12 sm:py-16">
      <nav className="mx-auto mb-4 flex max-w-3xl flex-wrap gap-2 text-sm" aria-label="เอกสารด้านกฎหมาย">
        {tabs.map((t) => (
          <Link key={t.key} to={t.to} className={t.key === current ? "rounded-full bg-navy-800 px-3 py-1.5 font-semibold text-white" : "rounded-full bg-white px-3 py-1.5 text-slate-600 ring-1 ring-slate-200 hover:text-navy-800"}>{t.label}</Link>
        ))}
      </nav>
      <article className="legal mx-auto max-w-3xl space-y-4 rounded-2xl bg-white p-6 text-[15px] leading-7 text-slate-700 shadow-sm ring-1 ring-slate-200 sm:p-10">
        <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
        {version && <p className="text-sm text-slate-500">{version}</p>}
        {children}
      </article>
    </div>
  );
}

export const H2 = ({ children }: { children: ReactNode }) => <h2 className="pt-3 text-lg font-semibold text-navy-900">{children}</h2>;
export const UL = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1 pl-6">{children}</ul>;

export function thaiDate(d: string) {
  const t = new Date(d);
  return isNaN(t.getTime()) ? d : t.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
}

/** Who to contact: controller + DPO, filled from the PDPA settings, falling back to company info. */
export function useController() {
  const { company } = useSiteSettings();
  const p = usePrivacySettings();
  return {
    p,
    name: p.controller_name || company.name_th,
    address: p.controller_address || company.address,
    email: p.dpo_email || company.email,
    phone: p.dpo_phone || company.phone,
  };
}

export function ContactBlock({ c }: { c: ReturnType<typeof useController> }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4 text-sm ring-1 ring-slate-200">
      <p><b>ผู้ควบคุมข้อมูลส่วนบุคคล:</b> {c.name}{c.p.controller_tax_id && ` (เลขประจำตัวผู้เสียภาษี ${c.p.controller_tax_id})`}</p>
      {c.address && <p><b>ที่อยู่:</b> {c.address}</p>}
      <p><b>ผู้ติดต่อเรื่องข้อมูลส่วนบุคคล:</b> {c.p.dpo_name || "เจ้าหน้าที่คุ้มครองข้อมูลส่วนบุคคล"}</p>
      {c.email && <p><b>อีเมล:</b> <a className="text-navy-700 underline" href={`mailto:${c.email}`}>{c.email}</a></p>}
      {c.phone && <p><b>โทร:</b> {c.phone}</p>}
    </div>
  );
}

const versionLine = (p: PrivacySettings) => `ฉบับที่ ${p.policy_version} · มีผลตั้งแต่ ${thaiDate(p.effective_date)}`;

export default function Privacy() {
  const c = useController();
  const { p } = c;
  return (
    <LegalPage title="นโยบายความเป็นส่วนตัว (Privacy Notice)" version={versionLine(p)} current="privacy">
      <p>
        {c.name} ("บริษัท" หรือ "เรา") ให้ความสำคัญกับการคุ้มครองข้อมูลส่วนบุคคลของลูกค้า ผู้ติดตั้ง ผู้เข้าอบรม และผู้เยี่ยมชมเว็บไซต์
        นโยบายนี้อธิบายว่าเราเก็บ ใช้ และเปิดเผยข้อมูลส่วนบุคคลของคุณอย่างไร ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        และประกาศ/แนวปฏิบัติของสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.)
      </p>

      <H2>1. ผู้ควบคุมข้อมูลและช่องทางติดต่อ</H2>
      <ContactBlock c={c} />

      <H2>2. ข้อมูลส่วนบุคคลที่เราเก็บ</H2>
      <UL>
        <li><b>ข้อมูลระบุตัวตนและติดต่อ:</b> ชื่อ-นามสกุล (ไทย/อังกฤษ) อีเมล เบอร์โทร LINE ID ตำแหน่ง รูปโปรไฟล์</li>
        <li><b>ข้อมูลบริษัทและการออกเอกสาร:</b> ชื่อบริษัท เลขประจำตัวผู้เสียภาษี ที่อยู่ออกใบกำกับภาษี/ใบเสร็จ ที่อยู่จัดส่ง</li>
        <li><b>ข้อมูลการใช้บริการ:</b> ใบเสนอราคา การจอง การอบรมและใบประกาศ แต้มสะสมและการแลกของรางวัล งานเคลม Serial Number รูปถ่ายสินค้าและสถานที่ติดตั้ง</li>
        <li><b>ข้อมูลบัญชีและความปลอดภัย:</b> อีเมลที่ใช้เข้าสู่ระบบ รหัสผ่าน (เก็บแบบเข้ารหัส เราอ่านไม่ได้) ประวัติการให้ความยินยอม บันทึกการใช้งานระบบ</li>
        <li><b>ข้อมูลทางเทคนิค:</b> ตัวระบุเบราว์เซอร์แบบสุ่มเพื่อจำตัวเลือกคุกกี้ ข้อมูลอุปกรณ์/เบราว์เซอร์ (User-Agent)</li>
      </UL>
      <p>เราไม่ตั้งใจเก็บ <b>ข้อมูลส่วนบุคคลอ่อนไหว</b> (ม.26) เช่น ศาสนา สุขภาพ ข้อมูลชีวภาพ หรือรูปบัตรประชาชน กรุณาอย่าแนบข้อมูลเหล่านี้ในแบบฟอร์มหรือไฟล์เคลม หากได้รับโดยไม่ตั้งใจ เราจะลบโดยเร็ว</p>

      <H2>3. แหล่งที่มาของข้อมูล</H2>
      <p>จากคุณโดยตรงเมื่อสมัครสมาชิก กรอกแบบฟอร์ม แจ้งเคลม จองอบรม หรือติดต่อเรา และจากพนักงานขาย/ผู้ประสานงานของบริษัทคุณที่ติดต่อกับเรา ในกรณีที่เราได้รับข้อมูลจากแหล่งอื่น เราจะแจ้งให้คุณทราบตาม ม.25</p>

      <H2>4. วัตถุประสงค์และฐานทางกฎหมาย</H2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100 text-navy-900"><tr><th className="p-2">วัตถุประสงค์</th><th className="p-2">ฐานทางกฎหมาย (PDPA)</th></tr></thead>
          <tbody className="divide-y divide-slate-100 align-top">
            <tr><td className="p-2">สร้างและดูแลบัญชี ยืนยันตัวตน ผูกบัญชีกับบริษัท</td><td className="p-2">สัญญา (ม.24(3))</td></tr>
            <tr><td className="p-2">ออกใบเสนอราคา รับจอง ขาย จัดส่ง ออกใบกำกับภาษี/ใบเสร็จ</td><td className="p-2">สัญญา (ม.24(3)) · หน้าที่ตามกฎหมายบัญชีและภาษี (ม.24(6))</td></tr>
            <tr><td className="p-2">รับประกันสินค้า รับแจ้งเคลม ส่งซ่อม/เปลี่ยนกับผู้ผลิต</td><td className="p-2">สัญญา (ม.24(3)) · ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(5))</td></tr>
            <tr><td className="p-2">จัดอบรม ออกใบประกาศ บริหารแต้มสะสมและของรางวัล</td><td className="p-2">สัญญา (ม.24(3))</td></tr>
            <tr><td className="p-2">ตอบคำถามจากแบบฟอร์มติดต่อ</td><td className="p-2">ขั้นตอนก่อนทำสัญญา / ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(3),(5))</td></tr>
            <tr><td className="p-2">ดูแลความปลอดภัยของระบบ ป้องกันการทุจริต บันทึกการใช้งาน</td><td className="p-2">ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(5))</td></tr>
            <tr><td className="p-2">ส่งข่าวสาร โปรโมชัน และกิจกรรมทางการตลาด</td><td className="p-2"><b>ความยินยอม</b> (ม.19) ถอนได้ทุกเมื่อ</td></tr>
            <tr><td className="p-2">แสดงแผนที่/วิดีโอจากผู้ให้บริการภายนอก (คุกกี้ที่ไม่จำเป็น)</td><td className="p-2"><b>ความยินยอม</b> ผ่านแบนเนอร์คุกกี้</td></tr>
          </tbody>
        </table>
      </div>
      <p>หากคุณไม่ให้ข้อมูลที่จำเป็นต่อสัญญา เช่น ชื่อ อีเมล หรือข้อมูลออกใบกำกับภาษี เราอาจให้บริการบางส่วนไม่ได้ การไม่ให้ความยินยอมด้านการตลาดไม่มีผลต่อการใช้บริการ</p>

      <H2>5. การเปิดเผยข้อมูล</H2>
      <UL>
        <li>พนักงานของบริษัทเฉพาะผู้ที่ได้รับสิทธิ์ตามหน้าที่ (ระบบกำหนดสิทธิ์รายเมนูและบันทึกการใช้งาน)</li>
        <li>ผู้ใช้ในบริษัทเดียวกันเห็นเฉพาะข้อมูลระดับบริษัท เช่น แต้มบริษัท และงานเคลมของบริษัท</li>
        <li>ผู้ผลิต/เจ้าของแบรนด์สินค้า เฉพาะข้อมูลที่จำเป็นต่อการเคลม (Serial Number อาการเสีย สถานที่ติดตั้ง)</li>
        <li>ผู้ให้บริการขนส่ง เฉพาะชื่อผู้รับ เบอร์โทร และที่อยู่จัดส่ง</li>
        <li>ผู้ให้บริการระบบ (ผู้ประมวลผลข้อมูล) ได้แก่ Supabase (ฐานข้อมูล ระบบล็อกอิน และไฟล์) และ Netlify (โฮสต์เว็บไซต์) ซึ่งประมวลผลตามคำสั่งของเราเท่านั้น</li>
        <li>หน่วยงานรัฐเมื่อมีกฎหมายหรือคำสั่งที่ชอบด้วยกฎหมาย</li>
      </UL>
      <p><b>เราไม่ขายข้อมูลส่วนบุคคลของคุณ</b> ผู้ตรวจสอบใบประกาศจากภายนอกเห็นเฉพาะเลขใบประกาศ ชื่อหลักสูตร และชื่อผู้ผ่านการอบรม</p>

      <H2>6. การส่งข้อมูลไปต่างประเทศ</H2>
      <p>ระบบจัดเก็บข้อมูลบนคลาวด์ของผู้ให้บริการที่มีเซิร์ฟเวอร์นอกประเทศไทย (เช่น สาธารณรัฐเกาหลีและสหรัฐอเมริกา) เราเลือกผู้ให้บริการที่มีมาตรฐานความปลอดภัยสากลและมีข้อตกลงการประมวลผลข้อมูล (DPA) ตาม ม.28–29 และประกาศ สคส. ว่าด้วยการส่งข้อมูลไปต่างประเทศ</p>

      <H2>7. ระยะเวลาเก็บรักษา</H2>
      <UL>
        <li>ข้อมูลบัญชี: ตลอดอายุบัญชี และลบหรือทำให้ไม่ระบุตัวตนเมื่อปิดบัญชี</li>
        <li>เอกสารขาย ใบกำกับภาษี ใบเสร็จ: อย่างน้อย 5 ปี ตามกฎหมายบัญชีและประมวลรัษฎากร</li>
        <li>งานเคลมและข้อมูลรับประกัน: ตลอดระยะประกันสินค้า และอีก 1 ปี</li>
        <li>ประวัติการอบรมและใบประกาศ: 5 ปี · แต้มสะสมหมดอายุ 31 ธันวาคมของทุกปี</li>
        <li>ข้อความจากแบบฟอร์มติดต่อ: {Math.round(p.retention_contact_days / 365 * 10) / 10} ปีหลังปิดเรื่อง</li>
        <li>บันทึกตัวเลือกคุกกี้แบบไม่ระบุตัวตน: {Math.round(p.retention_cookie_log_days / 365 * 10) / 10} ปี · ตัวเลือกคุกกี้ในเบราว์เซอร์: 12 เดือน</li>
        <li>ข้อมูลการตลาด: จนกว่าคุณจะถอนความยินยอม</li>
      </UL>

      <H2>8. สิทธิของเจ้าของข้อมูล</H2>
      <UL>
        <li>ขอเข้าถึงและขอรับสำเนาข้อมูล และขอทราบแหล่งที่มา (ม.30)</li>
        <li>ขอรับหรือโอนย้ายข้อมูลในรูปแบบที่อ่านด้วยเครื่องได้ (ม.31)</li>
        <li>คัดค้านการเก็บ ใช้ หรือเปิดเผยข้อมูล (ม.32)</li>
        <li>ขอให้ลบ ทำลาย หรือทำให้ข้อมูลไม่สามารถระบุตัวตนได้ (ม.33)</li>
        <li>ขอให้ระงับการใช้ข้อมูล (ม.34)</li>
        <li>ขอให้แก้ไขข้อมูลให้ถูกต้อง เป็นปัจจุบัน และสมบูรณ์ (ม.35)</li>
        <li>ถอนความยินยอมได้ทุกเมื่อ โดยไม่กระทบสิ่งที่ทำไปแล้วก่อนถอน (ม.19)</li>
        <li>ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.) ที่ <a className="text-navy-700 underline" href="https://www.pdpc.or.th" target="_blank" rel="noreferrer">www.pdpc.or.th</a> (ม.73)</li>
      </UL>
      <p>
        สมาชิกใช้สิทธิ์ได้ทันทีที่ <Link to="/app/profile#privacy" className="font-medium text-navy-700 underline">ข้อมูลส่วนตัว → ข้อมูลส่วนบุคคลของฉัน</Link> (ดาวน์โหลดข้อมูล ถอนความยินยอม ส่งคำขอ)
        ผู้ที่ไม่มีบัญชีติดต่อได้ที่ <Link to="/contact?topic=privacy" className="font-medium text-navy-700 underline">แบบฟอร์มติดต่อ (หัวข้อข้อมูลส่วนบุคคล)</Link> หรืออีเมลด้านบน
        เราจะตอบภายใน 30 วันนับจากวันที่ได้รับคำขอ และอาจขอข้อมูลเพื่อยืนยันตัวตนก่อนดำเนินการ หากปฏิเสธคำขอ เราจะแจ้งเหตุผลให้ทราบ
      </p>

      <H2>9. การรักษาความปลอดภัย</H2>
      <UL>
        <li>เชื่อมต่อแบบเข้ารหัส (HTTPS) ทุกหน้า และเก็บรหัสผ่านแบบเข้ารหัสทางเดียว</li>
        <li>ฐานข้อมูลกำหนดสิทธิ์ระดับแถว (Row Level Security) ผู้ใช้เห็นเฉพาะข้อมูลของตนหรือของบริษัทตน พนักงานเห็นตามสิทธิ์ที่ได้รับ</li>
        <li>บันทึกการแก้ไขและการส่งออกข้อมูล (Audit Log) และทบทวนสิทธิ์ผู้ใช้เป็นระยะ</li>
        <li>มีขั้นตอนรับมือเหตุละเมิดข้อมูล และแจ้ง สคส. ภายใน 72 ชั่วโมงนับจากทราบเหตุตาม ม.37(4) รวมถึงแจ้งเจ้าของข้อมูลเมื่อมีความเสี่ยงสูง</li>
      </UL>

      <H2>10. คุกกี้</H2>
      <p>ดูรายละเอียดใน <Link to="/cookies" className="font-medium text-navy-700 underline">นโยบายคุกกี้</Link> และเปลี่ยนตัวเลือกได้ที่ <button type="button" onClick={openCookieSettings} className="font-medium text-navy-700 underline">ตั้งค่าคุกกี้</button></p>

      <H2>11. ข้อมูลของผู้เยาว์</H2>
      <p>บริการนี้มีไว้สำหรับผู้ประกอบการและช่างติดตั้งที่บรรลุนิติภาวะ เราไม่ตั้งใจเก็บข้อมูลของผู้มีอายุต่ำกว่า 20 ปี หากพบว่าเก็บไว้โดยไม่ได้รับความยินยอมจากผู้ใช้อำนาจปกครอง เราจะลบโดยเร็ว</p>

      <H2>12. การเปลี่ยนแปลงนโยบาย</H2>
      <p>เราอาจปรับปรุงนโยบายนี้เป็นครั้งคราว ฉบับล่าสุดจะแสดงที่หน้านี้พร้อมเลขฉบับและวันที่มีผล หากเปลี่ยนแปลงในสาระสำคัญ เราจะแจ้งผ่านเว็บไซต์หรืออีเมล และขอความยินยอมใหม่ในกรณีที่กฎหมายกำหนด</p>

      {p.extra_policy && (<><H2>ข้อมูลเพิ่มเติม</H2><p className="whitespace-pre-line">{p.extra_policy}</p></>)}
    </LegalPage>
  );
}
