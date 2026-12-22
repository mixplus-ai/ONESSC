import { useEffect, useState } from "react";
import { useSiteSettings } from "../../lib/content";
import { linkHref } from "../../lib/nav";
import { PS_BRAND_DESC, PS_DEFAULT_CONTACT, usePeoplesSolar, withCount, type PsBrand } from "../../lib/peoplesSolar";

// โซลาร์ภาคประชาชน รัฐสนับสนุนสูงสุด 75,000 บาท: information + SSC promotion page (/peoples-solar).
// Every text, image and list is edited in เนื้อหาเว็บ → โซลาร์ภาคประชาชน (site_settings.peoples_solar).

const C = { green: "#075b40", deep: "#063e30", ink: "#102d24", muted: "#53665e", line: "#dce7e0", light: "#f1f7f3", gold: "#c6f36b" };

const SECTIONS = [
  { id: "promotions", label: "โปรโมชั่น" },
  { id: "ssc-credit", label: "เครดิตลูกค้า SSC" },
  { id: "eligibility", label: "ตรวจสอบสิทธิ" },
  { id: "steps", label: "วิธีเข้าร่วม" },
  { id: "faq", label: "คำถามที่พบบ่อย" },
];

const wrap = "mx-auto w-[min(74rem,calc(100%-2rem))] sm:w-[min(74rem,calc(100%-3rem))]";
const btn = "inline-flex min-h-12 items-center justify-center rounded-lg border px-5 py-3 text-center font-bold transition";
const ext = { target: "_blank", rel: "noreferrer" } as const;

function Check({ className = "" }: { className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" className={className} aria-hidden><path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** Internal paths and #anchors open in the same tab, other links in a new one. */
const target = (href: string) => (href.startsWith("/") || href.startsWith("#") ? {} : ext);

function BrandCard({ b, contact }: { b: PsBrand; contact: string }) {
  const href = linkHref(b.link) || contact;
  const href2 = linkHref(b.btn2_link ?? "");
  const label2 = (b.btn2_label ?? "").trim();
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
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="min-w-[12rem] flex-1">
          <h3 className="text-lg font-bold" style={{ color: C.ink }}>{b.name}</h3>
          <p className="text-sm" style={{ color: C.muted }}>{b.desc?.trim() || PS_BRAND_DESC}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {label2 && href2 && (
            <a href={href2} {...target(href2)} className={`${btn} min-h-10 border-transparent px-4 py-2 text-sm text-white hover:bg-[#064631]`} style={{ background: C.green }}>{label2}</a>
          )}
          <a href={href} {...target(href)} className={`${btn} min-h-10 bg-white px-4 py-2 text-sm hover:bg-[#f1f7f3]`} style={{ borderColor: C.green, color: C.green }}>{b.btn_label?.trim() || `สอบถาม ${b.name}`}</a>
        </div>
      </div>
    </article>
  );
}

export default function PeoplesSolar() {
  const ps = usePeoplesSolar();
  const s = useSiteSettings();
  const contact = linkHref(ps.contact_url) || linkHref(s.company.line_oa_url) || PS_DEFAULT_CONTACT;
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const total = ps.eligibility.length;
  const done = ps.eligibility.filter((_, i) => checked[i]).length;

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
            {SECTIONS.filter((x) => x.id !== "ssc-credit" || ps.credit_show).map((x) => <a key={x.id} href={`#${x.id}`} className="hover:underline" style={{ textDecorationColor: C.green }}>{x.label}</a>)}
          </nav>
          <span className="hidden shrink-0 sm:block"><a href="#register" className={`${btn} min-h-10 border-transparent py-2 text-sm text-white hover:bg-[#064631]`} style={{ background: C.green }}>ลงทะเบียนโครงการ</a></span>
        </div>
      </div>

      {/* hero */}
      <section className="flex min-h-[35rem] items-center text-white" style={{ background: heroBg }}>
        <div className={wrap}>
          <div className="w-full max-w-[40rem] py-16 sm:py-20">
            {ps.updated_label && <p className="mb-4 text-sm font-bold tracking-wide" style={{ color: "#bde991" }}>{ps.updated_label}</p>}
            <h1 className="whitespace-pre-line text-4xl font-black leading-tight sm:text-5xl">{ps.hero_title}</h1>
            <p className="mt-3 flex items-baseline gap-4">
              <span className="text-6xl font-black tracking-tight sm:text-8xl" style={{ color: C.gold }}>{ps.hero_amount}</span>
              <span className="text-2xl font-bold" style={{ color: C.gold }}>{ps.hero_unit}</span>
            </p>
            <p className="mt-5 max-w-xl whitespace-pre-line text-white/90">{ps.hero_text}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#register" className={`${btn} border-transparent hover:brightness-95`} style={{ background: C.gold, color: C.deep }}>{ps.hero_btn_register}</a>
              <a href="#promotions" className={`${btn} border-[#c4e1d5] bg-transparent text-white hover:bg-white/10`}>{withCount(ps.hero_btn_promo, ps.brands.length)}</a>
            </div>
            {ps.hero_note && <p className="mt-4 text-xs text-white/75">{ps.hero_note}</p>}
          </div>
        </div>
      </section>

      {/* key facts */}
      <section style={{ background: C.deep }} className="text-white">
        <div className={`${wrap} grid divide-y divide-white/15 sm:grid-cols-3 sm:divide-x sm:divide-y-0`}>
          {ps.facts.map(({ value: a, label: b }, i) => (
            <div key={i} className="py-6 sm:px-8 sm:first:pl-0">
              <p className="text-2xl font-black" style={{ color: C.gold }}>{a}</p>
              <p className="text-sm text-white/80">{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* promotions */}
      <section id="promotions" className="scroll-mt-32 py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{withCount(ps.promo_title, ps.brands.length)}</h2>
          <p className="mt-2 max-w-xl" style={{ color: C.muted }}>{ps.promo_text}</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {ps.brands.map((b, i) => <BrandCard key={i} b={b} contact={contact} />)}
          </div>
          {ps.promo_note && <p className="mt-6 rounded-lg border-l-4 px-4 py-3 text-sm" style={{ background: "#fdf6e3", borderColor: "#e0b04a", color: C.muted }}>{ps.promo_note}</p>}
        </div>
      </section>

      {/* SSC credit */}
      {ps.credit_show && <section id="ssc-credit" className="scroll-mt-32 pb-16 sm:pb-20">
        <div className={wrap}>
          <div className="grid gap-8 rounded-2xl p-7 text-white sm:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center" style={{ background: `linear-gradient(135deg, ${C.deep}, ${C.green})` }}>
            <div>
              <p className="text-sm font-bold" style={{ color: "#bde991" }}>{ps.credit_eyebrow}</p>
              <h2 className="mt-2 whitespace-pre-line text-3xl font-black leading-tight sm:text-4xl">{ps.credit_title}</h2>
              <p className="mt-4 whitespace-pre-line text-white/85">{ps.credit_text}</p>
              <a href={contact} {...ext} className={`${btn} mt-6 border-transparent hover:brightness-95`} style={{ background: C.gold, color: C.deep }}>{ps.credit_btn}</a>
              {ps.credit_note && <p className="mt-4 text-xs text-white/70">{ps.credit_note}</p>}
            </div>
            <div className="grid gap-4">
              <div className="rounded-xl border border-white/15 bg-white/5 p-6">
                <p className="text-4xl font-black sm:text-5xl" style={{ color: C.gold }}>{ps.credit_amount}</p>
                <p className="mt-1 text-sm text-white/80">{ps.credit_amount_label}</p>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/15 bg-white/5 p-6">
                <p className="text-4xl font-black" style={{ color: C.gold }}>{ps.credit_term}</p>
                <p className="text-sm text-white/80">{ps.credit_term_label}</p>
              </div>
            </div>
          </div>
        </div>
      </section>}

      {/* cost example */}
      <section className="py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{ps.cost_title}</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>{ps.cost_text}</p>
          <div className="mt-8 overflow-x-auto rounded-xl border bg-white" style={{ borderColor: C.line }}>
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead style={{ background: "#e6f0ea" }}>
                <tr>{["ขนาดระบบ", "ราคาอ้างอิง", "เงินสนับสนุนสูงสุด", "ค่าใช้จ่ายสุทธิตัวอย่าง"].map((h) => <th key={h} className="px-5 py-4 font-bold">{h}</th>)}</tr>
              </thead>
              <tbody>
                {ps.cost_rows.map((r, i) => (
                  <tr key={i} className="border-t" style={{ borderColor: C.line }}>
                    <td className="px-5 py-4 font-bold">{r.size}</td>
                    <td className="px-5 py-4" style={{ color: C.muted }}>{r.ref}</td>
                    <td className="px-5 py-4" style={{ color: C.muted }}>{r.max}</td>
                    <td className="px-5 py-4 text-lg font-black" style={{ color: C.green }}>{r.net}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs" style={{ color: C.muted }}>{ps.cost_note}</p>
        </div>
      </section>

      {/* eligibility */}
      <section id="eligibility" className="scroll-mt-32 py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{ps.elig_title}</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>{ps.elig_text}</p>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="mb-3 text-lg font-bold">คุณสมบัติผู้เข้าร่วม</h3>
              <ul className="divide-y divide-[#dce7e0]">
                {ps.eligibility.map((t, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-3 py-3 text-sm">
                      <input type="checkbox" checked={!!checked[i]} onChange={() => setChecked((p) => ({ ...p, [i]: !p[i] }))} className="mt-0.5 h-5 w-5 shrink-0" style={{ accentColor: C.green }} />
                      <span>{t}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-4 rounded-lg px-4 py-3 text-sm font-bold" style={{ background: C.light, color: done === total ? C.green : C.ink }}>
                เช็กแล้ว {done} จาก {total} ข้อ{done === total && total > 0 && " · พร้อมลงทะเบียน"}
              </p>
            </div>
            <div className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
              <h3 className="mb-3 text-lg font-bold">ข้อมูลที่ต้องเตรียม</h3>
              <ul className="divide-y divide-[#dce7e0]">
                {ps.prepare.map((t, i) => (
                  <li key={i} className="flex items-start gap-3 py-3 text-sm"><Check className="mt-0.5 h-5 w-5 shrink-0 text-[#075b40]" /><span>{t}</span></li>
                ))}
              </ul>
              <p className="mt-4 rounded-lg border-l-4 px-4 py-3 text-sm" style={{ background: "#fdf6e3", borderColor: "#e0b04a", color: C.muted }}>
                ผู้รับสวัสดิการแห่งรัฐควรพิจารณาเงื่อนไขสละสิทธิช่วยเหลือค่าไฟทุกมิเตอร์ 20 ปี และข้อจำกัดที่ผูกกับมิเตอร์ที่ติดตั้ง ก่อนสมัคร
              </p>
            </div>
          </div>
          <h3 className="mt-10 text-xl font-bold">กำหนดเวลาสำคัญ</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {ps.deadlines.map((d, i) => (
              <div key={i} className="border-l-4 px-4 py-2" style={{ borderColor: C.green }}>
                <p className="text-xl font-black" style={{ color: C.green }}>{d.value}</p>
                <p className="text-sm" style={{ color: C.muted }}>{d.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* steps */}
      <section id="steps" className="scroll-mt-32 py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{ps.steps_title}</h2>
          <p className="mt-2 text-sm" style={{ color: C.muted }}>{ps.steps_text}</p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ps.steps.map((x, i) => (
              <li key={i} className="rounded-xl border bg-white p-6" style={{ borderColor: C.line }}>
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
          <h2 className="text-3xl font-black sm:text-4xl">{ps.reg_title}</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/80">{ps.reg_text}</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {ps.utilities.map((u, i) => (
              <div key={i} className="rounded-xl border border-white/15 bg-white/5 p-6">
                <h3 className="text-xl font-bold">{u.name}</h3>
                <p className="mt-2 text-sm text-white/80">{u.area}</p>
                <p className="text-sm text-white/80">{u.call}</p>
                <a href={linkHref(u.url)} {...ext} className={`${btn} mt-5 min-h-11 border-transparent bg-white py-2 text-sm hover:bg-[#f1f7f3]`} style={{ color: C.green }}>{u.btn}</a>
                <p className="mt-3 text-xs text-white/60">{u.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs text-white/70">{ps.reg_note}</p>
        </div>
      </section>

      {/* more info */}
      <section className="py-16 sm:py-20">
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{ps.more_title}</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {ps.more.map((x, i) => (
              <div key={i} className="rounded-xl border p-6 shadow-sm" style={{ borderColor: C.line }}>
                <h3 className="text-lg font-bold">{x.title}</h3>
                <p className="mt-2 whitespace-pre-line text-sm" style={{ color: C.muted }}>{x.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-32 py-16 sm:py-20" style={{ background: C.light }}>
        <div className={wrap}>
          <h2 className="text-3xl font-black sm:text-4xl">{ps.faq_title}</h2>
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
            {ps.sources.filter((x) => x.label.trim()).map((x, i) => <a key={i} href={linkHref(x.url)} {...ext} className="rounded-md border bg-white px-3 py-1.5 text-xs underline" style={{ borderColor: C.line, color: C.green }}>{x.label}</a>)}
          </div>
          {ps.checked_label && <p className="mt-4 text-xs" style={{ color: C.muted }}>{ps.checked_label}</p>}
        </div>
      </section>

    </div>
  );
}
