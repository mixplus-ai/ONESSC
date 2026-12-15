// Editor state (one page at a time) with undo/redo history.
import { create } from "zustand";
import { wrapInSection } from "./blocks";
import {
  DEVICE_MAX, cloneWithNewIds, findNode, findParent, insertNode, mapNode, moveNode, removeNode, resolveDrop,
  type Device, type DropPos, type SiteDoc, type SiteNode, type Style,
} from "./model";

export type SaveStatus = "saved" | "dirty" | "saving" | "error";
export type Drag = { kind: "new"; make: () => SiteNode; sample: SiteNode } | { kind: "move"; id: string } | null;

const HISTORY = 100;
const COALESCE_MS = 900;
const CLIP_KEY = "siteEditorClipboard";

interface EditorState {
  doc: SiteDoc;
  selected: string | null;
  device: Device;
  zoom: number; // 0 = fit to screen, else percent
  customWidth: number | null; // canvas width typed by the user (device follows the width)
  preview: boolean;
  past: SiteDoc[];
  future: SiteDoc[];
  lastKey: string | null;
  lastAt: number;
  drag: Drag;
  editingText: string | null;
  status: SaveStatus;
  saveError: string;

  reset: (doc: SiteDoc) => void;
  commit: (root: SiteNode, key?: string) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  setDevice: (d: Device) => void;
  setZoom: (z: number) => void;
  setCustomWidth: (w: number | null) => void;
  setPreview: (p: boolean) => void;
  setDrag: (d: Drag) => void;
  setEditingText: (id: string | null) => void;
  setStatus: (s: SaveStatus, err?: string) => void;

  updateProps: (id: string, patch: Record<string, unknown>, key?: string) => void;
  updateStyle: (id: string, patch: Partial<Style>, key?: string, device?: Device) => void;
  resetDevice: (id: string, device?: Device) => void;
  patchNode: (id: string, patch: Partial<SiteNode>) => void;
  add: (node: SiteNode, parentId?: string, index?: number) => void;
  drop: (targetId: string, pos: DropPos) => void;
  remove: (id: string) => void;
  duplicate: (id: string) => void;
  moveBy: (id: string, dir: -1 | 1) => void;
  copy: (id: string) => void;
  paste: () => void;
}

const clean = (o: Record<string, unknown>) => {
  for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === "") delete o[k];
  return o;
};

export const useEditor = create<EditorState>((set, get) => ({
  doc: { schemaVersion: 1, root: { id: "root", type: "page", props: {}, styles: {}, children: [] } },
  selected: null,
  device: "desktop",
  zoom: 0,
  customWidth: null,
  preview: false,
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  drag: null,
  editingText: null,
  status: "saved",
  saveError: "",

  reset: (doc) => set({ doc, past: [], future: [], selected: null, lastKey: null, status: "saved", saveError: "", editingText: null }),

  commit: (root, key) => {
    const s = get();
    if (root === s.doc.root) return;
    const now = Date.now();
    const merge = key && key === s.lastKey && now - s.lastAt < COALESCE_MS;
    set({
      doc: { ...s.doc, root },
      past: merge ? s.past : [...s.past.slice(-(HISTORY - 1)), s.doc],
      future: [],
      lastKey: key ?? null,
      lastAt: now,
      status: "dirty",
    });
  },
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({ doc: prev, past: s.past.slice(0, -1), future: [s.doc, ...s.future], lastKey: null, status: "dirty", selected: s.selected && findNode(prev.root, s.selected) ? s.selected : null });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({ doc: next, past: [...s.past, s.doc], future: s.future.slice(1), lastKey: null, status: "dirty", selected: s.selected && findNode(next.root, s.selected) ? s.selected : null });
  },
  select: (id) => set({ selected: id === "root" ? null : id, editingText: get().editingText === id ? id : null }),
  setDevice: (device) => set({ device, customWidth: null }),
  setZoom: (zoom) => set({ zoom }),
  setCustomWidth: (w) => {
    if (!w) return set({ customWidth: null });
    const width = Math.max(320, Math.min(2560, Math.round(w)));
    set({ customWidth: width, device: width <= DEVICE_MAX.mobile ? "mobile" : width <= DEVICE_MAX.tablet ? "tablet" : "desktop" });
  },
  setPreview: (preview) => set({ preview, selected: preview ? null : get().selected, editingText: null }),
  setDrag: (drag) => set({ drag }),
  setEditingText: (editingText) => set({ editingText }),
  setStatus: (status, saveError = "") => set({ status, saveError }),

  updateProps: (id, patch, key) => {
    const root = mapNode(get().doc.root, id, (n) => ({ ...n, props: clean({ ...n.props, ...patch }) }));
    get().commit(root, key ?? `p:${id}:${Object.keys(patch).join()}`);
  },
  updateStyle: (id, patch, key, dev) => {
    const device = dev ?? get().device;
    const root = mapNode(get().doc.root, id, (n) => {
      if (device === "desktop") return { ...n, styles: clean({ ...n.styles, ...patch }) as Style };
      const cur = n.responsive?.[device] ?? {};
      return { ...n, responsive: { ...n.responsive, [device]: clean({ ...cur, ...patch }) as Style } };
    });
    get().commit(root, key ?? `s:${id}:${device}:${Object.keys(patch).join()}`);
  },
  resetDevice: (id, dev) => {
    const device = dev ?? get().device;
    if (device === "desktop") return;
    get().commit(mapNode(get().doc.root, id, (n) => {
      const r = { ...n.responsive };
      delete r[device];
      return { ...n, responsive: r };
    }));
  },
  patchNode: (id, patch) => get().commit(mapNode(get().doc.root, id, (n) => ({ ...n, ...patch }))),

  add: (node, parentId, index) => {
    const { doc, selected } = get();
    let pid = parentId;
    let idx = index;
    if (!pid) {
      // no target: after the selected block (or inside it when it's an empty container), else end of page
      const sel = selected ? findNode(doc.root, selected) : null;
      if (sel && node.type !== "section" && (sel.type === "box" || sel.type === "section")) { pid = sel.id; idx = sel.children?.length ?? 0; }
      else if (sel) {
        const r = resolveDrop(doc.root, sel.id, "after", node);
        if (r) { pid = r.parentId; idx = r.index; }
      }
      if (!pid && node.type === "section" && sel) {
        // put a new section after the section that holds the selection
        let top = sel;
        let p = findParent(doc.root, top.id);
        while (p && p.id !== "root") { top = p; p = findParent(doc.root, top.id); }
        pid = "root"; idx = (doc.root.children ?? []).findIndex((c) => c.id === top.id) + 1;
      }
    }
    pid ??= "root";
    idx ??= findNode(doc.root, pid)?.children?.length ?? 0;
    const toInsert = pid === "root" && node.type !== "section" ? wrapInSection(node) : node;
    get().commit(insertNode(doc.root, pid, idx, toInsert));
    set({ selected: node.id });
  },
  drop: (targetId, pos) => {
    const { doc, drag } = get();
    if (!drag) return;
    if (drag.kind === "new") {
      const r = resolveDrop(doc.root, targetId, pos, drag.sample);
      if (!r) return;
      get().add(drag.make(), r.parentId, r.index);
    } else {
      const r = resolveDrop(doc.root, targetId, pos, null, drag.id);
      if (!r || targetId === drag.id) return;
      const moving = findNode(doc.root, drag.id);
      if (!moving) return;
      if (r.parentId === "root" && moving.type !== "section") {
        // moving a block onto the page itself: give it its own section
        const without = removeNode(doc.root, drag.id);
        const target = r.index > (doc.root.children ?? []).length ? (without.children ?? []).length : r.index;
        get().commit(insertNode(without, "root", target, wrapInSection(moving)));
      } else get().commit(moveNode(doc.root, drag.id, r.parentId, r.index));
      set({ selected: drag.id });
    }
  },
  remove: (id) => {
    const { doc } = get();
    const n = findNode(doc.root, id);
    if (!n || n.locked || id === "root") return;
    const parent = findParent(doc.root, id);
    get().commit(removeNode(doc.root, id));
    set({ selected: parent && parent.id !== "root" ? parent.id : null });
  },
  duplicate: (id) => {
    const { doc } = get();
    const n = findNode(doc.root, id);
    const parent = findParent(doc.root, id);
    if (!n || !parent) return;
    const copy = cloneWithNewIds(n);
    const i = parent.children!.findIndex((c) => c.id === id);
    get().commit(insertNode(doc.root, parent.id, i + 1, copy));
    set({ selected: copy.id });
  },
  moveBy: (id, dir) => {
    const { doc } = get();
    const parent = findParent(doc.root, id);
    if (!parent) return;
    const i = parent.children!.findIndex((c) => c.id === id);
    const j = i + dir;
    if (j < 0 || j >= parent.children!.length) return;
    get().commit(moveNode(doc.root, id, parent.id, dir > 0 ? j + 1 : j));
  },
  copy: (id) => {
    const n = findNode(get().doc.root, id);
    if (!n || id === "root") return;
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(n)); } catch { /* storage off: nothing to copy to */ }
  },
  paste: () => {
    let n: SiteNode | null = null;
    try { n = JSON.parse(localStorage.getItem(CLIP_KEY) ?? "null"); } catch { n = null; }
    if (!n || typeof n !== "object" || !n.type) return;
    get().add(cloneWithNewIds(n));
  },
}));
