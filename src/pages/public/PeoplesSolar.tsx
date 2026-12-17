import { useEffect, useState } from "react";
import { useSiteSettings } from "../../lib/content";
import { linkHref } from "../../lib/nav";
import { PS_DEFAULT_CONTACT, usePeoplesSolar, type PsBrand } from "../../lib/peoplesSolar";

// โซลาร์ภาคประชาชน รัฐสนับสนุนสูงสุด 75,000 บาท: information + SSC promotion page (/peoples-solar).
// Program facts are fixed here; images, brands, credit numbers, contact link and FAQ are edited in เนื้อหาเว็บ → โซลาร์ภาคประชาชน.

const C = { green: "#075b40", deep: "#063e30", ink: "#102d24", muted: "#53665e", line: "#dce7e0", light: "#f1f7f3", gold: "#c6f36b" };

const SECTIONS = [
  { id: "promotions", label: "โปรโมชั่น" },
  { id: "ssc-credit", label: "เครดิตลูกค้า SSC" },
  { id: "eligibility", label: "ตรวจสอบสิทธิ" },
  { id: "steps", label: "วิธีเข้าร่วม" },
  { id: "faq", label: "คำถามที่พบบ่อย" },
];

const COST_ROWS = [
  { size: "3 kWp", ref: "75,000 บาท", max: "75,000 บาท", net: "0 บาท" },
  { size: "5 kWp", ref: "140,000 บาท", max: "75,000 บาท", net: "65,000 บาท" },
  { size: "10 kWp", ref: "220,000 บาท", max: "75,000 บาท", net: "145,000 บาท" },
];

const ELIGIBILITY = [
  "เป็นบุคคลธรรมดาสัญชาติไทย",
  "ใช้ไฟฟ้าประเภท 1 สำหรับที่อยู่อาศัย",
  "ชื่อตรงกับเจ้าของมิเตอร์ที่จะติดตั้ง",
  "ยังไม่เคยรับสิทธิในโครงการนี้",
  "ไม่ใช้สิทธิยกเว้นภาษีค่าติดตั้งโซลาร์ตาม พ.ร.ฎ. 805 สำหรับมาตรการดังกล่าว",
  "สามารถติดตั้งแผงใหม่ขนาด 3–10 kWp และเลือกผู้ติดตั้งที่ขึ้นทะเบียนได้",
];

const PREPARE = [
  "ชื่อ นามสกุล บัตรประชาชน เบอร์โทรศัพท์ และอีเมล (ถ้ามี)",
  "บิลค่าไฟล่าสุดและข้อมูลสัญญา/หมายเลขมิเตอร์",
  "ที่อยู่และลักษณะพื้นที่หรือหลังคาที่จะติดตั้ง",
  "ขนาดระบบที่ต้องการ และผู้ติดตั้งที่ขึ้นทะเบียน",
  "ความประสงค์ขอสินเชื่อหรือขายไฟฟ้าส่วนเกิน",
  "หนังสือมอบอำนาจและเอกสารที่เกี่ยวข้อง หากให้ผู้อื่นดำเนินการ",
];

const DEADLINES = [
  { date: "31 มี.ค. 2570", text: "ลงทะเบียนภายในกำหนด" },
  { date: "31 ส.ค. 2570", text: "ยื่นคำขอเชื่อมต่อโครงข่าย" },
  { date: "30 ก.ย. 2570", text: "เชื่อมต่อโครงข่ายสำเร็จ" },
];

const STEPS = [
  { title: "ตรวจสอบคุณสมบัติ", text: "เช็กประเภทมิเตอร์ ชื่อเจ้าของ และเงื่อนไขสิทธิที่เกี่ยวข้อง" },
  { title: "สมัครกับการไฟฟ้า", text: "เลือก MEA หรือ PEA ตามพื้นที่บ้าน กรอกข้อมูลจริงผ่านเว็บไซต์ทางการ" },
  { title: "เลือกผู้ติดตั้ง", text: "เลือกจากรายชื่อที่ขึ้นทะเบียน นัดสำรวจ รับใบเสนอราคาและพิจารณาสัญญามาตรฐาน" },
  { title: "ติดตั้งตามมาตรฐาน", text: "ดำเนินการด้วยแผงและอินเวอร์เตอร์ที่เหมาะสม เก็บสัญญา ใบกำกับภาษี และหลักฐานชำระเงิน" },
  { title: "เชื่อมต่อโครงข่าย", text: "ยื่นคำขอให้การไฟฟ้าตรวจสอบและดำเนินการเชื่อมต่อให้เสร็จตามกำหนด" },
  { title: "ยื่นขอเงินสนับสนุน", text: "เมื่อเชื่อมต่อสำเร็จ ยื่นเอกสารตามที่หน่วยงานกำหนดและรอผลพิจารณา" },
];

const UTILITIES = [
  { name: "MEA · การไฟฟ้านครหลวง", area: "กรุงเทพมหานคร นนทบุรี และสมุทรปราการ", call: "สอบถาม 1130 · ลงทะเบียนด้วย ThaID หรือบัตรประชาชน", btn: "ไปยังเว็บไซต์ MEA", url: "https://peoplesolar.mea.or.th/", host: "peoplesolar.mea.or.th" },
  { name: "PEA · การไฟฟ้าส่วนภูมิภาค", area: "พื้นที่บริการอีก 74 จังหวัด", call: "สอบถาม 1129 หรือติดต่อสำนักงานการไฟฟ้าในพื้นที่", btn: "ไปยังเว็บไซต์ PEA", url: "https://peoplesolar.pea.co.th/", host: "peoplesolar.pea.co.th" },
];

const SOURCES = [
  { label: "ประกาศรัฐบาล 15 ธ.ค. 2569", url: "https://www.thaigov.go.th/th/news/172340" },
  { label: "รายละเอียดจาก PEA", url: "https://www.pea.co.th/news/corporate-news/2761" },
  { label: "หลักเกณฑ์และคู่มือ MEA", url: "https://peoplesolar.mea.or.th/" },
];

const wrap = "mx-auto w-[min(74rem,calc(100%-2rem))] sm:w-[min(74rem,calc(100%-3rem))]";
const btn = "inline-flex min-h-12 items-center justify-center rounded-lg border px-5 py-3 text-center font-bold transition";
const ext = { target: "_blank", rel: "noreferrer" } as const;

function Check({ className = "" }: { className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" className={className} aria-hidden><path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function BrandCard({ b, contact }: { b: PsBrand; contact: string }) {
  const href = linkHref(b.link) || contact;
  return (
    <article className="overflow-hidden rounded-xl border bg-white shadow-sm" style={{ borderColor: C.line }}>
      <div className="relative aspect-[16/9] overflow-hidden text-white" style={{ background: `linear-gradient(135deg, ${b.color} 0%, ${b.color}cc 60%, ${b.color}99 100%)` }}>
        {b.image_url ? (
          <img src={b.image_url} alt={`โปรโมชั่น ${b.name}`} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <>
            <span aria-hidden className="absolute -right-10 top-8 h-56 w-56 rotate-12 rounded-3xl border border-white/20 bg-white/5" />
            <span aria-hidden className="absolute right-16 -bottom-16 h-48 w-48 rotate-12 rounded-3xl border border-white/15 bg-white/5" />
            <div className="relative flex h-full flex-col justify-center px-6 sm:px-10">
              <p className="text-xs font-bold tracking-wider text-white/85 sm:text-sm">SIAM SOLAR CELL | SOLAR SOLUTION</p>
              <p className="mt-2 text-4xl font-black tracking-tight sm:text-6xl">{b.name}</p>
              <p className="mt-2 font-bold sm:text-lg">โปรโมชั่นโซลาร์สำหรับบ้าน</p>
              <p className="absolute bottom-4 left-6 text-[0.65rem] text-white/70 sm:left-10">พื้นที่ภาพโปรโมชั่น 1,600 × 900 px</p>
            </div>
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-0">
          <h3 className="text-lg font-bold" style={{ color: C.ink }}>{b.name}</h3>
          <p className="text-sm" style={{ color: C.muted }}>สอบถามรุ่นสินค้า ราคา และเงื่อนไขแพ็กเกจ</p>
        </div>
        <a href={href} {...(href.startsWith("/") ? {} : ext)} className={`${btn} min-h-10 shrink-0 bg-white px-4 py-2 text-sm hover:bg-[#f1f7f3]`} style={{ borderColor: C.green, color: C.green }}>สอบถาม {b.name}</a>
      </div>
    </article>
  );
}

export default function PeoplesSolar() {
  const ps = usePeoplesSolar();
  const s = useSiteSettings();
  const contact = linkHref(ps.contact_url) || linkHref(s.company.line_oa_url) || PS_DEFAULT_CONTACT;
  const [checked, setChecked] = useState<boolean[]>(() => ELIGIBILITY.map(() => false));
  const done = checked.filter(Boolean).length;

  useEffect(() => {
    const prev = document.title;
    document.title = `โซลาร์ภาคประชาชน 75,000 บาท | ${s.company.name_en || "Siam Solar Cell"}`;
    return () => { document.title = prev; };
  }, [s.company.name_en]);

  const heroBg = `linear-gradient(90deg,#052f25 0%,#07523a 45%,#07523a77 73%,#0a3d3080 100%)${ps.hero_image ? `,url("${ps.hero_image}") center right/cover` : ",radial-gradient(circle at 80% 30%,#0f7a55 0%,#063e30 70%)"}`;

  return (
    <div className="bg-white leading-relaxed" style={{ color: C.ink }}>
      {/* in-page menu */}
      <div className="sticky top-16 z-30 border-b bg-white/95 backdrop-blur" style={{ borderColor: C.line }}>
        <div className={`${wrap} flex h-14 items-center justify-between gap-4`}>
          <nav className="no-scrollbar flex min-w-0 items-center gap-5 overflow-x-auto whitespace-nowrap text-sm font-semibold sm:gap-6">
            {SECTIONS.map((x) => <a key={x.id} href={`#${x.id}`} className="hover:underline" style={{ textDecorationColor: C.green }}>{x.label}</a>)}
          </nav>
          <span className="hidden shrink-0 sm:block"><a href="#register" className={`${btn} min-h-10 border-transparent py-2 text-sm text-white hover:bg-[#064631]`} style={{ background: C.green }}>ลงทะเบียนโครงการ</a></span>
        </div>
      </div>

      {/* hero */}
      <section className="flex min-h-[35rem] items-center text-white" style={{ background: heroBg }}>
        <div className={wrap}>
          <div className="w-full max-w-[40rem] py-16 sm:py-20">
            <p className="mb-4 text-sm font-bold tracking-wide" style={{ color: "#bde991" }}>{ps.updated_label}</p>
            <h1 className="text-4xl font-black leading-tight sm:text-5xl">โซลาร์ภาคประชาชน<br />รัฐสนับสนุนสูงสุด</h1>
            <p className="mt-3 flex items-baseline gap-4">
              <span className="text-6xl font-black tracking-tight sm:text-8xl" style={{ color: C.gold }}>75,000</span>
              <span className="text-2xl font-bold" style={{ color: C.gold }}>บาท</span>
            </p>
            <p className="mt-5 max-w-xl text-white/90">โอกาสของบ้านที่อยากประหยัดค่าไฟ ติดตั้งโซลาร์ขนาด 3–10 kWp รับการสนับสนุนค่าซื้ออุปกรณ์และติดตั้งตามที่จ่ายจริง ภายใต้เงื่อนไขโครงการ</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#register" className={`${btn} border-transparent hover:brightness-95`} style={{ background: C.gold, color: C.deep }}>ลงทะเบียนกับการไฟฟ้า</a>
              <a href="#promotions" className={`${btn} border-[#c4e1d5] bg-transparent text-white hover:bg-white/10`}>ดูโปรโมชั่น {ps.brands.length} แบรนด์</a>
            </div>
            <p className="mt-4 text-xs text-white/75">การลงทะเบียนไม่รับประกันการได้รับสิทธิหรือการจ่ายเงินสนับสนุน</p>
          </div>
        </div>
      </section>

      {/* key facts */}
      <section style={{ background: C.deep }} className="text-white">
        <div className={`${wrap} grid divide-y divide-white/15 sm:grid-cols-3 sm:divide-x sm:divide-y-0`}>
          {[["3–10 kWp", "ขนาดแผงที่ติดตั้งใหม่"], ["31 มี.ค. 2570", "กำหนดปิดรับลงทะเบียน"], ["1 ล้านราย", "หรือจนกว่าวงเงินโครงการจะเต็ม"]].map(([a, b]) => (
            <div key={a} className="py-6 sm:px-8 sm:first:pl-0">
              <p className="text-2xl font-black" style={{ color: C.gold }}>{a}</p>
              <p className="text-sm text-white/80">{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* promotions */}
      <section id="promotions" className="scroll-mt-32 py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">โปรโมชั่น {ps.brands.length} แบรนด์จาก SSC</h2>
          <p className="mt-2 max-w-xl" style={{ color: C.muted }}>เลือกโซลูชันให้เหมาะกับบ้านและงบประมาณของคุณ สอบถามรายละเอียดสินค้าและแพ็กเกจที่พร้อมจำหน่าย</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {ps.brands.map((b, i) => <BrandCard key={i} b={b} contact={contact} />)}
          </div>
          <p className="mt-6 rounded-lg border-l-4 px-4 py-3 text-sm" style={{ background: "#fdf6e3", borderColor: "#e0b04a", color: C.muted }}>
            โปรโมชั่นสินค้าเป็นข้อเสนอของ SSC แยกจากสิทธิเงินสนับสนุนของรัฐ ต้องตรวจสอบรุ่นอุปกรณ์ ผู้ติดตั้ง และคุณสมบัติตามโครงการก่อนซื้อหรือทำสัญญา
          </p>
        </div>
      </section>

      {/* SSC credit */}
      <section id="ssc-credit" className="scroll-mt-32 pb-16 sm:pb-20">
        <div className={wrap}>
          <div className="grid gap-8 rounded-2xl p-7 text-white sm:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center" style={{ background: `linear-gradient(135deg, ${C.deep}, ${C.green})` }}>
            <div>
              <p className="text-sm font-bold" style={{ color: "#bde991" }}>สิทธิพิเศษสำหรับลูกค้าธุรกิจ SSC</p>
              <h2 className="mt-2 text-3xl font-black leading-tight sm:text-4xl">เพิ่มโอกาสทางธุรกิจ<br />ด้วยวงเงินเครดิตจากสยามโซล่าร์ เซลล์</h2>
              <p className="mt-4 text-white/85">สนับสนุนลูกค้าบริษัทของสยามโซล่าร์ เซลล์ ที่สนใจเข้าร่วมโครงการโซลาร์ภาคประชาชน ด้วยวงเงินเครดิตสำหรับการสั่งซื้อสินค้า เพื่อช่วยบริหารกระแสเงินสดระหว่างดำเนินงาน</p>
              <a href={contact} {...ext} className={`${btn} mt-6 border-transparent hover:brightness-95`} style={{ background: C.gold, color: C.deep }}>ลงทะเบียนเข้าร่วม · ติดต่อฝ่ายขาย</a>
              <p className="mt-4 text-xs text-white/70">วงเงินและระยะเวลาเป็นไปตามเงื่อนไขและการพิจารณาอนุมัติของบริษัท ไม่ใช่เงินสนับสนุนหรือสินเชื่อจากภาครัฐ กรุณาสอบถามรายละเอียดกับฝ่ายขายที่ดูแลคุณ</p>
            </div>
            <div className="grid gap-4">
              <div className="rounded-xl border border-white/15 bg-white/5 p-6">
                <p className="text-4xl font-black sm:text-5xl" style={{ color: C.gold }}>{ps.credit_amount}</p>
                <p className="mt-1 text-sm text-white/80">บาท / บริษัท · วงเงินเครดิต</p>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/15 bg-white/5 p-6">
                <p className="text-4xl font-black" style={{ color: C.gold }}>{ps.credit_term}</p>
                <p className="text-sm text-white/80">ระยะเวลาเครดิต</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* cost example */}
      <section className="py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">ตัวอย่างค่าใช้จ่ายหลังได้รับเงินสนับสนุน</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>ตัวอย่างราคาอ้างอิงจากการแถลงปรับหลักเกณฑ์ ไม่ใช่ราคาโปรโมชั่นของ SSC</p>
          <div className="mt-8 overflow-x-auto rounded-xl border bg-white" style={{ borderColor: C.line }}>
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead style={{ background: "#e6f0ea" }}>
                <tr>{["ขนาดระบบ", "ราคาอ้างอิง", "เงินสนับสนุนสูงสุด", "ค่าใช้จ่ายสุทธิตัวอย่าง"].map((h) => <th key={h} className="px-5 py-4 font-bold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {COST_ROWS.map((r) => (
                  <tr key={r.size} className="border-t" style={{ borderColor: C.line }}>
                    <td className="px-5 py-4 font-bold">{r.size}</td>
                    <td className="px-5 py-4" style={{ color: C.muted }}>{r.ref}</td>
                    <td className="px-5 py-4" style={{ color: C.muted }}>{r.max}</td>
                    <td className="px-5 py-4 text-lg font-black" style={{ color: C.green }}>{r.net}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs" style={{ color: C.muted }}>สมมติว่าติดตั้งตามราคาอ้างอิงและได้รับอนุมัติเต็มวงเงิน ไม่ใช่การติดตั้งฟรีหรือการหักเงินทันที ราคาจริงขึ้นกับผลสำรวจและสัญญาของผู้ติดตั้ง</p>
        </div>
      </section>

      {/* eligibility */}
      <section id="eligibility" className="scroll-mt-32 py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">เช็กความพร้อมก่อนลงทะเบียน</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>ตรวจสอบเบื้องต้นด้วยตนเอง ไม่มีการส่งหรือจัดเก็บข้อมูลจากแบบเช็กลิสต์นี้</p>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="mb-3 text-lg font-bold">คุณสมบัติผู้เข้าร่วม</h3>
              <ul className="divide-y divide-[#dce7e0]">
                {ELIGIBILITY.map((t, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-3 py-3 text-sm">
                      <input type="checkbox" checked={checked[i]} onChange={() => setChecked((p) => p.map((v, j) => (j === i ? !v : v)))} className="mt-0.5 h-5 w-5 shrink-0" style={{ accentColor: C.green }} />
                      <span>{t}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-4 rounded-lg px-4 py-3 text-sm font-bold" style={{ background: C.light, color: done === ELIGIBILITY.length ? C.green : C.ink }}>
                เช็กแล้ว {done} จาก {ELIGIBILITY.length} ข้อ{done === ELIGIBILITY.length && " · พร้อมลงทะเบียน"}
              </p>
            </div>
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="mb-3 text-lg font-bold">ข้อมูลที่ต้องเตรียม</h3>
              <ul className="divide-y divide-[#dce7e0]">
                {PREPARE.map((t) => (
                  <li key={t} className="flex items-start gap-3 py-3 text-sm"><Check className="mt-0.5 h-5 w-5 shrink-0 text-[#075b40]" /><span>{t}</span></li>
                ))}
              </ul>
              <p className="mt-4 rounded-lg border-l-4 px-4 py-3 text-sm" style={{ background: "#fdf6e3", borderColor: "#e0b04a", color: C.muted }}>
                ผู้รับสวัสดิการแห่งรัฐควรพิจารณาเงื่อนไขสละสิทธิช่วยเหลือค่าไฟทุกมิเตอร์ 20 ปี และข้อจำกัดที่ผูกกับมิเตอร์ที่ติดตั้ง ก่อนสมัคร
              </p>
            </div>
          </div>
          <h3 className="mt-10 text-xl font-bold">กำหนดเวลาสำคัญ</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {DEADLINES.map((d) => (
              <div key={d.date} className="border-l-4 px-4 py-2" style={{ borderColor: C.green }}>
                <p className="text-xl font-black" style={{ color: C.green }}>{d.date}</p>
                <p className="text-sm" style={{ color: C.muted }}>{d.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* steps */}
      <section id="steps" className="scroll-mt-32 py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">ขั้นตอนเข้าร่วมโครงการ</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>ตั้งแต่ตรวจสอบสิทธิ ไปจนถึงยื่นหลักฐานเพื่อรับเงินสนับสนุน</p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((x, i) => (
              <li key={x.title} className="rounded-xl border bg-white p-6" style={{ borderColor: C.line }}>
                <span className="grid h-8 w-8 place-items-center rounded-full text-sm font-black" style={{ background: "#e3f1e8", color: C.green }}>{i + 1}</span>
                <h3 className="mt-3 font-bold">{x.title}</h3>
                <p className="mt-1 text-sm" style={{ color: C.muted }}>{x.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* register with MEA / PEA */}
      <section id="register" className="scroll-mt-32 py-16 text-white sm:py-20" style={{ background: C.deep }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">ลงทะเบียนผ่านการไฟฟ้าในพื้นที่</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/80">เว็บไซต์ SSC ให้ข้อมูลและคำแนะนำสินค้าเท่านั้น การสมัครและอนุมัติเป็นหน้าที่ของหน่วยงานโครงการ</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {UTILITIES.map((u) => (
              <div key={u.host} className="rounded-xl border border-white/15 bg-white/5 p-6">
                <h3 className="text-xl font-bold">{u.name}</h3>
                <p className="mt-2 text-sm text-white/80">{u.area}</p>
                <p className="text-sm text-white/80">{u.call}</p>
                <a href={u.url} {...ext} className={`${btn} mt-5 min-h-11 border-transparent bg-white py-2 text-sm hover:bg-[#f1f7f3]`} style={{ color: C.green }}>{u.btn}</a>
                <p className="mt-3 text-xs text-white/60">{u.host}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-white/70">กรอกเลขบัตรประชาชน ข้อมูลมิเตอร์ และเอกสารสำคัญบนระบบทางการเท่านั้น ไม่ส่งผ่านหน้าเว็บไซต์ SSC นี้</p>
        </div>
      </section>

      {/* more info */}
      <section className="py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">สิ่งที่ควรรู้เพิ่มเติม</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="text-lg font-bold">ลดค่าไฟ</h3>
              <p className="mt-2 text-sm" style={{ color: C.muted }}>ตัวอย่างระบบ 3 kWp ผลิตได้ประมาณ 360 หน่วย/เดือน หากใช้เองทั้งหมด ประหยัดได้ราว <b style={{ color: C.green }}>1,400 บาท/เดือน</b> ผลจริงขึ้นกับแดดและพฤติกรรมใช้ไฟ</p>
            </div>
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="text-lg font-bold">ขายไฟส่วนเกิน</h3>
              <p className="mt-2 text-sm" style={{ color: C.muted }}>ตามเงื่อนไขที่ประกาศ อัตรา <b style={{ color: C.green }}>2.20 บาท/หน่วย</b> นาน 20 ปี จำกัด 700 หน่วย/เดือน และกำลังขายไม่เกิน 5 kW AC ต่อมิเตอร์ ต้องดำเนินการตามหลักเกณฑ์รับซื้อ</p>
            </div>
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="text-lg font-bold">สินเชื่อและการดูแล</h3>
              <p className="mt-2 text-sm" style={{ color: C.muted }}>สอบถามสินเชื่อออมสิน ธอส. ธ.ก.ส. และธนาคารอิสลามโดยตรง เงื่อนไขการกู้ขึ้นกับธนาคาร การคุ้มครองงานติดตั้ง ล้างแผงปีละครั้ง และประกันอัคคีภัย 3 หรือ 7 ปี ตามขนาดระบบและสัญญา</p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-32 py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">คำถามที่พบบ่อย</h2>
          <div className="mt-6 divide-y divide-[#dce7e0] border-y border-[#dce7e0]">
            {ps.faqs.filter((f) => f.q.trim()).map((f, i) => (
              <details key={i} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="text-xl leading-none transition group-open:rotate-45" style={{ color: C.green }}>+</span>
                </summary>
                <p className="mt-2 whitespace-pre-line text-sm" style={{ color: C.muted }}>{f.a}</p>
              </details>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {SOURCES.map((x) => <a key={x.label} href={x.url} {...ext} className="rounded-md border bg-white px-3 py-1.5 text-xs underline" style={{ borderColor: C.line, color: C.green }}>{x.label}</a>)}
          </div>
          {ps.checked_label && <p className="mt-4 text-xs" style={{ color: C.muted }}>{ps.checked_label}</p>}
        </div>
      </section>

      {/* closing band */}
      <section className="py-10 text-white" style={{ background: C.deep }}>
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <p className="font-bold">SIAM SOLAR CELL</p>
            <p className="text-sm text-white/80">ผู้จำหน่ายแผงโซลาร์เซลล์ อินเวอร์เตอร์ และระบบกักเก็บพลังงาน</p>
            <p className="text-xs text-white/60">หน้าให้ข้อมูลและโปรโมชั่น ไม่ใช่เว็บไซต์รับสมัครของรัฐบาล</p>
          </div>
          <a href={contact} {...ext} className={`${btn} border-transparent hover:brightness-95`} style={{ background: C.gold, color: C.deep }}>LINE @siamsolar</a>
        </div>
      </section>
    </div>
  );
}
