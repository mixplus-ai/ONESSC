// Right sidebar: properties of the selected block. Values show what applies on the current device;
// edits on Tablet/Mobile are saved as overrides for that device only.
import { useState, type ReactNode } from "react";
import { ImageUpload } from "../../../../../components/ImageUpload";
import { DesktopIcon, MobileIcon, TabletIcon } from "../../../../../components/icons";
import { TEXT_TAGS, TYPE_LABEL } from "../../../../../lib/site/blocks";
import { effectiveStyle, findNode, findParent, type Box, type Device, type SiteNode, type Style } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const DEVICE_NAME: Record<Device, string> = { desktop: "Desktop", tablet: "Tablet", mobile: "มือถือ" };
const DEVICE_ICON = { desktop: DesktopIcon, tablet: TabletIcon, mobile: MobileIcon };
type Tab = "content" | "layout" | "design" | "advanced";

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
  const tabs: [Tab, string][] = [["content", "เนื้อหา"], ["layout", "จัดวาง"], ["design", "ดีไซน์"], ["advanced", "ขั้นสูง"]];

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <p className="text-xs text-slate-500">{TYPE_LABEL[n.type]}</p>
        <p className="truncate font-semibold text-navy-900">{n.name || TYPE_LABEL[n.type]}</p>
        <div className={cx("mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs", device === "desktop" ? "bg-slate-50 text-slate-600" : "bg-amber-50 text-amber-800")}>
          <DevIcon className="h-4 w-4" />
          <span className="flex-1">{device === "desktop" ? "ค่าหลัก ใช้กับทุกอุปกรณ์" : `ค่าที่แก้ตอนนี้ใช้เฉพาะ${DEVICE_NAME[device]}`}</span>
          {overridden && <button type="button" className="font-medium underline" onClick={() => useEditor.getState().resetDevice(n.id)}>ล้างค่า{DEVICE_NAME[device]}</button>}
        </div>
      </div>
      <div className="grid grid-cols-4 border-b border-slate-200 text-xs font-medium">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx("py-2", tab === k ? "border-b-2 border-navy-700 text-navy-800" : "text-slate-500 hover:text-navy-700")}>{label}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm" key={`${n.id}:${device}`}>
        {tab === "content" && <ContentTab n={n} />}
        {tab === "layout" && <LayoutTab n={n} st={st} parent={parent} />}
        {tab === "design" && <DesignTab n={n} st={st} />}
        {tab === "advanced" && <AdvancedTab n={n} st={st} />}
      </div>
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
        <Row label="ชนิดข้อความ">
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
      <p className="text-slate-500">มีบล็อกข้างใน {n.children?.length ?? 0} รายการ ปรับการเรียงได้ที่แท็บ จัดวาง และสีพื้นหลังที่แท็บ ดีไซน์</p>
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
  return (
    <>
      <Group title="ขนาด">
        <div className="grid grid-cols-2 gap-2">
          <Row label="กว้าง"><Txt value={st.width ?? ""} onChange={(v) => setS(n.id, { width: v || undefined })} placeholder="auto" /></Row>
          <Row label="กว้างสุด"><Txt value={st.maxWidth ?? ""} onChange={(v) => setS(n.id, { maxWidth: v || undefined })} placeholder="none" /></Row>
          <Row label="สูง"><Txt value={st.height ?? ""} onChange={(v) => setS(n.id, { height: v || undefined })} placeholder="auto" /></Row>
          <Row label="สูงอย่างน้อย"><Txt value={st.minHeight ?? ""} onChange={(v) => setS(n.id, { minHeight: v || undefined })} placeholder="0" /></Row>
        </div>
        <p className="text-xs text-slate-400">ใส่หน่วยได้ เช่น 320px, 50%, 20rem, 100vh, auto</p>
        {n.type === "section" && (
          <Row label="ความกว้างเนื้อหาข้างใน" hint="พื้นหลังเต็มจอเสมอ เนื้อหากว้างไม่เกินค่านี้ (เว้นว่าง = เต็มจอ)">
            <Txt value={st.contentWidth ?? ""} onChange={(v) => setS(n.id, { contentWidth: v || undefined })} placeholder="1200px" />
          </Row>
        )}
      </Group>
      {container && (
        <Group title="การเรียงบล็อกข้างใน">
          <Seg value={st.display === "grid" ? "grid" : st.flexDirection === "row" ? "row" : "column"} options={[["column", "บนลงล่าง"], ["row", "ซ้ายไปขวา"], ["grid", "ตาราง"]]}
            onChange={(v) => setS(n.id, v === "grid" ? { display: "grid", gridColumns: st.gridColumns ?? 3 } : { display: "flex", flexDirection: v as "row" | "column" })} />
          {st.display === "grid" ? (
            <Row label="จำนวนคอลัมน์"><Num value={st.gridColumns} min={1} max={12} onChange={(v) => setS(n.id, { gridColumns: v })} /></Row>
          ) : (
            <>
              <Row label={st.flexDirection === "row" ? "จัดแนวนอน" : "จัดแนวตั้ง"}>
                <Sel value={st.justifyContent ?? "flex-start"} onChange={(v) => setS(n.id, { justifyContent: v as Style["justifyContent"] })}
                  options={[["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"], ["space-between", "กระจายเต็ม"], ["space-around", "เว้นระยะเท่ากัน"]]} />
              </Row>
              <Row label={st.flexDirection === "row" ? "จัดแนวตั้ง" : "จัดแนวนอน"}>
                <Sel value={st.alignItems ?? "stretch"} onChange={(v) => setS(n.id, { alignItems: v as Style["alignItems"] })}
                  options={[["stretch", "ยืดเต็ม"], ["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"]]} />
              </Row>
              {st.flexDirection === "row" && <Check label="ขึ้นบรรทัดใหม่เมื่อไม่พอ" checked={st.flexWrap === "wrap"} onChange={(v) => setS(n.id, { flexWrap: v ? "wrap" : "nowrap" })} />}
            </>
          )}
          <Row label="ระยะห่างระหว่างบล็อก (px)"><Num value={st.gap} min={0} max={200} onChange={(v) => setS(n.id, { gap: v })} /></Row>
        </Group>
      )}
      {inFlex && (
        <Group title="ตำแหน่งในกล่องแม่">
          <Row label="จัดตัวเอง">
            <Sel value={st.alignSelf ?? "auto"} onChange={(v) => setS(n.id, { alignSelf: v === "auto" ? undefined : (v as Style["alignSelf"]) })}
              options={[["auto", "ตามกล่องแม่"], ["flex-start", "ชิดต้น"], ["center", "กึ่งกลาง"], ["flex-end", "ชิดท้าย"], ["stretch", "ยืดเต็ม"]]} />
          </Row>
          <Check label="ขยายเต็มพื้นที่ที่เหลือ" checked={st.flex === "1"} onChange={(v) => setS(n.id, { flex: v ? "1" : undefined })} />
        </Group>
      )}
      <Group title="ระยะห่าง">
        <BoxField label="ระยะขอบใน (Padding)" value={st.padding} onChange={(v) => setS(n.id, { padding: v })} />
        <BoxField label="ระยะขอบนอก (Margin)" value={st.margin} onChange={(v) => setS(n.id, { margin: v })} />
      </Group>
    </>
  );
}

function DesignTab({ n, st }: { n: SiteNode; st: Style }) {
  const hasText = n.type === "text" || n.type === "button" || n.type === "section" || n.type === "box";
  return (
    <>
      {n.type !== "image" && (
        <Group title="พื้นหลัง">
          <Color label="สีพื้นหลัง" value={st.background} onChange={(v) => setS(n.id, { background: v })} />
          {(n.type === "section" || n.type === "box") && (
            <>
              <Row label="รูปพื้นหลัง"><ImageUpload value={st.backgroundImage ?? ""} onChange={(url) => setS(n.id, { backgroundImage: url || undefined })} folder="pages" /></Row>
              {st.backgroundImage && (
                <>
                  <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setS(n.id, { backgroundImage: undefined })}>เอารูปพื้นหลังออก</button>
                  <Row label={`ความเข้มชั้นสีทับรูป ${st.overlay ?? 0}%`}><input type="range" min={0} max={90} value={st.overlay ?? 0} onChange={(e) => setS(n.id, { overlay: +e.target.value || undefined })} className="w-full" /></Row>
                </>
              )}
            </>
          )}
        </Group>
      )}
      {hasText && (
        <Group title="ตัวอักษร">
          <Color label="สีตัวอักษร" value={st.color} onChange={(v) => setS(n.id, { color: v })} />
          <div className="grid grid-cols-2 gap-2">
            <Row label="ขนาด (px)"><Num value={st.fontSize} min={8} max={160} onChange={(v) => setS(n.id, { fontSize: v })} /></Row>
            <Row label="น้ำหนัก">
              <Sel value={String(st.fontWeight ?? "")} onChange={(v) => setS(n.id, { fontWeight: v ? +v : undefined })}
                options={[["", "ค่าเริ่มต้น"], ["300", "บาง"], ["400", "ปกติ"], ["500", "กลาง"], ["600", "หนา"], ["700", "หนามาก"], ["800", "หนาพิเศษ"]]} />
            </Row>
            <Row label="ระยะบรรทัด"><Num value={st.lineHeight} min={0.8} max={3} step={0.05} onChange={(v) => setS(n.id, { lineHeight: v })} /></Row>
            <Row label="ระยะตัวอักษร"><Num value={st.letterSpacing} min={-5} max={20} step={0.5} onChange={(v) => setS(n.id, { letterSpacing: v })} /></Row>
          </div>
          <Seg value={st.textAlign ?? ""} options={[["left", "ซ้าย"], ["center", "กลาง"], ["right", "ขวา"], ["justify", "เต็ม"]]} onChange={(v) => setS(n.id, { textAlign: (v || undefined) as Style["textAlign"] })} />
        </Group>
      )}
      {n.type === "image" && (
        <Group title="รูป">
          <Seg value={st.objectFit ?? "cover"} options={[["cover", "เต็มกรอบ (ตัดขอบ)"], ["contain", "พอดีกรอบ"]]} onChange={(v) => setS(n.id, { objectFit: v as Style["objectFit"] })} />
        </Group>
      )}
      <Group title="ขอบและเงา">
        <div className="grid grid-cols-2 gap-2">
          <Row label="มุมโค้ง (px)"><Num value={st.radius} min={0} max={999} onChange={(v) => setS(n.id, { radius: v })} /></Row>
          <Row label="เส้นขอบ (px)"><Num value={st.borderWidth} min={0} max={20} onChange={(v) => setS(n.id, { borderWidth: v })} /></Row>
        </div>
        {!!st.borderWidth && <Color label="สีเส้นขอบ" value={st.borderColor} onChange={(v) => setS(n.id, { borderColor: v })} />}
        <Row label="เงา"><Seg value={st.shadow ?? "none"} options={[["none", "ไม่มี"], ["sm", "เบา"], ["md", "กลาง"], ["lg", "เข้ม"]]} onChange={(v) => setS(n.id, { shadow: v === "none" ? undefined : (v as Style["shadow"]) })} /></Row>
        <Row label={`ความทึบ ${st.opacity ?? 100}%`}><input type="range" min={0} max={100} value={st.opacity ?? 100} onChange={(e) => setS(n.id, { opacity: +e.target.value === 100 ? undefined : +e.target.value })} className="w-full" /></Row>
      </Group>
    </>
  );
}

function AdvancedTab({ n, st }: { n: SiteNode; st: Style }) {
  const device = useEditor((s) => s.device);
  const { patchNode } = useEditor.getState();
  return (
    <>
      <Row label="ชื่อบล็อก (เห็นเฉพาะใน Editor)"><Txt value={n.name ?? ""} onChange={(v) => patchNode(n.id, { name: v || undefined })} placeholder={TYPE_LABEL[n.type]} /></Row>
      {(n.type === "section" || n.type === "box") && (
        <Row label="Anchor ID" hint="ใช้ทำลิงก์เลื่อนมาที่นี่ เช่น ใส่ contact แล้วปุ่มลิงก์ #contact">
          <Txt value={str(n.props.anchor)} onChange={(v) => setP(n.id, { anchor: v.replace(/[^a-zA-Z0-9_-]/g, "") || undefined })} />
        </Row>
      )}
      <Group title="การแสดงผล">
        <Check label={`ซ่อนบน${DEVICE_NAME[device]}`} checked={!!st.hide} onChange={(v) => setS(n.id, { hide: v || undefined })} />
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
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}
function Txt({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={field} />;
}
function Num({ value, onChange, min, max, step = 1 }: { value?: number; onChange: (v: number | undefined) => void; min?: number; max?: number; step?: number }) {
  return <input type="number" value={value ?? ""} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === "" ? undefined : Math.min(max ?? Infinity, Math.max(min ?? -Infinity, +e.target.value)))} className={field} />;
}
function Sel({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={field}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
function Seg({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="flex rounded-md bg-slate-100 p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(value === v && v !== "column" && v !== "cover" && v !== "none" ? "" : v)} className={cx("flex-1 rounded px-1.5 py-1 text-xs", value === v ? "bg-white font-medium text-navy-900 shadow-sm" : "text-slate-600 hover:text-navy-800")}>{l}</button>
      ))}
    </div>
  );
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
      {label}
    </label>
  );
}
function Color({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <Row label={label}>
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5" />
        <input value={value ?? ""} placeholder="ไม่มี" onChange={(e) => onChange(e.target.value || undefined)} className={field} />
        {value && <button type="button" onClick={() => onChange(undefined)} className="shrink-0 text-xs text-slate-500 hover:text-red-600">ล้าง</button>}
      </div>
    </Row>
  );
}
function BoxField({ label, value, onChange }: { label: string; value?: Box; onChange: (v: Box | undefined) => void }) {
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
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600">{label}</span>
        <label className="flex items-center gap-1 text-xs text-slate-500">
          <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} className="h-3.5 w-3.5" /> ปรับทุกด้านพร้อมกัน
        </label>
      </div>
      {linked ? (
        <Num value={v.t} min={-200} max={400} onChange={(x) => set("t", x)} />
      ) : (
        <div className="grid grid-cols-4 gap-1">
          {sides.map(([k, l]) => (
            <label key={k} className="text-center">
              <input type="number" value={v[k] ?? ""} min={-200} max={400} onChange={(e) => set(k, e.target.value === "" ? undefined : +e.target.value)} className={cx(field, "px-1 text-center")} />
              <span className="text-[10px] text-slate-400">{l}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
