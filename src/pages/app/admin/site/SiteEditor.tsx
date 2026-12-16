// Full-screen website editor: top toolbar, left (add / layers / pages), canvas, right inspector.
// Drafts auto-save a few seconds after each change; nothing here touches the live website.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Alert, Loading } from "../../../../components/ui";
import { ChevronLeftIcon, EyeIcon } from "../../../../components/icons";
import { useAuth } from "../../../../lib/auth";
import { errorMessage } from "../../../../lib/supabase";
import { ConflictError, listPages, loadPage, publishPage, saveDraft, saveVersion, type SitePage } from "../../../../lib/site/api";
import { useEditor } from "../../../../lib/site/store";
import { Canvas } from "./editor/Canvas";
import { DeviceZoom, PreviewToggle, TbBtn, UndoRedo, useEditorShortcuts } from "./editor/Controls";
import { Inspector } from "./editor/Inspector";
import { LeftPanel } from "./editor/LeftPanel";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const AUTOSAVE_MS = 2500;

export default function SiteEditor() {
  const { id = "" } = useParams();
  const { profile, can } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState<SitePage | null>(null);
  const [pages, setPages] = useState<SitePage[]>([]);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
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

  useEditorShortcuts(useCallback(() => void save(true), [save]));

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

  const publish = can("web.publish")
    ? async () => {
        if (!confirm(`เผยแพร่หน้า "${page.title}" ขึ้นเว็บจริงที่ /${page.slug} ?`)) return;
        await save(true);
        if (useEditor.getState().status === "error") return;
        try { await publishPage(id); setNotice(`เผยแพร่แล้ว ดูได้ที่ /${page.slug}`); }
        catch (e) { setNotice(`เผยแพร่ไม่สำเร็จ: ${errorMessage(e)}`); }
      }
    : undefined;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-800">
      <Toolbar page={page} pages={pages} onExit={exit} onSave={() => void save(true)} onPreview={openPreview} onPublish={publish} status={status} saveError={saveError} />
      {notice && (
        <div className="flex items-center gap-3 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          <span className="flex-1">{notice}</span>
          {notice.startsWith("เผยแพร่แล้ว") && <a href={`/${page.slug}`} target="_blank" rel="noreferrer" className="font-medium underline">เปิดหน้าเว็บจริง</a>}
          <button type="button" className="font-medium underline" onClick={() => setNotice("")}>ปิด</button>
        </div>
      )}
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

export function PreviewAware({ children }: { children: React.ReactNode }) {
  const preview = useEditor((s) => s.preview);
  return preview ? null : <>{children}</>;
}

function Toolbar({ page, pages, onExit, onSave, onPreview, onPublish, status, saveError }: {
  page: SitePage; pages: SitePage[]; onExit: () => void; onSave: () => void; onPreview: () => void; onPublish?: () => void; status: string; saveError: string;
}) {
  const navigate = useNavigate();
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
      <UndoRedo />
      <DeviceZoom />
      <span className={cx("hidden text-xs sm:inline", status === "error" ? "text-red-600" : status === "saved" ? "text-emerald-600" : "text-slate-500")} title={saveError || "Auto save ทุกครั้งที่แก้ไข"}>{statusText}</span>
      <PreviewToggle />
      <TbBtn label="เปิดตัวอย่างฉบับร่างในแท็บใหม่" onClick={onPreview}><EyeIcon className="h-4 w-4" /></TbBtn>
      <button type="button" onClick={onSave} title="บันทึกร่างและเก็บเป็นเวอร์ชัน (Ctrl+S)" className="rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy-700">บันทึก</button>
      {onPublish && <button type="button" onClick={onPublish} title="บันทึกแล้วเผยแพร่ขึ้นเว็บจริง" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">เผยแพร่</button>}
    </header>
  );
}
