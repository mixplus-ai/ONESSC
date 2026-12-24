// Admin editor for the home page blocks (site_settings.home.sections).
import { lazy, Suspense, useState, type ReactNode } from "react";
import { FileUpload, GalleryUpload, ImageUpload } from "../../../components/ImageUpload";
import { HomeSections } from "../../../components/home/Sections";
import { Badge, Button, Field, Input, Modal, Select, Textarea, cx } from "../../../components/ui";
import { uploadSiteImage, useRows } from "../../../lib/content";
import { supabase } from "../../../lib/supabase";
import type { PortfolioProject } from "../../../lib/types";
import {
  ANIM_LABEL, BG_LABEL, ICON_LABEL, SECTION_TYPES, newSection, sectionLabel, uid,
  type Anim, type Bg, type Btn, type HomeSection, type IconKey, type SectionType,
  type Width,
} from "../../../lib/homeSections";
import { PRESETS, wrapInSection } from "../../../lib/site/blocks";
import { countNodes, emptyDoc, type SiteDoc, type SiteNode } from "../../../lib/site/model";

const FreeEditor = lazy(() => import("./site/FreeEditor"));
/** Starting layouts for a free-design block (real, editable blocks). */
const FREE_TEMPLATES = PRESETS.filter((p) => ["hero", "slider", "slider-fade", "slider-3", "slider-marquee", "split", "section-3", "section-2", "cta"].includes(p.key));
/** A template as page content: blocks that are not sections get a section around them. */
const templateRoot = (make: () => SiteNode): SiteNode[] => {
  const n = make();
  if (n.type === "section") return [n];
  const s = wrapInSection(n);
  // sliders sit edge to edge across the screen; the 3-image gallery keeps the normal page margins
  if (n.type === "slider" && (n.props.perView ?? 1) === 1 || n.props.mode === "marquee") s.styles = { ...s.styles, padding: undefined, contentWidth: undefined };
  else s.styles = { ...s.styles, padding: { t: 32, r: 24, b: 32, l: 24 } };
  return [s];
};

const FEED_HINT: Partial<Record<SectionType, string>> = {
  about: "ข้อความดึงจากแท็บ “ข้อมูลบริษัท → เกี่ยวกับเรา”",
  products: "แสดงลิงก์สินค้า/โปรโมชั่น และรอบอบรมที่กำลังจะมาถึง",
  shop: "ช่องค้นหา + ไอคอนหมวดสินค้า + สินค้าที่ติดดาว “แนะนำ” ในเมนูสินค้า",
  training: "การ์ดดึงจากรอบอบรมที่เปิดรับสมัคร",
  portfolio: "เพิ่ม/แก้ผลงานที่เมนู “ผลงาน” แล้วเลือกผลงานที่จะแสดงบนหน้านี้ด้านบน",
  team: "รายชื่อแก้ที่เมนู “ทีมงาน”",
  contact: "ที่อยู่ เบอร์ และแผนที่ แก้ที่แท็บ “ข้อมูลบริษัท”",
  ad: "รูปโฆษณาแก้ที่แท็บ “โฆษณา”",
};

const VIDEO_ACCEPT = "video/mp4,video/webm";
const VIDEO_HINT = "อัปโหลดไฟล์ MP4/WebM ไม่เกิน 50 MB (ไฟล์สั้น 10–30 วินาทีโหลดเร็วที่สุด) หรือวางลิงก์ YouTube / Vimeo";

/** Short text shown on a collapsed block row. */
function summary(s: HomeSection): string {
  if ("title" in s && s.title) return s.title;
  if (s.type === "ad") return s.placement === "home_top" ? "ช่องโฆษณาบน" : "ช่องโฆษณากลาง";
  if (s.type === "modules") return s.items.map((x) => x.title).join(" · ");
  return "";
}

const PAGE_NAME = { home: "หน้าแรก", about: "หน้าเกี่ยวกับเรา" } as const;

export function HomeBuilder({ value, onChange, onReset, page = "home", name }: { value: HomeSection[]; onChange: (v: HomeSection[]) => void; onReset?: () => void; page?: keyof typeof PAGE_NAME; name?: string }) {
  const pageName = name ?? PAGE_NAME[page];
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<number | null>(null); // insert position
  const [preview, setPreview] = useState(false);

  const patch = (id: string, p: Partial<HomeSection>) => onChange(value.map((s) => (s.id === id ? ({ ...s, ...p } as HomeSection) : s)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const [designing, setDesigning] = useState<string | null>(null); // free block open in the drag-and-drop editor
  const insert = (type: SectionType, doc?: SiteDoc, title?: string) => {
    let s = newSection(type);
    if (s.type === "free" && doc) s = { ...s, doc, title: title ?? s.title };
    const at = adding ?? value.length;
    onChange([...value.slice(0, at), s, ...value.slice(at)]);
    setAdding(null);
    setOpen(s.id);
    if (s.type === "free") setDesigning(s.id);
  };
  const designingBlock = value.find((x) => x.id === designing);
  const duplicate = (i: number) => {
    const copy = { ...structuredClone(value[i]), id: uid() };
    onChange([...value.slice(0, i + 1), copy, ...value.slice(i + 1)]);
    setOpen(copy.id);
  };
  const remove = (i: number) => {
    if (!confirm(`ลบบล็อก “${sectionLabel(value[i].type)}”?`)) return;
    onChange(value.filter((_, n) => n !== i));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-navy-50 p-4 ring-1 ring-navy-100">
        <p className="max-w-2xl text-sm text-navy-800">
          {pageName}ประกอบด้วยบล็อกเรียงจากบนลงล่าง กด <b>เพิ่มบล็อก</b> เพื่อใส่ภาพ วิดีโอ ตัวเลข การ์ด หรือแกลเลอรี ใช้ลูกศรสลับลำดับ กดชื่อบล็อกเพื่อแก้ไข แล้วกด <b>บันทึกทั้งหมด</b>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPreview(true)}>ดูตัวอย่าง</Button>
          <Button onClick={() => setAdding(value.length)}>+ เพิ่มบล็อก</Button>
        </div>
      </div>

      <ol className="space-y-2">
        {value.map((s, i) => {
          const isOpen = open === s.id;
          return (
            <li key={s.id} className={cx("rounded-2xl bg-white ring-1", isOpen ? "ring-navy-300 shadow-sm" : "ring-slate-200", s.hidden && "opacity-60")}>
              <div className="flex items-center gap-2 px-3 py-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-navy-900">{sectionLabel(s.type)}</span>
                    {s.hidden && <Badge>ซ่อนอยู่</Badge>}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{summary(s) || FEED_HINT[s.type] || ""}</span>
                </button>
                <div className="flex shrink-0 items-center">
                  <IconBtn label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)}>↑</IconBtn>
                  <IconBtn label="เลื่อนลง" disabled={i === value.length - 1} onClick={() => move(i, 1)}>↓</IconBtn>
                  <IconBtn label={s.hidden ? "แสดง" : "ซ่อน"} onClick={() => patch(s.id, { hidden: !s.hidden })}>{s.hidden ? "◌" : "◉"}</IconBtn>
                  <IconBtn label="ทำสำเนา" onClick={() => duplicate(i)}>⧉</IconBtn>
                  <IconBtn label="ลบ" onClick={() => remove(i)} danger>✕</IconBtn>
                </div>
              </div>
              {isOpen && (
                <div className="space-y-4 border-t border-slate-100 px-4 py-4">
                  <Editor s={s} set={(p) => patch(s.id, p)} onDesign={() => setDesigning(s.id)} />
                  {s.type !== "free" && <StyleRow s={s} set={(p) => patch(s.id, p)} />}
                  <div className="flex justify-between gap-2">
                    <button type="button" className="text-sm font-medium text-navy-700 hover:underline" onClick={() => setAdding(i + 1)}>+ เพิ่มบล็อกใต้บล็อกนี้</button>
                    <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setOpen(null)}>ย่อ</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!value.length && <p className="rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-500">ยังไม่มีบล็อก กด “เพิ่มบล็อก”</p>}

      {onReset && (
        <div className="flex justify-end">
          <button type="button" className="text-xs text-slate-500 hover:text-red-600 hover:underline" onClick={() => { if (confirm(`คืนค่า${pageName}เป็นแบบเริ่มต้น? บล็อกที่เพิ่มเองจะหายเมื่อกดบันทึก`)) { onReset(); setOpen(null); } }}>
            คืนค่า{pageName}เริ่มต้น
          </button>
        </div>
      )}

      <Modal open={adding !== null} onClose={() => setAdding(null)} title="เพิ่มบล็อก" wide>
        <div className="mb-5">
          <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">ออกแบบอิสระ (ลากวาง)</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <button type="button" onClick={() => insert("free")} className="rounded-xl bg-amber-50 p-3 text-left ring-1 ring-sun-300 transition hover:bg-amber-100">
              <span className="block font-medium text-navy-900">ออกแบบเองแบบลากวาง (ว่าง)</span>
              <span className="mt-0.5 block text-xs text-slate-600">เริ่มจากหน้าว่าง ลาก Section กล่อง ข้อความ รูป ปุ่ม มาวางเอง</span>
            </button>
            {FREE_TEMPLATES.map((t) => (
              <button key={t.key} type="button" onClick={() => insert("free", { ...emptyDoc(), root: { ...emptyDoc().root, children: templateRoot(t.make) } }, t.label)} className="rounded-xl p-3 text-left ring-1 ring-amber-200 transition hover:bg-amber-50 hover:ring-sun-300">
                <span className="block font-medium text-navy-900">ลากวาง: {t.label}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{t.desc} แก้ได้ทุกชิ้น</span>
              </button>
            ))}
          </div>
        </div>
        {(["ออกแบบเอง", "ดึงข้อมูลจากระบบ"] as const).map((g) => (
          <div key={g} className="mb-5">
            <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{g}</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SECTION_TYPES.filter((t) => t.group === g).map((t) => (
                <button key={t.type} type="button" onClick={() => insert(t.type)} className="rounded-xl p-3 text-left ring-1 ring-slate-200 transition hover:bg-navy-50 hover:ring-navy-300">
                  <span className="block font-medium text-navy-900">{t.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{t.desc}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </Modal>

      {designingBlock?.type === "free" && (
        <Suspense fallback={null}>
          <FreeEditor
            title={designingBlock.title}
            doc={designingBlock.doc}
            onApply={(doc) => patch(designingBlock.id, { doc })}
            onClose={() => setDesigning(null)}
          />
        </Suspense>
      )}

      {preview && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={`ตัวอย่าง${pageName}`}>
          <div className="flex items-center justify-between gap-3 bg-navy-900 px-4 py-2 text-white">
            <span className="text-sm">ตัวอย่าง{pageName} (ยังไม่บันทึก)</span>
            <button type="button" onClick={() => setPreview(false)} className="rounded-lg bg-white/10 px-3 py-1 text-sm hover:bg-white/20">ปิดตัวอย่าง</button>
          </div>
          <div className="flex-1 overflow-y-auto" id="home-preview">
            <HomeSections sections={value} />
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({ children, label, onClick, disabled, danger }: { children: ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}
      className={cx("grid h-8 w-8 place-items-center rounded-lg text-sm text-slate-500 hover:bg-slate-100 disabled:opacity-30", danger && "hover:bg-red-50 hover:text-red-600")}>
      {children}
    </button>
  );
}

function StyleRow({ s, set }: { s: HomeSection; set: (p: Partial<HomeSection>) => void }) {
  return (
    <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
      {s.type !== "hero" && s.type !== "ad" && (
        <Field label="สีพื้นหลัง">
          <Select value={s.bg ?? ""} onChange={(e) => set({ bg: (e.target.value || undefined) as Bg | undefined })}>
            <option value="">ค่าเริ่มต้น</option>
            {(Object.keys(BG_LABEL) as Bg[]).map((k) => <option key={k} value={k}>{BG_LABEL[k]}</option>)}
          </Select>
        </Field>
      )}
      {s.type !== "ad" && (
        <Field label="แอนิเมชันตอนเลื่อนถึง">
          <Select value={s.anim ?? "fade-up"} onChange={(e) => set({ anim: e.target.value as Anim })}>
            {(Object.keys(ANIM_LABEL) as Anim[]).map((k) => <option key={k} value={k}>{ANIM_LABEL[k]}</option>)}
          </Select>
        </Field>
      )}
    </div>
  );
}

// --- small field helpers ----------------------------------------------------
const T = ({ label, value, on, hint, area }: { label: string; value: string; on: (v: string) => void; hint?: string; area?: boolean }) => (
  <Field label={label} hint={hint}>
    {area ? <Textarea rows={3} value={value} onChange={(e) => on(e.target.value)} /> : <Input value={value} onChange={(e) => on(e.target.value)} />}
  </Field>
);

function Heads({ s, set, sub = true }: { s: { eyebrow?: string; title: string; subtitle?: string }; set: (p: Record<string, string>) => void; sub?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {"eyebrow" in s && <T label="ข้อความเล็กเหนือหัวข้อ" value={s.eyebrow ?? ""} on={(v) => set({ eyebrow: v })} />}
      <T label="หัวข้อ" value={s.title} on={(v) => set({ title: v })} />
      {sub && "subtitle" in s && <div className="sm:col-span-2"><T label="คำอธิบาย" value={s.subtitle ?? ""} on={(v) => set({ subtitle: v })} area /></div>}
    </div>
  );
}

function Buttons({ value, on, max = 3 }: { value: Btn[]; on: (v: Btn[]) => void; max?: number }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">ปุ่ม</p>
      {value.map((b, i) => (
        <div key={i} className="flex gap-2">
          <Input placeholder="ข้อความปุ่ม" value={b.label} onChange={(e) => on(value.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} />
          <Input placeholder="/products หรือ https://…" value={b.href} onChange={(e) => on(value.map((x, n) => (n === i ? { ...x, href: e.target.value } : x)))} />
          <IconBtn label="ลบปุ่ม" danger onClick={() => on(value.filter((_, n) => n !== i))}>✕</IconBtn>
        </div>
      ))}
      {value.length < max && <button type="button" className="text-sm font-medium text-navy-700 hover:underline" onClick={() => on([...value, { label: "ปุ่มใหม่", href: "/" }])}>+ เพิ่มปุ่ม</button>}
    </div>
  );
}

/** Repeating items (cards, stats, modules, slides) with add / remove / move. */
function Items<X>({ value, on, blank, render, title, max = 12 }: { value: X[]; on: (v: X[]) => void; blank: () => X; render: (x: X, set: (p: Partial<X>) => void, i: number) => ReactNode; title: string; max?: number }) {
  const mv = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j], next[i]];
    on(next);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">{title}</p>
      {value.map((x, i) => (
        <div key={i} className="rounded-xl p-3 ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">ลำดับ {i + 1}</span>
            <div className="flex">
              <IconBtn label="เลื่อนขึ้น" disabled={i === 0} onClick={() => mv(i, -1)}>↑</IconBtn>
              <IconBtn label="เลื่อนลง" disabled={i === value.length - 1} onClick={() => mv(i, 1)}>↓</IconBtn>
              <IconBtn label="ลบ" danger onClick={() => on(value.filter((_, n) => n !== i))}>✕</IconBtn>
            </div>
          </div>
          {render(x, (p) => on(value.map((y, n) => (n === i ? { ...y, ...p } : y))), i)}
        </div>
      ))}
      {value.length < max && <button type="button" className="text-sm font-medium text-navy-700 hover:underline" onClick={() => on([...value, blank()])}>+ เพิ่ม</button>}
    </div>
  );
}

const Video = ({ label = "วิดีโอ", value, on }: { label?: string; value: string; on: (v: string) => void }) => (
  <Field label={label} hint={VIDEO_HINT}>
    <FileUpload folder="home-video" accept={VIDEO_ACCEPT} maxMb={50} upload={uploadSiteImage} value={value} onChange={on} />
  </Field>
);
const Img = ({ label = "รูปภาพ", value, on, hint }: { label?: string; value: string; on: (v: string) => void; hint?: string }) => (
  <Field label={label} hint={hint}><ImageUpload folder="home" value={value} onChange={on} /></Field>
);

// --- per-type editors ---------------------------------------------------------
function Editor({ s, set, onDesign }: { s: HomeSection; set: (p: Partial<HomeSection>) => void; onDesign: () => void }) {
  const p = set as (p: Record<string, unknown>) => void;
  switch (s.type) {
    case "free": {
      const blocks = countNodes(s.doc.root) - 1;
      return (
        <div className="space-y-3">
          <Field label="ชื่อบล็อก (เห็นเฉพาะในรายการนี้)"><Input value={s.title} onChange={(e) => p({ title: e.target.value })} /></Field>
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
            <p className="flex-1 text-sm text-slate-700">{blocks ? `มีองค์ประกอบ ${blocks} ชิ้น` : "ยังว่างอยู่"} · ลากวาง แก้ข้อความ รูป สี ระยะห่าง และตั้งค่าแยก Desktop / Tablet / มือถือ</p>
            <Button onClick={onDesign}>เปิด Editor ลากวาง</Button>
          </div>
        </div>
      );
    }
    case "hero":
      return (
        <div className="space-y-4">
          <Items title="ภาพ/วิดีโอพื้นหลัง (ใส่มากกว่า 1 ชุดจะเป็นสไลด์เปลี่ยนทุก 7 วินาที)" value={s.slides} on={(v) => p({ slides: v })} max={6}
            blank={() => ({ image_url: "", video_url: "" })}
            render={(x, u) => (
              <div className="grid gap-3 md:grid-cols-2">
                <Img label="ภาพ" hint="แนะนำ 1920×1080 px ใช้เป็นภาพปกระหว่างโหลดวิดีโอด้วย" value={x.image_url} on={(v) => u({ image_url: v })} />
                <Video label="วิดีโอพื้นหลัง (ไม่บังคับ)" value={x.video_url} on={(v) => u({ video_url: v })} />
              </div>
            )} />
          <div className="grid gap-3 sm:grid-cols-2">
            <T label="ป้ายเล็กเหนือหัวข้อ" value={s.badge} on={(v) => p({ badge: v })} />
            <T label="หัวข้อหลัก" value={s.title} on={(v) => p({ title: v })} />
            <div className="sm:col-span-2"><T label="ข้อความรอง" value={s.subtitle} on={(v) => p({ subtitle: v })} area /></div>
          </div>
          <Buttons value={s.buttons} on={(v) => p({ buttons: v })} />
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="ความสูง">
              <Select value={s.height} onChange={(e) => p({ height: e.target.value })}>
                <option value="full">เต็มจอ</option><option value="large">ใหญ่</option><option value="medium">กลาง</option>
              </Select>
            </Field>
            <Field label="จัดข้อความ">
              <Select value={s.align} onChange={(e) => p({ align: e.target.value })}>
                <option value="left">ชิดซ้าย</option><option value="center">กึ่งกลาง</option>
              </Select>
            </Field>
            <Field label={`ความเข้มเงาทับภาพ ${s.overlay}%`}>
              <input type="range" min={0} max={90} step={5} value={s.overlay} onChange={(e) => p({ overlay: Number(e.target.value) })} className="mt-3 w-full accent-navy-700" />
            </Field>
            <Check label="แสดงชื่อแบรนด์ด้านล่าง" checked={s.show_brands} on={(v) => p({ show_brands: v })} />
          </div>
        </div>
      );
    case "modules":
      return (
        <Items title="การ์ด" value={s.items} on={(v) => p({ items: v })} max={6}
          blank={() => ({ icon: "sun" as IconKey, title: "หัวข้อ", text: "", href: "/" })}
          render={(x, u) => (
            <div className="grid gap-2 sm:grid-cols-[10rem_1fr_1fr]">
              <Select value={x.icon} onChange={(e) => u({ icon: e.target.value as IconKey })}>
                {(Object.keys(ICON_LABEL) as IconKey[]).map((k) => <option key={k} value={k}>{ICON_LABEL[k]}</option>)}
              </Select>
              <Input placeholder="หัวข้อ" value={x.title} onChange={(e) => u({ title: e.target.value })} />
              <Input placeholder="ลิงก์ เช่น /products" value={x.href} onChange={(e) => u({ href: e.target.value })} />
              <div className="sm:col-span-3"><Input placeholder="คำอธิบาย" value={x.text} onChange={(e) => u({ text: e.target.value })} /></div>
            </div>
          )} />
      );
    case "stats":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} />
          <Items title="ตัวเลข (นับขึ้นอัตโนมัติเมื่อเลื่อนถึง)" value={s.items} on={(v) => p({ items: v })} max={6}
            blank={() => ({ value: 100, suffix: "+", label: "หัวข้อ" })}
            render={(x, u) => (
              <div className="grid gap-2 sm:grid-cols-3">
                <Input type="number" value={x.value} onChange={(e) => u({ value: Number(e.target.value) })} />
                <Input placeholder="ต่อท้าย เช่น + หรือ MW" value={x.suffix} onChange={(e) => u({ suffix: e.target.value })} />
                <Input placeholder="คำอธิบาย" value={x.label} onChange={(e) => u({ label: e.target.value })} />
              </div>
            )} />
        </div>
      );
    case "image_text":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} />
          <T label="รายละเอียด" value={s.text} on={(v) => p({ text: v })} area />
          <Field label="จุดเด่น" hint="บรรทัดละ 1 ข้อ แสดงเป็นเครื่องหมายถูก">
            <Textarea rows={3} value={s.bullets.join("\n")} onChange={(e) => p({ bullets: e.target.value.split("\n") })} onBlur={(e) => p({ bullets: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} />
          </Field>
          <div className="grid gap-3 md:grid-cols-2">
            <Img value={s.image_url} on={(v) => p({ image_url: v })} />
            <Video label="หรือวิดีโอ (แทนรูป)" value={s.video_url} on={(v) => p({ video_url: v })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="ตำแหน่งภาพ">
              <Select value={s.side} onChange={(e) => p({ side: e.target.value })}><option value="left">ซ้าย</option><option value="right">ขวา</option></Select>
            </Field>
            <T label="ปุ่ม: ข้อความ" value={s.button.label} on={(v) => p({ button: { ...s.button, label: v } })} />
            <T label="ปุ่ม: ลิงก์" value={s.button.href} on={(v) => p({ button: { ...s.button, href: v } })} />
          </div>
        </div>
      );
    case "video":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} />
          <div className="grid gap-3 md:grid-cols-2">
            <Video value={s.video_url} on={(v) => p({ video_url: v })} />
            <Img label="ภาพปก (ไม่บังคับ)" value={s.poster_url} on={(v) => p({ poster_url: v })} />
          </div>
          <Check label="เล่นอัตโนมัติแบบปิดเสียงและวนซ้ำ (เหมาะกับวิดีโอบรรยากาศ)" checked={s.autoplay} on={(v) => p({ autoplay: v })} />
          <WidthPick value={s.width ?? "full"} on={(v) => p({ width: v })} />
        </div>
      );
    case "cards":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="รูปแบบการ์ด" hint="แบบเล็กเหมาะกับรางวัล ใบรับรอง โลโก้ ภาพไม่ถูกตัด คลิกดูภาพใหญ่ได้">
              <Select value={s.style ?? "card"} onChange={(e) => {
                const style = e.target.value as "card" | "compact";
                p(style === "compact" && s.columns < 4 ? { style, columns: 5 } : { style });
              }}>
                <option value="card">การ์ดรูปใหญ่</option>
                <option value="compact">แบบเล็ก (รางวัล / ใบรับรอง)</option>
              </Select>
            </Field>
            <Field label="จำนวนต่อแถว (จอคอม)">
              <Select value={s.columns} onChange={(e) => p({ columns: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</Select>
            </Field>
          </div>
          <Items title="การ์ด" value={s.items} on={(v) => p({ items: v })}
            blank={() => ({ image_url: "", title: "หัวข้อ", text: "", href: "" })}
            render={(x, u) => (
              <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
                <ImageUpload folder="home" value={x.image_url} onChange={(v) => u({ image_url: v })} />
                <div className="space-y-2">
                  <Input placeholder="หัวข้อ" value={x.title} onChange={(e) => u({ title: e.target.value })} />
                  <Textarea rows={2} placeholder="คำอธิบาย" value={x.text} onChange={(e) => u({ text: e.target.value })} />
                  <Input placeholder="ลิงก์ (ไม่บังคับ)" value={x.href} onChange={(e) => u({ href: e.target.value })} />
                </div>
              </div>
            )} />
        </div>
      );
    case "logos":
      return (
        <div className="space-y-4">
          <T label="หัวข้อ" value={s.title} on={(v) => p({ title: v })} />
          <Field label="โลโก้" hint="ถ้าไม่ใส่ จะแสดงชื่อแบรนด์จากแท็บ “ข้อมูลบริษัท” แทน ใช้ PNG พื้นใสจะสวยที่สุด">
            <GalleryUpload folder="logos" value={s.logos} onChange={(v) => p({ logos: v })} />
          </Field>
          <Check label="เลื่อนอัตโนมัติแบบวนต่อเนื่อง" checked={s.marquee} on={(v) => p({ marquee: v })} />
        </div>
      );
    case "partners":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="รูปแบบ">
              <Select value={s.layout} onChange={(e) => p({ layout: e.target.value })}><option value="grid">ตาราง</option><option value="marquee">เลื่อนอัตโนมัติวนต่อเนื่อง</option></Select>
            </Field>
            <Field label="จำนวนต่อแถว (ตาราง)">
              <Select value={s.cols} disabled={s.layout === "marquee"} onChange={(e) => p({ cols: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</Select>
            </Field>
            <Field label="สัดส่วนแบนเนอร์">
              <Select value={s.ratio} onChange={(e) => p({ ratio: e.target.value })}><option value="banner">แบนเนอร์ยาว 3:1</option><option value="wide">แนวนอน 16:9</option><option value="square">สี่เหลี่ยมจัตุรัส 1:1</option></Select>
            </Field>
          </div>
          <Check label="แสดงชื่อพาร์ทเนอร์ใต้แบนเนอร์" checked={s.show_name} on={(v) => p({ show_name: v })} />
          <Field label="เพิ่มแบนเนอร์หลายรูปพร้อมกัน" hint="เลือกได้หลายรูป ระบบจะสร้าง 1 พาร์ทเนอร์ต่อ 1 รูป แล้วค่อยใส่ชื่อและลิงก์ด้านล่าง">
            <GalleryUpload folder="partners" value={[]} onChange={(v) => p({ items: [...s.items, ...v.map((image_url) => ({ image_url, name: "", href: "" }))] })} />
          </Field>
          <Items title="พาร์ทเนอร์" max={60} value={s.items} on={(v) => p({ items: v })}
            blank={() => ({ image_url: "", name: "", href: "" })}
            render={(x, u) => (
              <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
                <ImageUpload folder="partners" value={x.image_url} onChange={(v) => u({ image_url: v })} />
                <div className="space-y-2">
                  <Input placeholder="ชื่อพาร์ทเนอร์" value={x.name} onChange={(e) => u({ name: e.target.value })} />
                  <Input placeholder="ลิงก์เพจหรือเว็บ เช่น https://www.facebook.com/… หรือ www.example.com" value={x.href} onChange={(e) => u({ href: e.target.value })} />
                  <p className="text-xs text-slate-500">คลิกแบนเนอร์แล้วเปิดลิงก์นี้ในแท็บใหม่ (ไม่ใส่ลิงก์ = คลิกไม่ได้)</p>
                </div>
              </div>
            )} />
        </div>
      );
    case "gallery":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} sub={false} />
          <Field label="ภาพ" hint="เลือกได้หลายภาพพร้อมกัน ผู้ชมคลิกเพื่อดูภาพใหญ่">
            <GalleryUpload folder="gallery" value={s.images} onChange={(v) => p({ images: v })} />
          </Field>
        </div>
      );
    case "cta":
      return (
        <div className="space-y-4">
          <T label="หัวข้อ" value={s.title} on={(v) => p({ title: v })} />
          <T label="ข้อความ" value={s.text} on={(v) => p({ text: v })} area />
          <Img label="ภาพพื้นหลัง (ไม่บังคับ)" value={s.image_url} on={(v) => p({ image_url: v })} />
          <Buttons value={s.buttons} on={(v) => p({ buttons: v })} />
          <WidthPick value={s.width ?? "contained"} on={(v) => p({ width: v })} />
        </div>
      );
    case "text":
      return (
        <div className="space-y-4">
          <Heads s={s} set={p} sub={false} />
          <T label="ข้อความ" hint="เว้นบรรทัดเพื่อขึ้นย่อหน้าใหม่" value={s.body} on={(v) => p({ body: v })} area />
          <Field label="จัดข้อความ">
            <Select value={s.align} onChange={(e) => p({ align: e.target.value })}><option value="left">ชิดซ้าย</option><option value="center">กึ่งกลาง</option></Select>
          </Field>
        </div>
      );
    case "ad":
      return (
        <div className="space-y-3">
          <Field label="ช่องโฆษณา">
            <Select value={s.placement} onChange={(e) => p({ placement: e.target.value })}>
              <option value="home_top">หน้าแรก: ช่องบน</option><option value="home_middle">หน้าแรก: ช่องกลาง</option>
            </Select>
          </Field>
          <WidthPick value={s.width ?? "contained"} on={(v) => p({ width: v })} />
          <p className="text-sm text-slate-500">{FEED_HINT.ad}</p>
        </div>
      );
    default: // feed blocks
      return (
        <div className="space-y-3">
          {s.type !== "contact" && <Heads s={s} set={p} />}
          {s.type === "portfolio" && <PortfolioPick s={s} set={p} />}
          {(s.type === "team" || s.type === "training" || s.type === "shop" || (s.type === "portfolio" && !s.ids?.length)) && (
            <Field label="จำนวนที่แสดง"><Input type="number" min={1} max={24} value={s.limit} onChange={(e) => p({ limit: Number(e.target.value) })} /></Field>
          )}
          <p className="text-sm text-slate-500">{FEED_HINT[s.type]}</p>
        </div>
      );
  }
}

/** Hand-pick which portfolio projects the block shows, and how many per row. */
function PortfolioPick({ s, set }: { s: { ids?: string[]; cols?: number }; set: (p: Record<string, unknown>) => void }) {
  const all = useRows<PortfolioProject>(() =>
    supabase.from("portfolio_projects").select("*").eq("is_published", true).order("sort").order("year", { ascending: false }),
  );
  const ids = s.ids ?? [];
  const [q, setQ] = useState("");
  const byId = new Map(all.rows.map((r) => [r.id, r]));
  const toggle = (id: string) => set({ ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
  const shift = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j], next[i]];
    set({ ids: next });
  };
  const term = q.trim().toLowerCase();
  const list = all.rows.filter((r) => !term || [r.title, r.province].filter(Boolean).join(" ").toLowerCase().includes(term));
  const thumb = (r: PortfolioProject) => r.cover_url || r.images[0];
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="รูปต่อแถว (จอคอม)">
          <Select value={s.cols || 3} onChange={(e) => set({ cols: Number(e.target.value) })}>
            {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} รูป</option>)}
          </Select>
        </Field>
        <p className="pb-2 text-sm text-slate-500">
          {ids.length ? `เลือกไว้ ${ids.length} ผลงาน` : "ยังไม่ได้เลือก: แสดงผลงานล่าสุดตามจำนวนที่ตั้งไว้"}
          {" · "}แนะนำ 4–6 ผลงาน (2 แถว)
        </p>
        {ids.length > 0 && <Button type="button" variant="ghost" onClick={() => set({ ids: [] })}>ล้างที่เลือก</Button>}
      </div>
      {ids.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-slate-600">ลำดับที่แสดง (กดลูกศรเพื่อย้าย)</p>
          <div className="flex flex-wrap gap-2">
            {ids.map((id, i) => {
              const r = byId.get(id);
              return (
                <div key={id} className="w-28 overflow-hidden rounded-lg ring-1 ring-slate-200">
                  <div className="relative aspect-[4/3] bg-navy-50">
                    {r && thumb(r) && <img src={thumb(r)!} alt="" className="h-full w-full object-cover" />}
                    <span className="absolute left-1 top-1 rounded bg-navy-800 px-1.5 text-xs font-bold text-white">{i + 1}</span>
                  </div>
                  <p className="truncate px-1 pt-1 text-xs">{r?.title ?? "(ซ่อน/ลบแล้ว)"}</p>
                  <div className="flex justify-between px-1 pb-1 text-sm">
                    <button type="button" className="px-1 text-slate-500 hover:text-navy-800 disabled:opacity-30" disabled={i === 0} onClick={() => shift(i, -1)}>◀</button>
                    <button type="button" className="px-1 text-red-500 hover:text-red-700" onClick={() => toggle(id)}>✕</button>
                    <button type="button" className="px-1 text-slate-500 hover:text-navy-800 disabled:opacity-30" disabled={i === ids.length - 1} onClick={() => shift(i, 1)}>▶</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div>
        <p className="mb-1 text-xs font-semibold text-slate-600">คลิกรูปเพื่อเลือก / เอาออก (เฉพาะผลงานที่เผยแพร่แล้ว)</p>
        <Input placeholder="ค้นหาชื่อผลงานหรือจังหวัด" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 grid max-h-80 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
          {all.loading && <p className="col-span-full text-sm text-slate-500">กำลังโหลด…</p>}
          {!all.loading && !list.length && <p className="col-span-full text-sm text-slate-500">ไม่พบผลงาน</p>}
          {list.map((r) => {
            const n = ids.indexOf(r.id);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => toggle(r.id)}
                className={cx("overflow-hidden rounded-lg text-left ring-2 transition", n >= 0 ? "ring-sun-500" : "ring-transparent hover:ring-slate-300")}
              >
                <div className="relative aspect-[4/3] bg-navy-50">
                  {thumb(r) && <img src={thumb(r)!} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  {n >= 0 && <span className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-sun-500 text-xs font-bold text-white">{n + 1}</span>}
                </div>
                <p className="truncate px-1 py-0.5 text-xs">{r.title}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WidthPick({ value, on }: { value: Width; on: (v: Width) => void }) {
  return (
    <Field label="ความกว้างบนจอคอม">
      <Select value={value} onChange={(e) => on(e.target.value as Width)}>
        <option value="full">เต็มความกว้างจอ</option>
        <option value="contained">อยู่ในกรอบ (ขอบมน)</option>
      </Select>
    </Field>
  );
}

function Check({ label, checked, on }: { label: string; checked: boolean; on: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
      <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={checked} onChange={(e) => on(e.target.checked)} />
      {label}
    </label>
  );
}
