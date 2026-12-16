// Right sidebar: properties of the selected block. Values show what applies on the current device;
// edits on Tablet/Mobile are saved as overrides for that device only (marked with an amber dot).
import { createContext, useContext, useState, type ReactNode } from "react";
import { ImageUpload } from "../../../../../components/ImageUpload";
import { DesktopIcon, MobileIcon, TabletIcon } from "../../../../../components/icons";
import { TEXT_TAGS, TYPE_LABEL } from "../../../../../lib/site/blocks";
import { ANIM_LABEL, FONTS } from "../../../../../lib/site/css";
import { DEVICES, effectiveStyle, findNode, findParent, type Anim, type AnimType, type Box, type Device, type SiteNode, type Style } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";
import { sliderProps, type Slide, type SliderProps } from "../../../../../components/site/Slider";
import { SeoContent } from "./SeoContent";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const DEVICE_NAME: Record<Device, string> = { desktop: "Desktop", tablet: "Tablet", mobile: "มือถือ" };
const DEVICE_ICON = { desktop: DesktopIcon, tablet: TabletIcon, mobile: MobileIcon };
type Tab = "content" | "layout" | "type" | "bg" | "border" | "anim" | "responsive" | "advanced";
const TABS: [Tab, string][] = [
  ["content", "เนื้อหา"], ["layout", "จัดวาง"], ["type", "ตัวอักษร"], ["bg", "พื้นหลัง"],
  ["border", "ขอบ/เอฟเฟกต์"], ["anim", "แอนิเมชัน"], ["responsive", "Responsive"], ["advanced", "ขั้นสูง"],
];

const NodeCtx = createContext<{ n: SiteNode; device: Device } | null>(null);

export function Inspector() {
  const doc = useEditor((s) => s.doc);
  const selected = useEditor((s) => s.selected);
  const device = useEditor((s) => s.device);
  const [tab, setTab] = useState<Tab>("content");
  const n = selected ? findNode(doc.root, selected) : null;

  if (!n)
    return (
      <aside className="w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 text-sm text-slate-500">
        <p className="font-medium text-slate-700">ยังไม่ได้เลือกบล็อก</p>
        <p className="mt-1">คลิกบล็อกบนหน้า หรือในแท็บ Layers เพื่อแก้ไขเนื้อหาและดีไซน์</p>
        <div className="mt-6 space-y-1 rounded-lg bg-slate-50 p-3 text-xs">
          <p className="font-semibold text-slate-600">คีย์ลัด</p>
          <p>Ctrl/⌘ + Z ย้อนกลับ · Ctrl/⌘ + Shift + Z ทำซ้ำ</p>
          <p>Ctrl/⌘ + C / V คัดลอก / วาง · Ctrl/⌘ + D ทำสำเนา</p>
          <p>Delete ลบ · Esc ยกเลิกการเลือก · ↑ ↓ เลื่อนลำดับ</p>
          <p>Ctrl/⌘ + S บันทึก · ดับเบิลคลิกข้อความเพื่อพิมพ์</p>
        </div>
      </aside>
    );

  const parent = findParent(doc.root, n.id);
  const st = effectiveStyle(n, device);
  const overridden = device !== "desktop" && !!n.responsive?.[device] && Object.keys(n.responsive[device]!).length > 0;
  const DevIcon = DEVICE_ICON[device];

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <p className="text-xs text-slate-500">{TYPE_LABEL[n.type]}</p>
        <p className="truncate font-semibold text-navy-900">{n.name || TYPE_LABEL[n.type]}</p>
        <div className={cx("mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", device === "desktop" ? "bg-slate-50 text-slate-600" : "bg-amber-50 text-amber-800")}>
          <DevIcon className="h-4 w-4" />
          <span className="flex-1">{device === "desktop" ? "ค่าหลัก ใช้กับทุกอุปกรณ์" : `ค่าที่แก้ตอนนี้ใช้เฉพาะ${DEVICE_NAME[device]} (จุดส้ม = ตั้งเฉพาะ)`}</span>
          {overridden && <button type="button" className="font-medium underline" onClick={() => useEditor.getState().resetDevice(n.id)}>ล้างทั้งหมด</button>}
        </div>
      </div>
      <div className="grid grid-cols-4 border-b border-slate-200 text-[11px] font-medium">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx("px-0.5 py-1.5", tab === k ? "bg-navy-50 text-navy-800 shadow-[inset_0_-2px_0_#163d6e]" : "text-slate-500 hover:text-navy-700")}>{label}</button>
        ))}
      </div>
      <NodeCtx.Provider value={{ n, device }}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm" key={`${n.id}:${device}`}>
          {tab === "content" && <ContentTab n={n} />}
          {tab === "layout" && <LayoutTab n={n} st={st} parent={parent} />}
          {tab === "type" && <TypeTab n={n} st={st} />}
          {tab === "bg" && <BgTab n={n} st={st} />}
          {tab === "border" && <BorderTab n={n} st={st} />}
          {tab === "anim" && <AnimTab n={n} />}
          {tab === "responsive" && <ResponsiveTab n={n} />}
          {tab === "advanced" && <AdvancedTab n={n} st={st} />}
        </div>
      </NodeCtx.Provider>
    </aside>
  );
}

// ---------------------------------------------------------------------------- tabs
const setP = (id: string, patch: Record<string, unknown>) => useEditor.getState().updateProps(id, patch);
const setS = (id: string, patch: Partial<Style>) => useEditor.getState().updateStyle(id, patch);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function ContentTab({ n }: { n: SiteNode }) {
  if (n.type === "text")
    return (
      <>
        <Row label="ชนิดข้อความ (HTML tag)">
          <Sel value={str(n.props.tag) || "p"} onChange={(v) => setP(n.id, { tag: v })} options={TEXT_TAGS.map((t) => [t, t === "p" ? "ย่อหน้า (p)" : `หัวข้อ ${t.toUpperCase()}`])} />
        </Row>
        <Row label="ข้อความ" hint="ดับเบิลคลิกที่ข้อความบนหน้าเพื่อพิมพ์ตรงนั้นได้เลย">
          <textarea value={str(n.props.text)} rows={5} onChange={(e) => setP(n.id, { text: e.target.value })} className={field} />
        </Row>
      </>
    );
  if (n.type === "image")
    return (
      <>
        <Row label="รูปภาพ" hint="JPG, PNG, WebP, GIF ไม่เกิน 5 MB">
          <ImageUpload value={str(n.props.src)} onChange={(url) => setP(n.id, { src: url })} folder="pages" />
        </Row>
        <Row label="หรือวางลิงก์รูป"><Txt value={str(n.props.src)} onChange={(v) => setP(n.id, { src: v })} placeholder="https://…" /></Row>
        <Row label="คำอธิบายรูป (Alt)" hint="ช่วยเรื่อง SEO และผู้ใช้โปรแกรมอ่านหน้าจอ"><Txt value={str(n.props.alt)} onChange={(v) => setP(n.id, { alt: v })} /></Row>
        <LinkFields n={n} />
      </>
    );
  if (n.type === "slider") return <SliderContent n={n} />;
  if (n.type === "seo") return <SeoContent n={n} />;
  if (n.type === "button")
    return (
      <>
        <Row label="ข้อความบนปุ่ม"><Txt value={str(n.props.label)} onChange={(v) => setP(n.id, { label: v })} /></Row>
        <LinkFields n={n} />
      </>
    );
  return (
    <>
      <p className="text-slate-500">{n.type === "section" ? "Section คือแถบเต็มความกว้างของหน้า ใส่กล่อง ข้อความ รูป หรือปุ่มไว้ข้างใน" : "กล่องใช้จัดกลุ่มบล็อก ใส่กล่องซ้อนกันได้หลายชั้น"}</p>
      <p className="text-slate-500">มีบล็อกข้างใน {n.children?.length ?? 0} รายการ ปรับการเรียงที่แท็บ จัดวาง และสี/รูปพื้นหลังที่แท็บ พื้นหลัง</p>
    </>
  );
}

function SliderContent({ n }: { n: SiteNode }) {
  const p = sliderProps(n);
  const [open, setOpen] = useState<string | null>(p.slides[0]?.id ?? null);
  const set = (patch: Partial<SliderProps>) => setP(n.id, patch);
  const setSlides = (slides: Slide[]) => set({ slides });
  const patchSlide = (id: string, patch: Partial<Slide>) => setSlides(p.slides.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (k: number, d: number) => { const a = [...p.slides]; const [x] = a.splice(k, 1); a.splice(k + d, 0, x); setSlides(a); };
  const add = () => { const id = Math.random().toString(36).slice(2, 10); setSlides([...p.slides, { id, src: "", alt: "", caption: "" }]); setOpen(id); };
  // full width = the slider's section has no side padding or content width limit, and square corners
  const parent = findParent(useEditor.getState().doc.root, n.id);
  const full = parent?.type === "section" && !parent.styles.contentWidth && !parent.styles.padding?.l && !parent.styles.padding?.r && !n.styles.radius;
  const setFull = (on: boolean) => {
    const st = useEditor.getState();
    if (parent?.type === "section")
      st.updateStyle(parent.id, on ? { contentWidth: undefined, padding: undefined } : { contentWidth: "1200px", padding: { t: 32, r: 24, b: 32, l: 24 } }, "slider-full", "desktop");
    st.updateStyle(n.id, on ? { radius: undefined, width: "100%", maxWidth: undefined } : { radius: 12 }, "slider-full", "desktop");
  };
  const iconBtn = "grid h-6 w-6 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30";
  return (
    <>
      <Group title={`ภาพในสไลด์ (${p.slides.length})`}>
        <div className="space-y-1.5">
          {p.slides.map((s, k) => (
            <div key={s.id} className="rounded-lg ring-1 ring-slate-200">
              <div className="flex items-center gap-2 p-1.5">
                <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="grid h-9 w-12 shrink-0 place-items-center overflow-hidden rounded bg-slate-100 text-[10px] text-slate-400">{s.src ? <img src={s.src} alt="" className="h-full w-full object-cover" /> : "ไม่มีรูป"}</span>
                  <span className="truncate text-xs font-medium text-slate-700">{s.caption || s.alt || `ภาพที่ ${k + 1}`}</span>
                </button>
                <button type="button" title="เลื่อนขึ้น" className={iconBtn} disabled={k === 0} onClick={() => move(k, -1)}>↑</button>
                <button type="button" title="เลื่อนลง" className={iconBtn} disabled={k === p.slides.length - 1} onClick={() => move(k, 1)}>↓</button>
                <button type="button" title="ลบภาพนี้" className={cx(iconBtn, "hover:text-red-600")} onClick={() => setSlides(p.slides.filter((x) => x.id !== s.id))}>×</button>
              </div>
              {open === s.id && (
                <div className="space-y-2.5 border-t border-slate-100 p-2.5">
                  <ImageUpload value={s.src} onChange={(url) => patchSlide(s.id, { src: url })} folder="pages" />
                  <Row label="หรือวางลิงก์รูป"><Txt value={s.src} onChange={(v) => patchSlide(s.id, { src: v })} placeholder="https://…" /></Row>
                  <Row label="คำบรรยายบนภาพ"><Txt value={s.caption ?? ""} onChange={(v) => patchSlide(s.id, { caption: v })} /></Row>
                  <Row label="คำอธิบายรูป (Alt)"><Txt value={s.alt ?? ""} onChange={(v) => patchSlide(s.id, { alt: v })} /></Row>
                  {p.click === "link" && <Row label="ลิงก์เมื่อคลิกภาพนี้"><Txt value={s.href ?? ""} onChange={(v) => patchSlide(s.id, { href: v })} placeholder="/products" /></Row>}
                </div>
              )}
            </div>
          ))}
        </div>
        <button type="button" onClick={add} className="w-full rounded-lg border border-dashed border-slate-300 py-1.5 text-xs font-medium text-navy-700 hover:bg-slate-50">+ เพิ่มภาพ</button>
        <p className="text-xs text-slate-400">ภาพที่ยังไม่ใส่รูปจะไม่แสดงบนเว็บจริง</p>
      </Group>
      <Group title="ขนาด">
        {parent?.type === "section" && <Check label="เต็มความกว้างจอ (ชิดขอบซ้าย-ขวา)" checked={full} onChange={setFull} />}
        <Row label="ความสูง">
          <div className="flex gap-1.5">
            {([["320px", "เตี้ย"], ["480px", "กลาง"], ["640px", "สูง"], ["100vh", "เต็มจอ"]] as const).map(([h, l]) => (
              <Toggle key={h} on={effectiveStyle(n, useEditor.getState().device).height === h} onClick={() => setS(n.id, { height: h })}>{l}</Toggle>
            ))}
          </div>
        </Row>
      </Group>
      <Group title="รูปแบบการเลื่อน">
        <Seg value={p.mode} sticky onChange={(v) => set({ mode: v as SliderProps["mode"] })} options={[["slide", "เลื่อน"], ["fade", "จางเปลี่ยน"], ["marquee", "วิ่งต่อเนื่อง"]]} />
        {p.mode !== "fade" && (
          <Row label="ทิศทางที่ภาพเลื่อน"><Seg value={p.direction} sticky onChange={(v) => set({ direction: v as SliderProps["direction"] })} options={[["left", "← ไปทางซ้าย"], ["right", "ไปทางขวา →"]]} /></Row>
        )}
        {p.mode !== "fade" && (
          <div className="grid grid-cols-3 gap-2">
            <Row label="ภาพต่อจอ"><Num value={p.perView} min={1} max={6} onChange={(v) => set({ perView: v ?? 1 })} /></Row>
            <Row label="บนมือถือ"><Num value={p.perViewMobile} min={1} max={3} onChange={(v) => set({ perViewMobile: v ?? 1 })} /></Row>
            <Row label="ระยะห่าง px"><Num value={p.gap} min={0} max={80} onChange={(v) => set({ gap: v ?? 0 })} /></Row>
          </div>
        )}
      </Group>
      <Group title="การเล่น">
        {p.mode !== "marquee" && <Check label="เลื่อนอัตโนมัติ" checked={p.autoplay} onChange={(v) => set({ autoplay: v })} />}
        <div className="grid grid-cols-2 gap-2">
          <Row label={p.mode === "marquee" ? "ความเร็ว (วินาทีต่อภาพ)" : "เปลี่ยนภาพทุก (วินาที)"}><Num value={p.interval} min={1} max={60} step={0.5} onChange={(v) => set({ interval: v ?? 4 })} /></Row>
          {p.mode !== "marquee" && <Row label="ความเร็วเปลี่ยน (ms)"><Num value={p.speed} min={100} max={3000} step={100} onChange={(v) => set({ speed: v ?? 600 })} /></Row>}
        </div>
        <Check label="หยุดเลื่อนเมื่อเอาเมาส์ชี้" checked={p.pauseOnHover} onChange={(v) => set({ pauseOnHover: v })} />
        {p.mode !== "marquee" && <Check label="แสดงลูกศรซ้าย-ขวา" checked={p.arrows} onChange={(v) => set({ arrows: v })} />}
        {p.mode !== "marquee" && <Check label="แสดงจุดบอกตำแหน่ง" checked={p.dots} onChange={(v) => set({ dots: v })} />}
        <Check label="แสดงคำบรรยายบนภาพ" checked={p.captions} onChange={(v) => set({ captions: v })} />
      </Group>
      <Group title="เอฟเฟกต์">
        <Row label="เมื่อเอาเมาส์ชี้ที่ภาพ">
          <Sel value={p.hover} onChange={(v) => set({ hover: v as SliderProps["hover"] })} options={[["none", "ไม่มี"], ["zoom", "ซูมภาพเข้า"], ["lift", "ภาพลอยขึ้นมีเงา"], ["darken", "ภาพมืดลง"], ["gray", "ขาวดำ → สีจริง"], ["caption", "คำบรรยายเลื่อนขึ้นมา"]]} />
        </Row>
        <Row label="เมื่อคลิกภาพ">
          <Sel value={p.click} onChange={(v) => set({ click: v as SliderProps["click"] })} options={[["none", "ไม่ทำอะไร"], ["lightbox", "ขยายดูเต็มจอ"], ["next", "ไปภาพถัดไป"], ["link", "เปิดลิงก์ของภาพ"]]} />
        </Row>
        {p.click === "link" && <Check label="เปิดลิงก์ในแท็บใหม่" checked={!!p.newTab} onChange={(v) => set({ newTab: v || undefined })} />}
        <Check label="ภาพยุบลงเล็กน้อยตอนกด" checked={p.press} onChange={(v) => set({ press: v })} />
        <p className="text-xs text-slate-400">เอฟเฟกต์และการเลื่อนอัตโนมัติจะเห็นในโหมดดูตัวอย่าง (ปุ่มรูปตา)</p>
      </Group>
    </>
  );
}

function LinkFields({ n }: { n: SiteNode }) {
  return (
    <>
      <Row label="ลิงก์เมื่อคลิก" hint="เช่น /products, https://…, tel:0812345678, mailto:…, #ติดต่อ">
        <Txt value={str(n.props.href)} onChange={(v) => setP(n.id, { href: v })} placeholder="/contact" />
      </Row>
      <Check label="เปิดในแท็บใหม่" checked={!!n.props.newTab} onChange={(v) => setP(n.id, { newTab: v || undefined })} />
    </>
  );
}

function LayoutTab({ n, st, parent }: { n: SiteNode; st: Style; parent: SiteNode | null }) {
  const container = n.type === "section" || n.type === "box";
  const inFlex = parent && parent.type !== "page";
  const len = (k: "width" | "height" | "minWidth" | "minHeight" | "maxWidth" | "maxHeight" | "contentWidth", label: string, ph: string) => (
    <Row label={label} keys={[k]}><Length value={st[k]} placeholder={ph} onChange={(v) => setS(n.id, { [k]: v })} /></Row>
  );
  return (
    <>
      <Group title="ขนาด">
        <div className="grid grid-cols-2 gap-2">
          {len("width", "กว้าง", "auto")}
          {len("height", "สูง", "auto")}
          {len("minWidth", "กว้างอย่างน้อย", "0")}
          {len("minHeight", "สูงอย่างน้อย", "0")}
          {len("maxWidth", "กว้างสุด", "none")}
          {len("maxHeight", "สูงสุด", "none")}
        </div>
        {n.type === "section" && (
          <Row label="ความกว้างเนื้อหาข้างใน" keys={["contentWidth"]} hint="พื้นหลังเต็มจอเสมอ เนื้อหากว้างไม่เกินค่านี้ (ว่าง = เต็มจอ)">
            <Length value={st.contentWidth} placeholder="1200px" onChange={(v) => setS(n.id, { contentWidth: v })} />
          </Row>
        )}
      </Group>
      {container && (
        <Group title="การเรียงบล็อกข้างใน">
          <Row label="รูปแบบ" keys={["display", "flexDirection"]}>
            <Seg value={st.display === "grid" ? "grid" : st.display === "block" ? "block" : st.flexDirection === "row" ? "row" : "column"} options={[["column", "บนลงล่าง"], ["row", "ซ้ายไปขวา"], ["grid", "ตาราง"], ["block", "ปกติ"]]}
              onChange={(v) => setS(n.id, v === "grid" ? { display: "grid", gridColumns: st.gridColumns ?? 3 } : v === "block" ? { display: "block" } : { display: "flex", flexDirection: v as "row" | "column" })} sticky />
          </Row>
          {st.display === "grid" && <Row label="จำนวนคอลัมน์" keys={["gridColumns"]}><Num value={st.gridColumns} min={1} max={12} onChange={(v) => setS(n.id, { gridColumns: v })} /></Row>}
          {st.display !== "block" && (
            <>
              {st.display !== "grid" && (
                <Row label={st.flexDirection === "row" ? "จัดแนวนอน" : "จัดแนวตั้ง"} keys={["justifyContent"]}>
                  <Sel value={st.justifyContent ?? "flex-start"} onChange={(v) => setS(n.id, { justifyContent: v as Style["justifyContent"] })}
                    options={[["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"], ["space-between", "กระจายเต็ม"], ["space-around", "เว้นระยะเท่ากัน"]]} />
                </Row>
              )}
              <Row label={st.flexDirection === "row" ? "จัดแนวตั้ง" : "จัดแนวนอน"} keys={["alignItems"]}>
                <Sel value={st.alignItems ?? "stretch"} onChange={(v) => setS(n.id, { alignItems: v as Style["alignItems"] })}
                  options={[["stretch", "ยืดเต็ม"], ["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"]]} />
              </Row>
              {st.flexDirection === "row" && st.display !== "grid" && <Check label="ขึ้นบรรทัดใหม่เมื่อไม่พอ" checked={st.flexWrap === "wrap"} onChange={(v) => setS(n.id, { flexWrap: v ? "wrap" : "nowrap" })} />}
              <Row label="ระยะห่างระหว่างบล็อก (px)" keys={["gap"]}><Num value={st.gap} min={0} max={200} onChange={(v) => setS(n.id, { gap: v })} /></Row>
            </>
          )}
          <Row label="เนื้อหาล้นกล่อง" keys={["overflow"]}>
            <Seg value={st.overflow ?? "visible"} options={[["visible", "แสดง"], ["hidden", "ซ่อน"], ["auto", "เลื่อนได้"]]} onChange={(v) => setS(n.id, { overflow: v === "visible" ? undefined : (v as Style["overflow"]) })} sticky />
          </Row>
        </Group>
      )}
      {inFlex && (
        <Group title="ตำแหน่งในกล่องแม่">
          <Row label="จัดตัวเอง" keys={["alignSelf"]}>
            <Sel value={st.alignSelf ?? "auto"} onChange={(v) => setS(n.id, { alignSelf: v === "auto" ? undefined : (v as Style["alignSelf"]) })}
              options={[["auto", "ตามกล่องแม่"], ["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"], ["stretch", "ยืดเต็ม"]]} />
          </Row>
          <Check label="ขยายเต็มพื้นที่ที่เหลือ" checked={st.flex === "1"} onChange={(v) => setS(n.id, { flex: v ? "1" : undefined })} />
        </Group>
      )}
      <Group title="ระยะห่าง">
        <Row label="ระยะขอบใน (Padding)" keys={["padding"]}><BoxField value={st.padding} onChange={(v) => setS(n.id, { padding: v })} /></Row>
        <Row label="ระยะขอบนอก (Margin)" keys={["margin"]}><BoxField value={st.margin} onChange={(v) => setS(n.id, { margin: v })} min={-400} /></Row>
      </Group>
    </>
  );
}

function TypeTab({ n, st }: { n: SiteNode; st: Style }) {
  if (n.type === "slider") return <p className="text-slate-500">ตั้งค่าคำบรรยายและเอฟเฟกต์ของสไลด์ได้ที่แท็บ เนื้อหา</p>;
  if (n.type === "image") return <p className="text-slate-500">รูปภาพไม่มีตัวอักษร ตั้งค่าตัวอักษรได้ที่ข้อความ ปุ่ม หรือกล่อง (ข้อความข้างในจะใช้ค่าตามกล่อง)</p>;
  return (
    <>
      <Row label="ฟอนต์" keys={["fontFamily"]} hint="รองรับภาษาไทยและอังกฤษ โหลดจาก Google Fonts อัตโนมัติ">
        <Sel value={st.fontFamily ?? ""} onChange={(v) => setS(n.id, { fontFamily: v || undefined })} options={[["", "ฟอนต์ของเว็บ (ค่าเริ่มต้น)"], ...FONTS.map((f) => [f.family, f.label] as [string, string])]} />
      </Row>
      <Color label="สีตัวอักษร" k="color" value={st.color} onChange={(v) => setS(n.id, { color: v })} />
      <div className="grid grid-cols-2 gap-2">
        <Row label="ขนาด (px)" keys={["fontSize"]}><Num value={st.fontSize} min={8} max={200} onChange={(v) => setS(n.id, { fontSize: v })} /></Row>
        <Row label="น้ำหนัก" keys={["fontWeight"]}>
          <Sel value={String(st.fontWeight ?? "")} onChange={(v) => setS(n.id, { fontWeight: v ? +v : undefined })}
            options={[["", "ค่าเริ่มต้น"], ["300", "บาง"], ["400", "ปกติ"], ["500", "กลาง"], ["600", "หนา"], ["700", "หนามาก"], ["800", "หนาพิเศษ"]]} />
        </Row>
        <Row label="ระยะบรรทัด" keys={["lineHeight"]}><Num value={st.lineHeight} min={0.8} max={3} step={0.05} onChange={(v) => setS(n.id, { lineHeight: v })} /></Row>
        <Row label="ระยะตัวอักษร (px)" keys={["letterSpacing"]}><Num value={st.letterSpacing} min={-5} max={30} step={0.5} onChange={(v) => setS(n.id, { letterSpacing: v })} /></Row>
        <Row label="ระยะคำ (px)" keys={["wordSpacing"]}><Num value={st.wordSpacing} min={-5} max={40} step={0.5} onChange={(v) => setS(n.id, { wordSpacing: v })} /></Row>
      </div>
      <Row label="จัดข้อความ" keys={["textAlign"]}>
        <Seg value={st.textAlign ?? ""} options={[["left", "ซ้าย"], ["center", "กลาง"], ["right", "ขวา"], ["justify", "เต็ม"]]} onChange={(v) => setS(n.id, { textAlign: (v || undefined) as Style["textAlign"] })} />
      </Row>
      <Row label="รูปแบบ" keys={["fontStyle", "textDecoration"]}>
        <div className="flex gap-1">
          <Toggle on={st.fontStyle === "italic"} onClick={() => setS(n.id, { fontStyle: st.fontStyle === "italic" ? undefined : "italic" })}><i>เอียง</i></Toggle>
          <Toggle on={st.textDecoration === "underline"} onClick={() => setS(n.id, { textDecoration: st.textDecoration === "underline" ? undefined : "underline" })}><u>ขีดเส้นใต้</u></Toggle>
          <Toggle on={st.textDecoration === "line-through"} onClick={() => setS(n.id, { textDecoration: st.textDecoration === "line-through" ? undefined : "line-through" })}><s>ขีดฆ่า</s></Toggle>
        </div>
      </Row>
      <Row label="ตัวพิมพ์ (ภาษาอังกฤษ)" keys={["textTransform"]}>
        <Seg value={st.textTransform ?? "none"} options={[["none", "ปกติ"], ["uppercase", "AA"], ["lowercase", "aa"], ["capitalize", "Aa"]]} onChange={(v) => setS(n.id, { textTransform: v === "none" ? undefined : (v as Style["textTransform"]) })} sticky />
      </Row>
      <Row label="เงาตัวอักษร" keys={["textShadow"]}>
        <Seg value={st.textShadow ?? "none"} options={[["none", "ไม่มี"], ["sm", "เบา"], ["md", "กลาง"], ["lg", "เข้ม"]]} onChange={(v) => setS(n.id, { textShadow: v === "none" ? undefined : (v as Style["textShadow"]) })} sticky />
      </Row>
    </>
  );
}

function BgTab({ n, st }: { n: SiteNode; st: Style }) {
  if (n.type === "image" || n.type === "slider") return <p className="text-slate-500">พื้นหลังใช้กับ Section กล่อง ข้อความ และปุ่ม สำหรับรูปภาพให้ปรับที่แท็บ ขอบ/เอฟเฟกต์</p>;
  const g = st.gradient;
  const kind = g ? g.type : "solid";
  const canImage = n.type === "section" || n.type === "box";
  return (
    <>
      <Row label="ชนิดพื้นหลัง" keys={["gradient"]}>
        <Seg value={kind} options={[["solid", "สีเดียว"], ["linear", "ไล่สีเส้นตรง"], ["radial", "ไล่สีวงกลม"]]} sticky
          onChange={(v) => setS(n.id, { gradient: v === "solid" ? undefined : { type: v as "linear" | "radial", angle: g?.angle ?? 135, from: g?.from ?? "#102f57", to: g?.to ?? "#1d4f8c" } })} />
      </Row>
      {g ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <ColorMini label="สีเริ่ม" value={g.from} onChange={(v) => setS(n.id, { gradient: { ...g, from: v } })} />
            <ColorMini label="สีจบ" value={g.to} onChange={(v) => setS(n.id, { gradient: { ...g, to: v } })} />
          </div>
          {g.type === "linear" && <Row label={`มุม ${g.angle}°`}><input type="range" min={0} max={360} step={5} value={g.angle} onChange={(e) => setS(n.id, { gradient: { ...g, angle: +e.target.value } })} className="w-full" /></Row>}
        </>
      ) : (
        <Color label="สีพื้นหลัง" k="background" value={st.background} onChange={(v) => setS(n.id, { background: v })} />
      )}
      {canImage && (
        <Group title="รูปพื้นหลัง">
          <ImageUpload value={st.backgroundImage ?? ""} onChange={(url) => setS(n.id, { backgroundImage: url || undefined })} folder="pages" />
          {st.backgroundImage && (
            <>
              <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setS(n.id, { backgroundImage: undefined })}>เอารูปพื้นหลังออก</button>
              <Row label="ขนาดรูป" keys={["bgSize"]}><Seg value={st.bgSize ?? "cover"} options={[["cover", "เต็มพื้นที่"], ["contain", "พอดี"], ["auto", "ขนาดจริง"]]} onChange={(v) => setS(n.id, { bgSize: v === "cover" ? undefined : (v as Style["bgSize"]) })} sticky /></Row>
              <Row label="ตำแหน่งรูป" keys={["bgPosition"]}>
                <Sel value={st.bgPosition ?? "center"} onChange={(v) => setS(n.id, { bgPosition: v === "center" ? undefined : v })}
                  options={[["center", "กึ่งกลาง"], ["top", "บน"], ["bottom", "ล่าง"], ["left", "ซ้าย"], ["right", "ขวา"], ["top left", "บนซ้าย"], ["top right", "บนขวา"], ["bottom left", "ล่างซ้าย"], ["bottom right", "ล่างขวา"]]} />
              </Row>
              <Check label="ปูรูปซ้ำ" checked={!!st.bgRepeat} onChange={(v) => setS(n.id, { bgRepeat: v || undefined })} />
              <ColorMini label="สีชั้นทับรูป" value={st.overlayColor ?? "#071830"} onChange={(v) => setS(n.id, { overlayColor: v })} />
              <Row label={`ความเข้มชั้นสีทับ ${st.overlay ?? 0}%`} keys={["overlay"]}><input type="range" min={0} max={90} value={st.overlay ?? 0} onChange={(e) => setS(n.id, { overlay: +e.target.value || undefined })} className="w-full" /></Row>
            </>
          )}
          <p className="text-xs text-slate-400">วิดีโอพื้นหลังจะมาพร้อมบล็อกวิดีโอในเฟส 2</p>
        </Group>
      )}
    </>
  );
}

function BorderTab({ n, st }: { n: SiteNode; st: Style }) {
  return (
    <>
      <Group title="เส้นขอบ">
        <div className="grid grid-cols-2 gap-2">
          <Row label="ความหนา (px)" keys={["borderWidth"]}><Num value={st.borderWidth} min={0} max={20} onChange={(v) => setS(n.id, { borderWidth: v })} /></Row>
          <Row label="ลายเส้น" keys={["borderStyle"]}><Sel value={st.borderStyle ?? "solid"} onChange={(v) => setS(n.id, { borderStyle: v === "solid" ? undefined : (v as Style["borderStyle"]) })} options={[["solid", "เส้นทึบ"], ["dashed", "เส้นประ"], ["dotted", "จุด"]]} /></Row>
        </div>
        {!!st.borderWidth && <Color label="สีเส้นขอบ" k="borderColor" value={st.borderColor} onChange={(v) => setS(n.id, { borderColor: v })} />}
      </Group>
      <Group title="มุมโค้ง">
        <Row label="ทุกมุม (px)" keys={["radius"]}><Num value={st.radius} min={0} max={999} onChange={(v) => setS(n.id, { radius: v })} /></Row>
        <Row label="แยกแต่ละมุม" keys={["radiusCorners"]}>
          <div className="grid grid-cols-4 gap-1">
            {([["t", "บนซ้าย"], ["r", "บนขวา"], ["b", "ล่างขวา"], ["l", "ล่างซ้าย"]] as [keyof Box, string][]).map(([k, l]) => (
              <label key={k} className="text-center">
                <input type="number" min={0} max={999} value={st.radiusCorners?.[k] ?? ""} placeholder={st.radius !== undefined ? String(st.radius) : ""}
                  onChange={(e) => { const rc = { ...st.radiusCorners, [k]: e.target.value === "" ? undefined : +e.target.value }; setS(n.id, { radiusCorners: Object.values(rc).every((x) => x === undefined) ? undefined : rc }); }}
                  className={cx(field, "px-1 text-center")} />
                <span className="text-[10px] text-slate-400">{l}</span>
              </label>
            ))}
          </div>
        </Row>
      </Group>
      <Group title="เงาและความทึบ">
        <Row label="เงากล่อง" keys={["shadow"]}><Seg value={st.shadow ?? "none"} options={[["none", "ไม่มี"], ["sm", "เบา"], ["md", "กลาง"], ["lg", "เข้ม"]]} onChange={(v) => setS(n.id, { shadow: v === "none" ? undefined : (v as Style["shadow"]) })} sticky /></Row>
        <Row label={`ความทึบ ${st.opacity ?? 100}%`} keys={["opacity"]}><input type="range" min={0} max={100} value={st.opacity ?? 100} onChange={(e) => setS(n.id, { opacity: +e.target.value === 100 ? undefined : +e.target.value })} className="w-full" /></Row>
        <Row label={`เบลอ ${st.blur ?? 0}px`} keys={["blur"]}><input type="range" min={0} max={20} value={st.blur ?? 0} onChange={(e) => setS(n.id, { blur: +e.target.value || undefined })} className="w-full" /></Row>
        {n.type !== "image" && <Row label={`เบลอพื้นหลังด้านหลัง (กระจกฝ้า) ${st.backdropBlur ?? 0}px`} keys={["backdropBlur"]}><input type="range" min={0} max={30} value={st.backdropBlur ?? 0} onChange={(e) => setS(n.id, { backdropBlur: +e.target.value || undefined })} className="w-full" /></Row>}
      </Group>
      <Group title="หมุน ย่อขยาย เลื่อน">
        <Row label={`หมุน ${st.rotate ?? 0}°`} keys={["rotate"]}><input type="range" min={-180} max={180} value={st.rotate ?? 0} onChange={(e) => setS(n.id, { rotate: +e.target.value || undefined })} className="w-full" /></Row>
        <Row label={`ย่อ/ขยาย ${st.scale ?? 100}%`} keys={["scale"]}><input type="range" min={20} max={200} step={5} value={st.scale ?? 100} onChange={(e) => setS(n.id, { scale: +e.target.value === 100 ? undefined : +e.target.value })} className="w-full" /></Row>
        <div className="grid grid-cols-2 gap-2">
          <Row label="เลื่อนแนวนอน (px)" keys={["translateX"]}><Num value={st.translateX} min={-1000} max={1000} onChange={(v) => setS(n.id, { translateX: v || undefined })} /></Row>
          <Row label="เลื่อนแนวตั้ง (px)" keys={["translateY"]}><Num value={st.translateY} min={-1000} max={1000} onChange={(v) => setS(n.id, { translateY: v || undefined })} /></Row>
        </div>
      </Group>
      {n.type === "image" && (
        <Group title="รูป">
          <Row label="การแสดงรูปในกรอบ" keys={["objectFit"]}><Seg value={st.objectFit ?? "cover"} options={[["cover", "เต็มกรอบ (ตัดขอบ)"], ["contain", "พอดีกรอบ"]]} onChange={(v) => setS(n.id, { objectFit: v as Style["objectFit"] })} sticky /></Row>
        </Group>
      )}
    </>
  );
}

const ANIM_DEFAULT: Anim = { type: "fade-in", duration: 700, delay: 0, easing: "ease-out", trigger: "view" };

function AnimTab({ n }: { n: SiteNode }) {
  const { patchNode, setPreview } = useEditor.getState();
  const a = n.anim;
  const set = (p: Partial<Anim>) => patchNode(n.id, { anim: { ...(a ?? ANIM_DEFAULT), ...p } });
  return (
    <>
      <Row label="แอนิเมชันตอนปรากฏ">
        <Sel value={a?.type ?? ""} onChange={(v) => (v ? set({ type: v as AnimType }) : patchNode(n.id, { anim: undefined }))}
          options={[["", "ไม่มี"], ...(Object.keys(ANIM_LABEL) as AnimType[]).map((k) => [k, ANIM_LABEL[k]] as [string, string])]} />
      </Row>
      {a && (
        <>
          <Row label="เริ่มเล่นเมื่อ">
            <Seg value={a.trigger} options={[["view", "เลื่อนมาถึง"], ["load", "เปิดหน้า"]]} onChange={(v) => set({ trigger: v as Anim["trigger"] })} sticky />
          </Row>
          <Row label={`ความยาว ${(a.duration / 1000).toFixed(1)} วินาที`}><input type="range" min={200} max={3000} step={100} value={a.duration} onChange={(e) => set({ duration: +e.target.value })} className="w-full" /></Row>
          <Row label={`หน่วงเวลา ${(a.delay / 1000).toFixed(1)} วินาที`}><input type="range" min={0} max={3000} step={100} value={a.delay} onChange={(e) => set({ delay: +e.target.value })} className="w-full" /></Row>
          <Row label="ความนุ่มนวล (Easing)">
            <Sel value={a.easing} onChange={(v) => set({ easing: v as Anim["easing"] })} options={[["ease-out", "ช้าลงตอนจบ"], ["ease-in", "เร็วขึ้นตอนจบ"], ["ease-in-out", "ช้า-เร็ว-ช้า"], ["ease", "มาตรฐาน"], ["linear", "สม่ำเสมอ"]]} />
          </Row>
          {a.trigger === "view" && <Check label="เล่นซ้ำทุกครั้งที่เลื่อนมาถึง" checked={!!a.repeat} onChange={(v) => set({ repeat: v || undefined })} />}
          <button type="button" onClick={() => setPreview(true)} className="w-full rounded-lg py-2 text-sm font-medium text-navy-800 ring-1 ring-slate-300 hover:bg-slate-50">ดูแอนิเมชัน (โหมดผู้ชม)</button>
          <p className="text-xs text-slate-400">ผู้ชมที่ตั้งเครื่องให้ลดการเคลื่อนไหว จะเห็นบล็อกทันทีโดยไม่มีแอนิเมชัน</p>
        </>
      )}
    </>
  );
}

const KEY_LABEL: Partial<Record<keyof Style, string>> = {
  width: "กว้าง", height: "สูง", minWidth: "กว้างอย่างน้อย", minHeight: "สูงอย่างน้อย", maxWidth: "กว้างสุด", maxHeight: "สูงสุด", contentWidth: "ความกว้างเนื้อหา",
  display: "รูปแบบการเรียง", flexDirection: "ทิศทาง", flexWrap: "ขึ้นบรรทัดใหม่", justifyContent: "จัดแนว", alignItems: "จัดแนว", alignSelf: "จัดตัวเอง", gap: "ระยะห่าง", gridColumns: "คอลัมน์", flex: "ขยายเต็ม",
  padding: "Padding", margin: "Margin", order: "ลำดับ", overflow: "ล้นกล่อง", position: "ตำแหน่ง", top: "บน", right: "ขวา", bottom: "ล่าง", left: "ซ้าย", zIndex: "ชั้น (z-index)",
  background: "สีพื้นหลัง", backgroundImage: "รูปพื้นหลัง", gradient: "ไล่สี", overlay: "ชั้นสีทับ", color: "สีตัวอักษร", fontFamily: "ฟอนต์", fontSize: "ขนาดตัวอักษร", fontWeight: "น้ำหนัก",
  lineHeight: "ระยะบรรทัด", textAlign: "จัดข้อความ", radius: "มุมโค้ง", shadow: "เงา", opacity: "ความทึบ", hide: "ซ่อน",
};

function ResponsiveTab({ n }: { n: SiteNode }) {
  const device = useEditor((s) => s.device);
  const { updateStyle, resetDevice, setDevice } = useEditor.getState();
  return (
    <>
      <p className="text-slate-500">ค่าของ Desktop ส่งต่อไป Tablet และมือถือ ตั้งค่าเฉพาะอุปกรณ์ได้โดยสลับมุมมองที่แถบด้านบนแล้วแก้ค่า</p>
      <Group title="แสดง / ซ่อนตามอุปกรณ์">
        {DEVICES.map((d) => {
          const hidden = !!effectiveStyle(n, d).hide;
          return <Check key={d} label={`ซ่อนบน${DEVICE_NAME[d]}`} checked={hidden} onChange={(v) => updateStyle(n.id, { hide: v ? true : d === "desktop" ? undefined : false }, undefined, d)} />;
        })}
      </Group>
      <Group title={`ลำดับบน${DEVICE_NAME[device]}`}>
        <Row label="ลำดับในกล่องแม่ (เลขน้อยขึ้นก่อน)" keys={["order"]} hint="เช่น ให้รูปขึ้นก่อนข้อความเฉพาะบนมือถือ: เลือกมุมมองมือถือ แล้วใส่ -1 ที่รูป">
          <Num value={effectiveStyle(n, device).order} min={-20} max={20} onChange={(v) => updateStyle(n.id, { order: v })} />
        </Row>
      </Group>
      <Group title="ค่าที่ตั้งเฉพาะอุปกรณ์">
        {(["tablet", "mobile"] as const).map((d) => {
          const keys = Object.keys(n.responsive?.[d] ?? {}) as (keyof Style)[];
          return (
            <div key={d} className="rounded-lg bg-slate-50 p-2.5">
              <div className="flex items-center justify-between">
                <button type="button" className={cx("text-sm font-medium", device === d ? "text-navy-900" : "text-navy-700 underline")} onClick={() => setDevice(d)}>{DEVICE_NAME[d]}</button>
                {keys.length > 0 && <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => resetDevice(n.id, d)}>ล้างค่า{DEVICE_NAME[d]}</button>}
              </div>
              <p className="mt-1 text-xs text-slate-500">{keys.length ? keys.map((k) => KEY_LABEL[k] ?? k).join(" · ") : "ใช้ค่าตาม Desktop ทั้งหมด"}</p>
            </div>
          );
        })}
      </Group>
    </>
  );
}

function AdvancedTab({ n, st }: { n: SiteNode; st: Style }) {
  const { patchNode } = useEditor.getState();
  const pos = st.position ?? "static";
  return (
    <>
      <Row label="ชื่อบล็อก (เห็นเฉพาะใน Editor)"><Txt value={n.name ?? ""} onChange={(v) => patchNode(n.id, { name: v || undefined })} placeholder={TYPE_LABEL[n.type]} /></Row>
      {(n.type === "section" || n.type === "box") && (
        <Row label="Anchor ID" hint="ใช้ทำลิงก์เลื่อนมาที่นี่ เช่น ใส่ contact แล้วปุ่มลิงก์ #contact">
          <Txt value={str(n.props.anchor)} onChange={(v) => setP(n.id, { anchor: v.replace(/[^a-zA-Z0-9_-]/g, "") || undefined })} />
        </Row>
      )}
      <Group title="ตำแหน่ง">
        <Row label="ชนิดตำแหน่ง" keys={["position"]}>
          <Sel value={pos} onChange={(v) => setS(n.id, { position: v === "static" ? undefined : (v as Style["position"]) })}
            options={[["static", "ปกติ (ตามลำดับ)"], ["relative", "ขยับจากที่เดิม"], ["absolute", "ลอยในกล่องแม่"], ["fixed", "ลอยติดหน้าจอ"], ["sticky", "ติดขอบเมื่อเลื่อน"]]} />
        </Row>
        {pos !== "static" && (
          <div className="grid grid-cols-2 gap-2">
            {(["top", "right", "bottom", "left"] as const).map((k) => (
              <Row key={k} label={{ top: "บน", right: "ขวา", bottom: "ล่าง", left: "ซ้าย" }[k]} keys={[k]}><Length value={st[k]} placeholder="auto" onChange={(v) => setS(n.id, { [k]: v })} /></Row>
            ))}
          </div>
        )}
        <Row label="ชั้น (z-index)" keys={["zIndex"]} hint="เลขมากอยู่ด้านหน้า"><Num value={st.zIndex} min={-10} max={999} onChange={(v) => setS(n.id, { zIndex: v })} /></Row>
        {(pos === "absolute" || pos === "fixed") && <p className="text-xs text-amber-700">บล็อกลอยจะไม่ดันบล็อกอื่น ตรวจทุกอุปกรณ์ว่าไม่ทับเนื้อหา การลากวางแบบอิสระพร้อมเส้นจัดแนวจะมาในรอบ 1D</p>}
      </Group>
      <Group title="การแสดงผล">
        <Check label="ซ่อนทุกอุปกรณ์ (ยังเห็นจาง ๆ ใน Editor)" checked={!!n.hidden} onChange={(v) => patchNode(n.id, { hidden: v || undefined })} />
        <Check label="ล็อก กันลบหรือลากย้ายโดยไม่ตั้งใจ" checked={!!n.locked} onChange={(v) => patchNode(n.id, { locked: v || undefined })} />
      </Group>
      <p className="text-xs text-slate-400">รหัสบล็อก {n.id}</p>
    </>
  );
}

// ---------------------------------------------------------------------------- controls
const field = "block w-full rounded-md border-0 px-2.5 py-1.5 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5 border-b border-slate-100 pb-4 last:border-0">
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</p>
      {children}
    </section>
  );
}

/** Amber dot when one of `keys` is set only for the current device; click clears that override. */
function OverrideDot({ keys }: { keys: (keyof Style)[] }) {
  const ctx = useContext(NodeCtx);
  if (!ctx || ctx.device === "desktop") return null;
  const o = ctx.n.responsive?.[ctx.device];
  const set = keys.filter((k) => o && o[k] !== undefined);
  if (!set.length) return null;
  return (
    <button type="button" title={`ตั้งเฉพาะ${DEVICE_NAME[ctx.device]} · คลิกเพื่อกลับไปใช้ค่าหลัก`}
      onClick={(e) => { e.preventDefault(); useEditor.getState().updateStyle(ctx.n.id, Object.fromEntries(set.map((k) => [k, undefined]))); }}
      className="ml-1 inline-block h-2 w-2 rounded-full bg-amber-500 align-middle hover:ring-2 hover:ring-amber-200" />
  );
}

function Row({ label, hint, children, keys }: { label: string; hint?: string; children: ReactNode; keys?: (keyof Style)[] }) {
  return (
    <div className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}{keys && <OverrideDot keys={keys} />}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </div>
  );
}
function Txt({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={field} />;
}
function Num({ value, onChange, min, max, step = 1 }: { value?: number; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number }) {
  return <input type="number" value={value ?? ""} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === "" ? undefined : Math.min(max ?? Infinity, Math.max(min ?? -Infinity, +e.target.value)))} className={field} />;
}

const UNITS = ["px", "%", "rem", "em", "vw", "vh", "auto", "fit-content"] as const;
/** Number + unit picker (px, %, rem, em, vw, vh) or a keyword (auto, fit-content). */
function Length({ value, onChange, placeholder }: { value?: string; onChange: (v: string | undefined) => void; placeholder?: string }) {
  const m = /^(-?\d*\.?\d+)(px|%|rem|em|vw|vh)$/.exec(value ?? "");
  const keyword = value === "auto" || value === "fit-content" ? value : null;
  const [unit, setUnit] = useState<string>(m?.[2] ?? keyword ?? "px");
  const num = m?.[1] ?? "";
  const u = keyword ?? m?.[2] ?? unit;
  return (
    <div className="flex rounded-md ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-navy-600">
      <input
        type="number" value={keyword ? "" : num} disabled={!!keyword} placeholder={keyword ? "" : placeholder}
        onChange={(e) => onChange(e.target.value === "" ? undefined : `${e.target.value}${u === "auto" || u === "fit-content" ? "px" : u}`)}
        className="min-w-0 flex-1 rounded-l-md border-0 bg-transparent px-2 py-1.5 text-sm focus:ring-0 disabled:bg-slate-50"
      />
      <select value={u} onChange={(e) => { const nu = e.target.value; setUnit(nu); if (nu === "auto" || nu === "fit-content") onChange(nu); else if (num) onChange(`${num}${nu}`); else if (keyword) onChange(undefined); }}
        className="w-[4.5rem] shrink-0 rounded-r-md border-0 border-l border-slate-200 bg-slate-50 py-1.5 pr-5 pl-1.5 text-xs focus:ring-0">
        {UNITS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    </div>
  );
}
function Sel({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={field}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
/** Segmented buttons. Clicking the active one again clears it, unless `sticky`. */
function Seg({ value, onChange, options, sticky }: { value: string; onChange: (v: string) => void; options: [string, string][]; sticky?: boolean }) {
  return (
    <div className="flex rounded-md bg-slate-100 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(value === v && !sticky ? "" : v)} className={cx("flex-1 rounded px-1.5 py-1 text-xs", value === v ? "bg-white font-medium text-navy-900 shadow-sm" : "text-slate-600 hover:text-navy-800")}>{l}</button>
      ))}
    </div>
  );
}
function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className={cx("flex-1 rounded-md px-2 py-1 text-xs ring-1", on ? "bg-navy-800 text-white ring-navy-800" : "text-slate-600 ring-slate-300 hover:bg-slate-50")}>{children}</button>;
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
      {label}
    </label>
  );
}
function Color({ label, value, onChange, k }: { label: string; value?: string; onChange: (v: string | undefined) => void; k?: keyof Style }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <Row label={label} keys={k ? [k] : undefined}>
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5" />
        <input value={value ?? ""} placeholder="ไม่มี" onChange={(e) => onChange(e.target.value || undefined)} className={field} />
        {value && <button type="button" onClick={() => onChange(undefined)} className="shrink-0 text-xs text-slate-500 hover:text-red-600">ล้าง</button>}
      </div>
    </Row>
  );
}
function ColorMini({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      <div className="flex items-center gap-1.5">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="h-8 w-9 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5" />
        <input value={value} onChange={(e) => onChange(e.target.value)} className={cx(field, "px-1.5 text-xs")} />
      </div>
    </label>
  );
}
function BoxField({ value, onChange, min = -200 }: { value?: Box; onChange: (v: Box | undefined) => void; min?: number }) {
  const v = value ?? {};
  const same = v.t === v.r && v.r === v.b && v.b === v.l;
  const [linked, setLinked] = useState(same);
  const set = (side: keyof Box, x: number | undefined) => {
    const next: Box = linked ? { t: x, r: x, b: x, l: x } : { ...v, [side]: x };
    onChange(Object.values(next).every((n) => n === undefined) ? undefined : next);
  };
  const sides: [keyof Box, string][] = [["t", "บน"], ["r", "ขวา"], ["b", "ล่าง"], ["l", "ซ้าย"]];
  return (
    <div>
      <label className="mb-1 flex items-center gap-1 text-xs text-slate-500">
        <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} className="h-3.5 w-3.5" /> ปรับทุกด้านพร้อมกัน
      </label>
      {linked ? (
        <Num value={v.t} min={min} max={400} onChange={(x) => set("t", x)} />
      ) : (
        <div className="grid grid-cols-4 gap-1">
          {sides.map(([k, l]) => (
            <label key={k} className="text-center">
              <input type="number" value={v[k] ?? ""} min={min} max={400} onChange={(e) => set(k, e.target.value === "" ? undefined : +e.target.value)} className={cx(field, "px-1 text-center")} />
              <span className="text-[10px] text-slate-400">{l}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
