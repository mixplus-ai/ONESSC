// Full-screen drag-and-drop editor for one "ออกแบบเองแบบลากวาง" block inside the home / about page builder.
// Edits stay here until "นำไปใช้"; the page builder's "บันทึกทั้งหมด" then puts them on the website.
import { useCallback, useEffect } from "react";
import { ChevronLeftIcon } from "../../../../components/icons";
import { normalizeDoc, type SiteDoc } from "../../../../lib/site/model";
import { useEditor } from "../../../../lib/site/store";
import { Canvas } from "./editor/Canvas";
import { DeviceZoom, PreviewToggle, UndoRedo, useEditorShortcuts } from "./editor/Controls";
import { Inspector } from "./editor/Inspector";
import { LeftPanel } from "./editor/LeftPanel";
import { PreviewAware } from "./SiteEditor";

export default function FreeEditor({ title, doc, onApply, onClose }: { title: string; doc: SiteDoc; onApply: (d: SiteDoc) => void; onClose: () => void }) {
  useEffect(() => {
    useEditor.getState().reset(normalizeDoc(doc));
    useEditor.getState().setPreview(false);
    // load once per open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const apply = useCallback(() => { onApply(useEditor.getState().doc); onClose(); }, [onApply, onClose]);
  const cancel = () => {
    if (useEditor.getState().past.length && !confirm("ยกเลิกการแก้ไขในบล็อกนี้? สิ่งที่แก้ตั้งแต่เปิด Editor จะหายไป")) return;
    onClose();
  };
  useEditorShortcuts(apply);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-slate-100 text-slate-800" role="dialog" aria-modal="true" aria-label={`แก้ไข ${title}`}>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
        <button type="button" onClick={cancel} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
          <ChevronLeftIcon className="h-4 w-4" /> ยกเลิก
        </button>
        <span className="hidden max-w-56 truncate border-l border-slate-200 pl-3 text-sm font-medium text-navy-900 md:inline">{title}</span>
        <UndoRedo />
        <DeviceZoom />
        <span className="hidden text-xs text-slate-500 xl:inline">นำไปใช้แล้ว กด “บันทึกทั้งหมด” เพื่อขึ้นเว็บ</span>
        <PreviewToggle />
        <button type="button" onClick={apply} title="ใช้การแก้ไขนี้กับบล็อก (Ctrl+S)" className="rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy-700">นำไปใช้</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <PreviewAware><LeftPanel /></PreviewAware>
        <Canvas />
        <PreviewAware><Inspector /></PreviewAware>
      </div>
    </div>
  );
}
