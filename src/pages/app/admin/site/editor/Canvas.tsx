// Center canvas: renders the page at the chosen device width, handles selection, inline text
// editing and drag & drop (native HTML5 drag events, works for nested containers).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type HTMLAttributes } from "react";
import { SiteRenderer } from "../../../../../components/site/SiteRenderer";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, ParentIcon, TrashIcon } from "../../../../../components/icons";
import { nodeLabel } from "../../../../../lib/site/blocks";
import { DEVICE_WIDTH, effectiveStyle, findNode, findParent, isContainer, resolveDrop, type DropPos, type SiteNode } from "../../../../../lib/site/model";
import { useEditor } from "../../../../../lib/site/store";

type Rect = { x: number; y: number; w: number; h: number };
type DropHint = { id: string; pos: DropPos } | null;

const EDITOR_CSS = `
.sn-editing [data-sn]{cursor:default}
.sn-editing .sn-section:empty,.sn-editing .sn-box:empty{min-height:96px;outline:1px dashed #94a3b8;outline-offset:-4px}
.sn-editing .sn-section:empty::after,.sn-editing .sn-box:empty::after{content:"ลากบล็อกมาวางที่นี่";margin:auto;color:#94a3b8;font-size:13px}
.sn-editing [data-sn-hidden]{opacity:.35}
.sn-editing [contenteditable=true]{outline:2px solid #f5a524 !important;outline-offset:2px;cursor:text}
.sn-editing a{pointer-events:auto}
`;

export function Canvas() {
  const doc = useEditor((s) => s.doc);
  const selected = useEditor((s) => s.selected);
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const preview = useEditor((s) => s.preview);
  const drag = useEditor((s) => s.drag);
  const editingText = useEditor((s) => s.editingText);
  const { select, setDrag, drop, setEditingText, updateProps, remove, duplicate, moveBy } = useEditor.getState();

  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(1200);
  const [hover, setHover] = useState<string | null>(null);
  const [hint, setHint] = useState<DropHint>(null);
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);

  const customWidth = useEditor((s) => s.customWidth);
  const width = customWidth ?? DEVICE_WIDTH[device];
  const scale = zoom === 0 ? Math.min(1, (avail - 48) / width) : zoom / 100;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { setAvail(el.clientWidth); bump(); });
    ro.observe(el);
    const fr = frameRef.current;
    const ro2 = new ResizeObserver(bump);
    if (fr) ro2.observe(fr);
    el.addEventListener("scroll", bump, { passive: true });
    return () => { ro.disconnect(); ro2.disconnect(); el.removeEventListener("scroll", bump); };
  }, [bump]);

  // focus a text when inline editing starts, caret at the end
  useEffect(() => {
    if (!editingText) return;
    const el = frameRef.current?.querySelector<HTMLElement>(`[data-sn="${editingText}"]`);
    if (!el) return;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  }, [editingText]);

  const rectOf = useCallback((id: string): Rect | null => {
    const sc = scrollRef.current;
    const el = frameRef.current?.querySelector<HTMLElement>(`[data-sn="${id}"]`);
    if (!sc || !el) return null;
    const a = el.getBoundingClientRect();
    const b = sc.getBoundingClientRect();
    return { x: a.left - b.left + sc.scrollLeft, y: a.top - b.top + sc.scrollTop, w: a.width, h: a.height };
  }, []);

  /** Which side of the target the pointer is on, along the parent's layout direction. */
  const computeHint = (n: SiteNode, e: DragEvent): DropHint => {
    const root = useEditor.getState().doc.root;
    const d = useEditor.getState().drag;
    if (!d) return null;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const parent = findParent(root, n.id);
    const horizontal = !!parent && parent.type !== "page" && effectiveStyle(parent, device).flexDirection === "row";
    const t = horizontal ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    let pos: DropPos = t < 0.5 ? "before" : "after";
    if (isContainer(n)) {
      if (!n.children?.length) pos = "inside";
      else if (t > 0.25 && t < 0.75) pos = "inside";
      else pos = t <= 0.25 ? "before" : "after";
    }
    const sample = d.kind === "new" ? d.sample : null;
    const dragId = d.kind === "move" ? d.id : undefined;
    if (resolveDrop(root, n.id, pos, sample, dragId)) return { id: n.id, pos };
    // sections can only sit on the page: snap to the top-level section around the pointer
    const type = sample?.type ?? (dragId ? findNode(root, dragId)?.type : undefined);
    if (type === "section") {
      let top: SiteNode = n;
      let p = findParent(root, top.id);
      while (p && p.type !== "page") { top = p; p = findParent(root, top.id); }
      const tr = frameRef.current?.querySelector<HTMLElement>(`[data-sn="${top.id}"]`)?.getBoundingClientRect();
      const tp: DropPos = tr && e.clientY < tr.top + tr.height / 2 ? "before" : "after";
      if (top.id !== dragId && resolveDrop(root, top.id, tp, sample, dragId)) return { id: top.id, pos: tp };
    }
    // the dragged block's own children etc.: try the parent instead
    if (parent && parent.type !== "page" && pos === "inside") return null;
    return null;
  };

  const attrsFor = (n: SiteNode): HTMLAttributes<HTMLElement> & Record<string, unknown> => {
    if (n.type === "page") return {};
    const editingThis = editingText === n.id;
    const a: HTMLAttributes<HTMLElement> & Record<string, unknown> = {
      "data-sn": n.id,
      ...(n.hidden ? { "data-sn-hidden": "" } : {}),
      onClick: (e) => { e.stopPropagation(); if (!editingThis) e.preventDefault(); if (!editingThis) select(n.id); },
      onMouseOver: (e) => { e.stopPropagation(); setHover(n.id); },
      onDoubleClick: (e) => {
        e.stopPropagation();
        if ((n.type === "text" || n.type === "button") && !n.locked) setEditingText(n.id);
      },
      draggable: !n.locked && !editingThis,
      onDragStart: (e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", n.id);
        setDrag({ kind: "move", id: n.id });
        select(n.id);
      },
      onDragEnd: () => { setDrag(null); setHint(null); },
      onDragOver: (e) => {
        e.stopPropagation();
        const h = computeHint(n, e);
        if (h) { e.preventDefault(); e.dataTransfer.dropEffect = useEditor.getState().drag?.kind === "new" ? "copy" : "move"; }
        setHint((old) => (old?.id === h?.id && old?.pos === h?.pos ? old : h));
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const h = computeHint(n, e);
        if (h) drop(h.id, h.pos);
        setDrag(null);
        setHint(null);
      },
    };
    if (editingThis) {
      a.contentEditable = true;
      a.suppressContentEditableWarning = true;
      a.onBlur = (e) => {
        const text = (e.currentTarget as HTMLElement).innerText.replace(/\n{3,}/g, "\n\n").replace(/\n$/, "");
        updateProps(n.id, n.type === "button" ? { label: text.replace(/\n/g, " ") } : { text }, `edit:${n.id}`);
        setEditingText(null);
      };
      a.onKeyDown = (e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (n.type === "button" || e.metaKey || e.ctrlKey))) { e.preventDefault(); (e.currentTarget as HTMLElement).blur(); }
      };
      a.onPaste = (e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); };
    }
    return a;
  };

  // page-level drop: empty page or below the last section
  const onFrameDragOver = (e: DragEvent) => {
    if (!drag) return;
    e.preventDefault();
    setHint({ id: "root", pos: "inside" });
  };
  const onFrameDrop = (e: DragEvent) => {
    e.preventDefault();
    if (useEditor.getState().drag) drop("root", "inside");
    setDrag(null);
    setHint(null);
  };

  // overlay boxes (recomputed on any change that can move things)
  const [boxes, setBoxes] = useState<{ sel: Rect | null; hov: Rect | null; drop: Rect | null }>({ sel: null, hov: null, drop: null });
  useLayoutEffect(() => {
    setBoxes({
      sel: selected && !preview ? rectOf(selected) : null,
      hov: hover && hover !== selected && !preview && !drag ? rectOf(hover) : null,
      drop: hint && hint.id !== "root" ? rectOf(hint.id) : null,
    });
  }, [selected, hover, hint, doc, device, scale, tick, preview, drag, rectOf, width]);

  const selNode = selected ? findNode(doc.root, selected) : null;
  const empty = !doc.root.children?.length;

  return (
    <div ref={scrollRef} className="relative min-w-0 flex-1 overflow-auto bg-slate-200/70" onMouseLeave={() => setHover(null)} onClick={() => !preview && select(null)}>
      <div className="flex min-h-full justify-center px-6 py-6">
        <div
          ref={frameRef}
          className="relative bg-white shadow-xl ring-1 ring-slate-300 transition-[width]"
          style={{ width, zoom: scale, minHeight: 600 / scale }}
          onDragOver={onFrameDragOver}
          onDrop={onFrameDrop}
        >
          {preview ? (
            <SiteRenderer doc={doc} />
          ) : (
            <SiteRenderer doc={doc} editing editingId={editingText} attrsFor={attrsFor} extraCss={EDITOR_CSS} />
          )}
          {empty && !preview && (
            <div className={`m-6 grid min-h-[420px] place-items-center rounded-2xl border-2 border-dashed text-center ${hint?.id === "root" ? "border-sky-500 bg-sky-50" : "border-slate-300"}`}>
              <div>
                <p className="text-lg font-semibold text-slate-700">หน้านี้ยังว่างอยู่</p>
                <p className="mt-1 text-sm text-slate-500">ลากบล็อกจากแถบด้านซ้ายมาวางตรงนี้ หรือคลิกบล็อกเพื่อเพิ่มต่อท้าย</p>
              </div>
            </div>
          )}
          {!empty && hint?.id === "root" && <div className="pointer-events-none mx-4 my-2 h-1 rounded bg-sky-500" />}
        </div>
      </div>

      {/* overlays */}
      {boxes.hov && <div className="pointer-events-none absolute z-10 ring-1 ring-sky-400" style={{ left: boxes.hov.x, top: boxes.hov.y, width: boxes.hov.w, height: boxes.hov.h }} />}
      {boxes.sel && selNode && (
        <>
          <div className="pointer-events-none absolute z-20 ring-2 ring-sky-600" style={{ left: boxes.sel.x, top: boxes.sel.y, width: boxes.sel.w, height: boxes.sel.h }}>
            {(["nw", "ne", "sw", "se"] as const).map((c) => (
              <span key={c} className="absolute h-2 w-2 rounded-sm border border-sky-600 bg-white" style={{ [c.includes("n") ? "top" : "bottom"]: -4, [c.includes("w") ? "left" : "right"]: -4 }} />
            ))}
          </div>
          {!editingText && (
            <div
              className="absolute z-30 flex items-center gap-0.5 rounded-lg bg-sky-600 px-1 py-0.5 text-xs text-white shadow"
              style={{ left: boxes.sel.x, top: Math.max(0, boxes.sel.y - 30) }}
              onClick={(e) => e.stopPropagation()}
            >
              <span className="max-w-40 truncate px-1.5 font-medium">{nodeLabel(selNode)}</span>
              <FloatBtn label="เลือกกล่องแม่" onClick={() => { const p = findParent(doc.root, selNode.id); if (p) select(p.id); }}><ParentIcon className="h-3.5 w-3.5" /></FloatBtn>
              <FloatBtn label="เลื่อนขึ้น" onClick={() => moveBy(selNode.id, -1)}><ArrowUpIcon className="h-3.5 w-3.5" /></FloatBtn>
              <FloatBtn label="เลื่อนลง" onClick={() => moveBy(selNode.id, 1)}><ArrowDownIcon className="h-3.5 w-3.5" /></FloatBtn>
              <FloatBtn label="ทำซ้ำ (Ctrl+D)" onClick={() => duplicate(selNode.id)}><CopyIcon className="h-3.5 w-3.5" /></FloatBtn>
              <FloatBtn label="ลบ (Delete)" onClick={() => remove(selNode.id)} disabled={selNode.locked}><TrashIcon className="h-3.5 w-3.5" /></FloatBtn>
            </div>
          )}
        </>
      )}
      {boxes.drop && hint && (
        hint.pos === "inside" ? (
          <div className="pointer-events-none absolute z-30 bg-sky-500/10 ring-2 ring-sky-500 ring-offset-0" style={{ left: boxes.drop.x, top: boxes.drop.y, width: boxes.drop.w, height: boxes.drop.h }} />
        ) : (
          <DropLine r={boxes.drop} pos={hint.pos} horizontal={(() => { const p = findParent(doc.root, hint.id); return !!p && p.type !== "page" && effectiveStyle(p, device).flexDirection === "row"; })()} />
        )
      )}
    </div>
  );
}

function DropLine({ r, pos, horizontal }: { r: Rect; pos: DropPos; horizontal: boolean }) {
  const style = horizontal
    ? { left: (pos === "before" ? r.x : r.x + r.w) - 2, top: r.y, width: 4, height: r.h }
    : { left: r.x, top: (pos === "before" ? r.y : r.y + r.h) - 2, width: r.w, height: 4 };
  return <div className="pointer-events-none absolute z-30 rounded bg-sky-500 shadow" style={style} />;
}

function FloatBtn({ children, label, onClick, disabled }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="grid h-6 w-6 place-items-center rounded hover:bg-white/20 disabled:opacity-40">
      {children}
    </button>
  );
}
