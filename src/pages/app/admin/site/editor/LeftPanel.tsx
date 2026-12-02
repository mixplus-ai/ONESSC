// Left sidebar: add elements (search, categories, recently used), layers tree, pages.
import { useMemo, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, LayersIcon, LockIcon, PlusIcon, FileIcon, UnlockIcon } from "../../../../../components/icons";
import { CATEGORIES, PRESETS, nodeLabel, type Preset } from "../../../../../lib/site/blocks";
import type { SitePage } from "../../../../../lib/site/api";
import { isContainer, pathTo, resolveDrop, type DropPos, type SiteNode } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const RECENT_KEY = "siteEditorRecent";

type Tab = "add" | "layers" | "pages";

export function LeftPanel({ pages, currentId }: { pages?: SitePage[]; currentId?: string }) {
  const [tab, setTab] = useState<Tab>("add");
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className={cx("grid border-b border-slate-200 text-xs font-medium", pages ? "grid-cols-3" : "grid-cols-2")}>
        {([["add", "เพิ่มบล็อก", PlusIcon], ["layers", "Layers", LayersIcon], ["pages", "หน้า", FileIcon]] as const).filter(([k]) => pages || k !== "pages").map(([k, label, Icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cx("flex flex-col items-center gap-0.5 py-2", tab === k ? "border-b-2 border-navy-700 text-navy-800" : "text-slate-500 hover:text-navy-700")}>
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "add" && <AddPanel />}
        {tab === "layers" && <LayersPanel />}
        {tab === "pages" && pages && <PagesPanel pages={pages} currentId={currentId ?? ""} />}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------- add elements
function readRecent(): string[] {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; }
}
function pushRecent(key: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...readRecent().filter((k) => k !== key)].slice(0, 6))); } catch { /* storage off */ }
}

function AddPanel() {
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState(readRecent);
  const { add, setDrag } = useEditor.getState();
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? PRESETS.filter((p) => `${p.label} ${p.desc} ${p.category}`.toLowerCase().includes(s)) : PRESETS;
  }, [q]);
  const used = recent.map((k) => PRESETS.find((p) => p.key === k)).filter(Boolean) as Preset[];

  const onUse = (p: Preset) => { pushRecent(p.key); setRecent(readRecent()); };
  const item = (p: Preset) => (
    <button
      key={p.key}
      type="button"
      draggable
      onDragStart={(e: DragEvent) => {
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData("text/plain", p.key);
        setDrag({ kind: "new", make: () => { onUse(p); return p.make(); }, sample: p.make() });
      }}
      onDragEnd={() => setDrag(null)}
      onClick={() => { onUse(p); add(p.make()); }}
      title="ลากไปวางบนหน้า หรือคลิกเพื่อเพิ่มต่อจากบล็อกที่เลือก"
      className="w-full cursor-grab rounded-lg px-3 py-2 text-left ring-1 ring-slate-200 transition hover:bg-navy-50 hover:ring-navy-300 active:cursor-grabbing"
    >
      <span className="block text-sm font-medium text-navy-900">{p.label}</span>
      <span className="block text-xs text-slate-500">{p.desc}</span>
    </button>
  );

  return (
    <div className="space-y-4 p-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาบล็อก…" className="w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-navy-600" />
      {!q && used.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-500">ใช้ล่าสุด</p>
          <div className="space-y-1.5">{used.map(item)}</div>
        </div>
      )}
      {CATEGORIES.map((c) => {
        const items = list.filter((p) => p.category === c);
        if (!items.length) return null;
        return (
          <div key={c}>
            <p className="mb-1.5 text-xs font-semibold text-slate-500">{c}</p>
            <div className="space-y-1.5">{items.map(item)}</div>
          </div>
        );
      })}
      {!list.length && <p className="py-6 text-center text-sm text-slate-500">ไม่พบบล็อกที่ค้นหา</p>}
      <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-500">แกลเลอรี วิดีโอ ฟอร์ม เมนู และบล็อกอื่น ๆ จะเพิ่มในเฟส 2</p>
    </div>
  );
}

// ---------------------------------------------------------------------------- layers
function LayersPanel() {
  const root = useEditor((s) => s.doc.root);
  const selected = useEditor((s) => s.selected);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [hint, setHint] = useState<{ id: string; pos: DropPos } | null>(null);
  const open = useMemo(() => new Set(selected ? pathTo(root, selected) : []), [root, selected]);

  if (!root.children?.length) return <p className="p-4 text-sm text-slate-500">ยังไม่มีบล็อกในหน้านี้</p>;
  const toggle = (id: string) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="py-2 text-sm" onDragLeave={() => setHint(null)}>
      {root.children.map((c) => (
        <LayerRow key={c.id} n={c} depth={0} closed={closed} open={open} toggle={toggle} hint={hint} setHint={setHint} />
      ))}
      <p className="px-3 pt-3 text-xs text-slate-400">ลากแถวเพื่อจัดลำดับหรือย้ายเข้ากล่อง · ดับเบิลคลิกชื่อเพื่อเปลี่ยนชื่อ</p>
    </div>
  );
}

function LayerRow({ n, depth, closed, open, toggle, hint, setHint }: {
  n: SiteNode; depth: number; closed: Set<string>; open: Set<string>; toggle: (id: string) => void;
  hint: { id: string; pos: DropPos } | null; setHint: (h: { id: string; pos: DropPos } | null) => void;
}) {
  const selected = useEditor((s) => s.selected);
  const { select, patchNode, setDrag, drop } = useEditor.getState();
  const [renaming, setRenaming] = useState(false);
  const hasKids = !!n.children?.length;
  const isOpen = hasKids && (!closed.has(n.id) || open.has(n.id));

  const posFor = (e: DragEvent): DropPos | null => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = (e.clientY - r.top) / r.height;
    const pos: DropPos = isContainer(n) ? (t < 0.3 ? "before" : t > 0.7 ? "after" : "inside") : t < 0.5 ? "before" : "after";
    const s = useEditor.getState();
    const d = s.drag;
    if (!d) return null;
    const ok = resolveDrop(s.doc.root, n.id, pos, d.kind === "new" ? d.sample : null, d.kind === "move" ? d.id : undefined);
    return ok && !(d.kind === "move" && d.id === n.id) ? pos : null;
  };
  const h = hint?.id === n.id ? hint.pos : null;

  return (
    <>
      <div
        draggable={!n.locked && !renaming}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.id); setDrag({ kind: "move", id: n.id }); }}
        onDragEnd={() => { setDrag(null); setHint(null); }}
        onDragOver={(e) => { const p = posFor(e); if (p) { e.preventDefault(); setHint({ id: n.id, pos: p }); } }}
        onDrop={(e) => { e.preventDefault(); const p = posFor(e); if (p) drop(n.id, p); setDrag(null); setHint(null); }}
        onClick={() => select(n.id)}
        className={cx(
          "group flex items-center gap-1 py-1 pr-2",
          selected === n.id ? "bg-sky-100 text-sky-900" : "hover:bg-slate-50",
          h === "before" && "shadow-[inset_0_2px_0_#0ea5e9]",
          h === "after" && "shadow-[inset_0_-2px_0_#0ea5e9]",
          h === "inside" && "bg-sky-50 ring-1 ring-sky-400 ring-inset",
          n.hidden && "opacity-50",
        )}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <button type="button" className={cx("grid h-5 w-5 place-items-center text-slate-400", !hasKids && "invisible")} onClick={(e) => { e.stopPropagation(); toggle(n.id); }} aria-label={isOpen ? "ยุบ" : "ขยาย"}>
          {isOpen ? <ChevronDownIcon className="h-3.5 w-3.5" /> : <ChevronRightIcon className="h-3.5 w-3.5" />}
        </button>
        {renaming ? (
          <input
            autoFocus
            defaultValue={n.name ?? ""}
            placeholder={nodeLabel({ ...n, name: undefined })}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => { patchNode(n.id, { name: e.target.value.trim() || undefined }); setRenaming(false); }}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur(); }}
            className="min-w-0 flex-1 rounded border-0 px-1 py-0 text-sm ring-1 ring-sky-400"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate" onDoubleClick={(e) => { e.stopPropagation(); setRenaming(true); }}>{nodeLabel(n)}</span>
        )}
        <button type="button" title={n.locked ? "ปลดล็อก" : "ล็อก (กันลบ/ย้าย)"} onClick={(e) => { e.stopPropagation(); patchNode(n.id, { locked: !n.locked || undefined }); }} className={cx("grid h-5 w-5 place-items-center text-slate-400 hover:text-slate-700", !n.locked && "opacity-0 group-hover:opacity-100")}>
          {n.locked ? <LockIcon className="h-3.5 w-3.5" /> : <UnlockIcon className="h-3.5 w-3.5" />}
        </button>
        <button type="button" title={n.hidden ? "แสดง" : "ซ่อนจากหน้าเว็บ"} onClick={(e) => { e.stopPropagation(); patchNode(n.id, { hidden: !n.hidden || undefined }); }} className={cx("grid h-5 w-5 place-items-center text-slate-400 hover:text-slate-700", !n.hidden && "opacity-0 group-hover:opacity-100")}>
          {n.hidden ? <EyeOffIcon className="h-3.5 w-3.5" /> : <EyeIcon className="h-3.5 w-3.5" />}
        </button>
      </div>
      {isOpen && n.children!.map((c) => <LayerRow key={c.id} n={c} depth={depth + 1} closed={closed} open={open} toggle={toggle} hint={hint} setHint={setHint} />)}
    </>
  );
}

// ---------------------------------------------------------------------------- pages
function PagesPanel({ pages, currentId }: { pages: SitePage[]; currentId: string }) {
  const doc = useEditor((s) => s.doc);
  return (
    <div className="space-y-1 p-3 text-sm">
      {pages.map((p) => (
        <Link key={p.id} to={`/app/site-editor/${p.id}`} className={cx("block rounded-lg px-3 py-2", p.id === currentId ? "bg-navy-50 font-medium text-navy-900" : "hover:bg-slate-50")}>
          <span className="block truncate">{p.title}</span>
          <span className="block truncate text-xs text-slate-500">/{p.slug}</span>
        </Link>
      ))}
      <Link to="/app/admin/site-pages" className="mt-3 block rounded-lg px-3 py-2 text-center text-xs font-medium text-navy-700 ring-1 ring-slate-200 hover:bg-slate-50">จัดการหน้าเว็บ (สร้าง ลบ เปลี่ยนชื่อ)</Link>
      <p className="px-1 pt-2 text-xs text-slate-400">หน้านี้มี {countBlocks(doc.root)} บล็อก</p>
    </div>
  );
}
const countBlocks = (n: SiteNode): number => (n.children ?? []).reduce((s, c) => s + 1 + countBlocks(c), 0);
