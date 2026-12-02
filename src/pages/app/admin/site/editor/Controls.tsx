// Toolbar pieces and keyboard shortcuts shared by the page editor and the in-page free-design block editor.
import { useEffect } from "react";
import { DesktopIcon, MobileIcon, RedoIcon, TabletIcon, UndoIcon } from "../../../../../components/icons";
import { DEVICE_WIDTH, findNode, type Device } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const ZOOMS = [50, 67, 75, 90, 100, 125, 150];

export function TbBtn({ children, label, onClick, disabled }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">
      {children}
    </button>
  );
}

export function UndoRedo() {
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const { undo, redo } = useEditor.getState();
  return (
    <div className="flex items-center border-l border-slate-200 pl-2">
      <TbBtn label="ย้อนกลับ (Ctrl+Z)" onClick={undo} disabled={!canUndo}><UndoIcon className="h-4 w-4" /></TbBtn>
      <TbBtn label="ทำซ้ำ (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}><RedoIcon className="h-4 w-4" /></TbBtn>
    </div>
  );
}

export function DeviceZoom() {
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const { setDevice, setZoom } = useEditor.getState();
  const devices: [Device, string, typeof DesktopIcon][] = [["desktop", "Desktop", DesktopIcon], ["tablet", "Tablet", TabletIcon], ["mobile", "มือถือ", MobileIcon]];
  const customWidth = useEditor((s) => s.customWidth);
  const zi = ZOOMS.indexOf(zoom);
  return (
    <div className="mx-auto flex items-center gap-2">
      <div className="flex rounded-lg bg-slate-100 p-0.5">
        {devices.map(([d, label, Icon]) => (
          <button key={d} type="button" onClick={() => setDevice(d)} title={`${label} (${DEVICE_WIDTH[d]}px)`} className={cx("flex items-center gap-1 rounded-md px-2.5 py-1 text-xs", device === d ? "bg-white font-medium text-navy-900 shadow-sm" : "text-slate-500 hover:text-navy-800")}>
            <Icon className="h-4 w-4" /><span className="hidden lg:inline">{label}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1 text-xs text-slate-500" title="ขนาดหน้าจอกำหนดเอง (320–2560px) การแก้ค่าจะไปที่อุปกรณ์ตามความกว้างนี้">
        <input
          key={customWidth ?? `d-${device}`}
          type="number" min={320} max={2560} step={10}
          defaultValue={customWidth ?? DEVICE_WIDTH[device]}
          onKeyDown={(e) => { if (e.key === "Enter") useEditor.getState().setCustomWidth(+(e.target as HTMLInputElement).value); }}
          onBlur={(e) => { const v = +e.target.value; if (v && v !== (customWidth ?? DEVICE_WIDTH[device])) useEditor.getState().setCustomWidth(v); }}
          className={cx("w-16 rounded-md border-0 px-1.5 py-1 text-right text-xs ring-1", customWidth ? "ring-amber-400" : "ring-slate-200")}
        />
        px
      </label>
      <div className="flex items-center text-xs text-slate-600">
        <TbBtn label="ซูมออก" onClick={() => setZoom(zi > 0 ? ZOOMS[zi - 1] : zi === -1 ? 75 : ZOOMS[0])}>−</TbBtn>
        <button type="button" onClick={() => setZoom(0)} title="พอดีจอ" className="w-14 rounded px-1 py-1 hover:bg-slate-100">{zoom === 0 ? "พอดีจอ" : `${zoom}%`}</button>
        <TbBtn label="ซูมเข้า" onClick={() => setZoom(zi >= 0 && zi < ZOOMS.length - 1 ? ZOOMS[zi + 1] : zi === -1 ? 100 : ZOOMS[ZOOMS.length - 1])}>+</TbBtn>
      </div>
    </div>
  );
}

export function PreviewToggle() {
  const preview = useEditor((s) => s.preview);
  return (
    <button type="button" onClick={() => useEditor.getState().setPreview(!preview)} className={cx("rounded-lg px-3 py-1.5 text-sm", preview ? "bg-navy-800 text-white" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50")} title="ซ่อนเครื่องมือ ดูแบบที่ผู้ชมเห็น (Esc เพื่อกลับ)">
      {preview ? "กลับไปแก้ไข" : "ดูแบบผู้ชม"}
    </button>
  );
}

/** Ctrl/⌘ shortcuts, Delete, Esc, arrows, Enter. `onSave` runs on Ctrl/⌘+S. */
export function useEditorShortcuts(onSave: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if (mod && k === "y") { e.preventDefault(); s.redo(); }
      else if (mod && k === "s") { e.preventDefault(); onSave(); }
      else if (mod && k === "c" && s.selected) { e.preventDefault(); s.copy(s.selected); }
      else if (mod && k === "v") { e.preventDefault(); s.paste(); }
      else if (mod && k === "d" && s.selected) { e.preventDefault(); s.duplicate(s.selected); }
      else if ((e.key === "Delete" || e.key === "Backspace") && s.selected) { e.preventDefault(); s.remove(s.selected); }
      else if (e.key === "Escape") { s.select(null); if (s.preview) s.setPreview(false); }
      else if ((e.key === "ArrowUp" || e.key === "ArrowLeft") && s.selected) { e.preventDefault(); s.moveBy(s.selected, -1); }
      else if ((e.key === "ArrowDown" || e.key === "ArrowRight") && s.selected) { e.preventDefault(); s.moveBy(s.selected, 1); }
      else if (e.key === "Enter" && s.selected) {
        const n = findNode(s.doc.root, s.selected);
        if (n && (n.type === "text" || n.type === "button")) { e.preventDefault(); s.setEditingText(n.id); }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onSave]);
}
