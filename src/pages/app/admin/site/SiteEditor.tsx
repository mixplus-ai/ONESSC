// Full-screen website editor: top toolbar, left (add / layers / pages), canvas, right inspector.
// Drafts auto-save a few seconds after each change; nothing here touches the live website.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert, Loading } from "../../../../components/ui";
import { ChevronLeftIcon, DesktopIcon, EyeIcon, MobileIcon, RedoIcon, TabletIcon, UndoIcon } from "../../../../components/icons";
import { useAuth } from "../../../../lib/auth";
import { errorMessage } from "../../../../lib/supabase";
import { ConflictError, listPages, loadPage, saveDraft, saveVersion, type SitePage } from "../../../../lib/site/api";
import { DEVICE_WIDTH, findNode, type Device } from "../../../../lib/site/model";
import { useEditor } from "../../../../lib/site/store";
import { Canvas } from "./editor/Canvas";
import { Inspector } from "./editor/Inspector";
import { LeftPanel } from "./editor/LeftPanel";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const AUTOSAVE_MS = 2500;
const ZOOMS = [50, 67, 75, 90, 100, 125, 150];

export default function SiteEditor() {
  const { id = "" } = useParams();
  const { profile, can } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState<SitePage | null>(null);
  const [pages, setPages] = useState<SitePage[]>([]);
  const [err, setErr] = useState("");
  const rev = useRef(0);
  const saving = useRef<Promise<void> | null>(null);

  const doc = useEditor((s) => s.doc);
  const status = useEditor((s) => s.status);
  const saveError = useEditor((s) => s.saveError);

  // load the page
  useEffect(() => {
    let live = true;
    setPage(null);
    setErr("");
    Promise.all([loadPage(id), listPages()])
      .then(([p, all]) => {
        if (!live) return;
        rev.current = p.draft_rev;
        useEditor.getState().reset(p.draft);
        setPage(p);
        setPages(all);
      })
      .catch((e) => live && setErr(errorMessage(e)));
    return () => { live = false; };
  }, [id]);

  const save = useCallback(async (manual = false) => {
    const st = useEditor.getState();
    if (saving.current) await saving.current;
    if (!manual && useEditor.getState().status !== "dirty") return;
    const snapshot = useEditor.getState().doc;
    st.setStatus("saving");
    const run = (async () => {
      try {
        if (useEditor.getState().status === "saving") rev.current = await saveDraft(id, snapshot, rev.current);
        if (manual) await saveVersion(id, snapshot);
        // more edits may have come in while saving
        useEditor.getState().setStatus(useEditor.getState().doc === snapshot ? "saved" : "dirty");
      } catch (e) {
        useEditor.getState().setStatus("error", e instanceof ConflictError ? e.message : errorMessage(e));
      }
    })();
    saving.current = run;
    await run;
    saving.current = null;
  }, [id]);

  // auto-save
  useEffect(() => {
    if (status !== "dirty") return;
    const t = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [doc, status, save]);

  // warn before leaving with unsaved edits
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (useEditor.getState().status !== "saved") { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  // keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      const s = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); }
      else if (mod && k === "y") { e.preventDefault(); s.redo(); }
      else if (mod && k === "s") { e.preventDefault(); void save(true); }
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
  }, [save]);

  if (!profile) return <Loading />;
  if (!can("web.edit"))
    return <div className="mx-auto max-w-xl p-8"><Alert tone="amber">คุณไม่มีสิทธิ์แก้หน้าเว็บ (web.edit) กรุณาติดต่อ Admin</Alert></div>;
  if (err) return <div className="mx-auto max-w-xl space-y-3 p-8"><Alert>{err}</Alert><Link to="/app/admin/site-pages" className="text-sm text-navy-700 underline">กลับไปรายการหน้าเว็บ</Link></div>;
  if (!page) return <Loading />;

  const exit = async () => { await save(); navigate("/app/admin/site-pages"); };
  const openPreview = async () => {
    // open the tab first (popup blockers), then point it at the preview once saved
    const w = window.open("about:blank", "_blank");
    await save();
    if (w) w.location.href = `/app/site-preview/${id}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-800">
      <Toolbar page={page} pages={pages} onExit={exit} onSave={() => void save(true)} onPreview={openPreview} status={status} saveError={saveError} />
      {status === "error" && (
        <div className="flex items-center gap-3 bg-red-50 px-4 py-2 text-sm text-red-700">
          <span className="flex-1">บันทึกไม่สำเร็จ: {saveError}</span>
          <button type="button" className="font-medium underline" onClick={() => void save(true)}>ลองอีกครั้ง</button>
          <button type="button" className="font-medium underline" onClick={() => window.location.reload()}>โหลดหน้าใหม่</button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <PreviewAware><LeftPanel pages={pages} currentId={id} /></PreviewAware>
        <Canvas />
        <PreviewAware><Inspector /></PreviewAware>
      </div>
    </div>
  );
}

function PreviewAware({ children }: { children: React.ReactNode }) {
  const preview = useEditor((s) => s.preview);
  return preview ? null : <>{children}</>;
}

function Toolbar({ page, pages, onExit, onSave, onPreview, status, saveError }: {
  page: SitePage; pages: SitePage[]; onExit: () => void; onSave: () => void; onPreview: () => void; status: string; saveError: string;
}) {
  const navigate = useNavigate();
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const preview = useEditor((s) => s.preview);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const { undo, redo, setDevice, setZoom, setPreview } = useEditor.getState();
  const devices: [Device, string, typeof DesktopIcon][] = [["desktop", "Desktop", DesktopIcon], ["tablet", "Tablet", TabletIcon], ["mobile", "มือถือ", MobileIcon]];
  const zi = ZOOMS.indexOf(zoom);
  const statusText = { saved: "บันทึกร่างแล้ว", dirty: "มีการแก้ไข…", saving: "กำลังบันทึก…", error: "บันทึกไม่สำเร็จ" }[status] ?? "";

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
      <button type="button" onClick={onExit} title="ออกจาก Editor" className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
        <ChevronLeftIcon className="h-4 w-4" /> ออก
      </button>
      <div className="hidden min-w-0 items-center gap-2 border-l border-slate-200 pl-3 md:flex">
        <span className="text-xs font-semibold text-slate-400">เว็บไซต์</span>
        <select value={page.id} onChange={(e) => navigate(`/app/site-editor/${e.target.value}`)} title="เลือกหน้า" className="max-w-52 truncate rounded-md border-0 py-1 pr-7 pl-2 text-sm font-medium ring-1 ring-slate-200">
          {pages.map((p) => <option key={p.id} value={p.id}>{p.title} (/{p.slug})</option>)}
        </select>
      </div>
      <div className="flex items-center border-l border-slate-200 pl-2">
        <TbBtn label="ย้อนกลับ (Ctrl+Z)" onClick={undo} disabled={!canUndo}><UndoIcon className="h-4 w-4" /></TbBtn>
        <TbBtn label="ทำซ้ำ (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}><RedoIcon className="h-4 w-4" /></TbBtn>
      </div>

      <div className="mx-auto flex items-center gap-2">
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {devices.map(([d, label, Icon]) => (
            <button key={d} type="button" onClick={() => setDevice(d)} title={`${label} (${DEVICE_WIDTH[d]}px)`} className={cx("flex items-center gap-1 rounded-md px-2.5 py-1 text-xs", device === d ? "bg-white font-medium text-navy-900 shadow-sm" : "text-slate-500 hover:text-navy-800")}>
              <Icon className="h-4 w-4" /><span className="hidden lg:inline">{label}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center text-xs text-slate-600">
          <TbBtn label="ซูมออก" onClick={() => setZoom(zi > 0 ? ZOOMS[zi - 1] : zi === -1 ? 75 : ZOOMS[0])}>−</TbBtn>
          <button type="button" onClick={() => setZoom(0)} title="พอดีจอ" className="w-14 rounded px-1 py-1 hover:bg-slate-100">{zoom === 0 ? "พอดีจอ" : `${zoom}%`}</button>
          <TbBtn label="ซูมเข้า" onClick={() => setZoom(zi >= 0 && zi < ZOOMS.length - 1 ? ZOOMS[zi + 1] : zi === -1 ? 100 : ZOOMS[ZOOMS.length - 1])}>+</TbBtn>
        </div>
      </div>

      <span className={cx("hidden text-xs sm:inline", status === "error" ? "text-red-600" : status === "saved" ? "text-emerald-600" : "text-slate-500")} title={saveError || "Auto save ทุกครั้งที่แก้ไข"}>{statusText}</span>
      <button type="button" onClick={() => setPreview(!preview)} className={cx("rounded-lg px-3 py-1.5 text-sm", preview ? "bg-navy-800 text-white" : "text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50")} title="ซ่อนเครื่องมือ ดูหน้าแบบที่ผู้ชมเห็น (Esc เพื่อกลับ)">
        {preview ? "กลับไปแก้ไข" : "ดูแบบผู้ชม"}
      </button>
      <TbBtn label="เปิดตัวอย่างฉบับร่างในแท็บใหม่" onClick={onPreview}><EyeIcon className="h-4 w-4" /></TbBtn>
      <button type="button" onClick={onSave} title="บันทึกร่างและเก็บเป็นเวอร์ชัน (Ctrl+S)" className="rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy-700">บันทึก</button>
    </header>
  );
}

function TbBtn({ children, label, onClick, disabled }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">
      {children}
    </button>
  );
}
