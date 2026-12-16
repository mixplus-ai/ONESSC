import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BoxIcon, CameraIcon, ChatIcon, CheckCircleIcon, FileIcon, ImageIcon, SearchIcon, ShieldIcon, TruckIcon, WrenchIcon } from "../../components/icons";
import { ButtonLink, cx } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { PRODUCT_TYPES, type ProductType } from "../../lib/claims";
import { DEFAULT_CLAIM_GUIDE, useClaimGuide, videoEmbed, type GuidePhoto, type GuideStep, type StepIcon } from "../../lib/claimGuide";
import { useSiteSettings } from "../../lib/content";

const ICONS: Record<StepIcon, typeof SearchIcon> = { check: SearchIcon, camera: CameraIcon, form: FileIcon, team: WrenchIcon, truck: TruckIcon, done: CheckCircleIcon, box: BoxIcon, chat: ChatIcon, shield: ShieldIcon };

/** Claim steps as a timeline: horizontal with a connecting line on wide screens, vertical on phones. */
export function StepTimeline({ steps }: { steps: GuideStep[] }) {
  const n = steps.length;
  return (
    <>
      <style>{`@media (min-width:1024px){.claim-tl{grid-template-columns:repeat(${Math.max(n, 1)},minmax(0,1fr))}}`}</style>
      <ol className="claim-tl relative mt-8 grid gap-8 lg:gap-3">
        {steps.map((x, i) => {
          const Icon = ICONS[x.icon ?? DEFAULT_CLAIM_GUIDE.steps[i]?.icon ?? "check"] ?? SearchIcon;
          const last = i === n - 1;
          return (
            <li key={i} className="relative flex gap-4 lg:flex-col lg:items-center lg:text-center">
              {!last && <span aria-hidden className="absolute left-10 top-20 -bottom-8 w-1 -translate-x-1/2 rounded bg-gradient-to-b from-sun-400 to-navy-200 lg:left-1/2 lg:top-10 lg:bottom-auto lg:h-1 lg:w-[calc(100%+0.75rem)] lg:translate-x-0 lg:bg-gradient-to-r" />}
              <div className="relative z-10 shrink-0">
                <span className={cx("grid h-20 w-20 place-items-center overflow-hidden rounded-full shadow-md ring-4 ring-white", last ? "bg-green-600 text-white" : i % 2 ? "bg-sun-500 text-navy-950" : "bg-navy-800 text-white")}>
                  {x.image_url ? <img src={x.image_url} alt="" className="h-full w-full object-cover" /> : <Icon className="h-9 w-9" />}
                </span>
                <span className="absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full bg-white text-sm font-bold text-navy-900 shadow ring-1 ring-slate-200">{i + 1}</span>
              </div>
              <div className="pt-2 lg:pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-sun-600">ขั้นตอนที่ {i + 1}</p>
                <h3 className="mt-0.5 font-semibold text-navy-900">{x.title}</h3>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{x.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function PhotoCard({ p, n }: { p: GuidePhoto; n: number }) {
  return (
    <figure className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
      {p.image_url ? (
        <a href={p.image_url} target="_blank" rel="noreferrer"><img src={p.image_url} alt={p.caption} loading="lazy" className="aspect-[4/3] w-full bg-slate-50 object-contain" /></a>
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center bg-[repeating-linear-gradient(45deg,#f8fafc,#f8fafc_10px,#f1f5f9_10px,#f1f5f9_20px)] text-slate-400">
          <span className="flex flex-col items-center gap-1 text-xs"><ImageIcon className="h-8 w-8" />รูปที่ต้องถ่าย</span>
        </div>
      )}
      <figcaption className="flex gap-2 p-3 text-sm text-slate-700">
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sun-500 text-xs font-bold text-navy-950">{n}</span>
        {p.caption}
      </figcaption>
    </figure>
  );
}

export default function ClaimHowTo() {
  const g = useClaimGuide();
  const s = useSiteSettings();
  const { session } = useAuth();
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("type") as ProductType | null;
  const [type, setTypeState] = useState<ProductType>(PRODUCT_TYPES.some((t) => t.key === fromUrl) ? fromUrl! : "inverter");
  const setType = (t: ProductType) => {
    setTypeState(t);
    setParams((p) => { p.set("type", t); return p; }, { replace: true });
  };
  const t = g.types.find((x) => x.key === type) ?? g.types[0];
  const label = PRODUCT_TYPES.find((x) => x.key === type)?.label ?? "";
  useEffect(() => {
    if (window.location.hash === "#types") setTimeout(() => document.getElementById("types")?.scrollIntoView({ behavior: "smooth" }), 300);
  }, []);
  const typeVideo = t.video_url ? videoEmbed(t.video_url) : null;
  const video = g.video_url ? videoEmbed(g.video_url) : null;

  return (
    <div className="container-x py-12">
      <div className="mx-auto max-w-5xl">
        <nav className="text-sm text-slate-500"><Link to="/claims" className="hover:underline">แจ้งเคลม</Link> / วิธีการเคลมสินค้า</nav>
        <div className="mt-4 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-sun-500/15 text-sun-600"><WrenchIcon className="h-7 w-7" /></span>
          <h1 className="mt-3 text-3xl font-bold text-navy-900">วิธีการเคลมสินค้า</h1>
          {g.intro && <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-slate-600">{g.intro}</p>}
        </div>

        {video && (
          <div className="mx-auto mt-8 max-w-3xl overflow-hidden rounded-2xl shadow-sm ring-1 ring-slate-200">
            <iframe src={video} title="วิดีโอวิธีการเคลมสินค้า" className="aspect-video w-full" allowFullScreen loading="lazy" />
          </div>
        )}

        <section className="mt-12">
          <h2 className="text-xl font-bold text-navy-900">ขั้นตอนการเคลม</h2>
          <StepTimeline steps={g.steps} />
        </section>

        {g.prepare.length > 0 && (
          <section className="mt-12 rounded-2xl bg-navy-900 p-6 text-white sm:p-8">
            <h2 className="text-xl font-bold">สิ่งที่ต้องเตรียมก่อนแจ้งเคลม</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {g.prepare.map((x, i) => (
                <li key={i} className="flex gap-2 text-sm text-slate-100"><span className="text-sun-400">✓</span>{x}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-12" id="types">
          <h2 className="text-xl font-bold text-navy-900">การตรวจสอบและรูปตัวอย่าง แยกตามประเภทสินค้า</h2>
          <p className="mt-1 text-sm text-slate-500">เลือกประเภทสินค้าที่จะเคลม</p>
          <div className="mt-4 flex flex-wrap gap-2" role="tablist">
            {PRODUCT_TYPES.map((x) => (
              <button key={x.key} type="button" role="tab" aria-selected={type === x.key} onClick={() => setType(x.key)}
                className={cx("rounded-xl px-4 py-2 text-sm font-semibold ring-1", type === x.key ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-navy-300")}>
                {x.label}{g.types.find((y) => y.key === x.key)?.video_url ? " ▶" : ""}
              </button>
            ))}
          </div>

          {t.video_url && (
            <div className="mt-6">
              <h3 className="font-semibold text-navy-900">คลิปวิธีลงทะเบียนและแจ้งเคลม ({label})</h3>
              {typeVideo ? (
                <div className="mt-3 max-w-3xl overflow-hidden rounded-2xl shadow-sm ring-1 ring-slate-200">
                  <iframe key={typeVideo} src={typeVideo} title={`คลิปวิธีลงทะเบียน ${label}`} className="aspect-video w-full" allowFullScreen loading="lazy" />
                </div>
              ) : (
                <a href={t.video_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700">▶ ดูคลิป {label}</a>
              )}
            </div>
          )}

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h3 className="font-semibold text-navy-900">1. ตรวจสอบเบื้องต้น ({label})</h3>
              <ol className="mt-3 space-y-2">
                {t.checks.map((x, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-700"><span className="font-semibold text-navy-700">{i + 1}.</span>{x}</li>
                ))}
              </ol>
            </div>
            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h3 className="font-semibold text-navy-900">2. ข้อมูลที่ต้องกรอกในแบบฟอร์ม</h3>
              <ul className="mt-3 space-y-2">
                {t.info.map((x, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-700"><span className="text-green-600">✓</span>{x}</li>
                ))}
              </ul>
            </div>
          </div>
          {t.note && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">{t.note}</p>}

          {t.photos.length > 0 && (
            <div className="mt-6">
              <h3 className="font-semibold text-navy-900">3. รูปที่ต้องถ่ายและแนบ ({label})</h3>
              <p className="mt-1 text-sm text-slate-500">ถ่ายให้ชัด เห็นตัวเลข S/N ครบ ไม่เบลอ ไม่มีแสงสะท้อน กดที่รูปเพื่อดูขนาดเต็ม</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {t.photos.map((p, i) => <PhotoCard key={i} p={p} n={i + 1} />)}
              </div>
            </div>
          )}
        </section>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/app/claims/new" variant="sun">แจ้งเคลมเลย</ButtonLink>
          <ButtonLink to="/app/warranty" variant="secondary">ตรวจสอบประกันด้วย S/N</ButtonLink>
          <ButtonLink to="/app/claims" variant="secondary">ติดตามสถานะเคลม</ButtonLink>
          {s.company.line_oa_url && <ButtonLink to={s.company.line_oa_url} variant="ghost">คุยกับฝ่ายบริการทาง LINE</ButtonLink>}
        </div>
        {g.footer_note && <p className="mt-4 text-center text-sm text-slate-500">{g.footer_note}</p>}
        {!session && <p className="mt-2 text-center text-sm text-slate-500">ต้องเข้าสู่ระบบก่อนแจ้งเคลม ยังไม่มีบัญชี? สมัครสมาชิกได้ฟรีด้วยอีเมล</p>}
      </div>
    </div>
  );
}
