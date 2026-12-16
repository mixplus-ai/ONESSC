// Website builder data model: a page is a tree of nodes stored as JSON (site_pages.draft).
// Every node has a unique id, a type from the block registry, content props, base styles (desktop)
// and per-device overrides. schemaVersion lets later rounds migrate old pages.

export const SCHEMA_VERSION = 1;

export type Device = "desktop" | "tablet" | "mobile";
export const DEVICES: Device[] = ["desktop", "tablet", "mobile"];
/** Canvas width used when previewing each device. */
export const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, tablet: 768, mobile: 375 };
/** A device style applies at and below this width (container width of the page). */
export const DEVICE_MAX: Record<Exclude<Device, "desktop">, number> = { tablet: 1023, mobile: 767 };

export interface Box { t?: number; r?: number; b?: number; l?: number }

export interface Style {
  // size
  width?: string; height?: string; minWidth?: string; minHeight?: string; maxWidth?: string; maxHeight?: string;
  contentWidth?: string; // sections: max width of the content inside a full-width strip
  // layout
  display?: "flex" | "grid" | "block";
  flexDirection?: "row" | "column";
  flexWrap?: "wrap" | "nowrap";
  justifyContent?: "flex-start" | "center" | "flex-end" | "space-between" | "space-around";
  alignItems?: "stretch" | "flex-start" | "center" | "flex-end";
  alignSelf?: "auto" | "stretch" | "flex-start" | "center" | "flex-end";
  gap?: number;
  gridColumns?: number;
  flex?: "none" | "1";
  padding?: Box; margin?: Box;
  order?: number; // position among siblings on this device
  overflow?: "visible" | "hidden" | "auto";
  // position
  position?: "static" | "relative" | "absolute" | "fixed" | "sticky";
  top?: string; right?: string; bottom?: string; left?: string;
  zIndex?: number;
  // design
  background?: string; backgroundImage?: string; overlay?: number; overlayColor?: string;
  gradient?: { type: "linear" | "radial"; angle: number; from: string; to: string };
  bgSize?: "cover" | "contain" | "auto"; bgPosition?: string; bgRepeat?: boolean;
  color?: string;
  fontFamily?: string;
  fontSize?: number; fontWeight?: number; lineHeight?: number; letterSpacing?: number; wordSpacing?: number;
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline" | "line-through";
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  textShadow?: "none" | "sm" | "md" | "lg";
  textAlign?: "left" | "center" | "right" | "justify";
  radius?: number; radiusCorners?: Box; // t = top-left, r = top-right, b = bottom-right, l = bottom-left
  borderWidth?: number; borderColor?: string; borderStyle?: "solid" | "dashed" | "dotted";
  shadow?: "none" | "sm" | "md" | "lg";
  opacity?: number;
  blur?: number; backdropBlur?: number;
  rotate?: number; scale?: number; translateX?: number; translateY?: number;
  objectFit?: "cover" | "contain";
  hide?: boolean;
}

export type NodeType = "page" | "section" | "box" | "text" | "image" | "button" | "slider" | "seo";

export type AnimType = "fade-in" | "slide-up" | "slide-down" | "slide-left" | "slide-right" | "zoom-in" | "zoom-out" | "rotate" | "bounce";
export interface Anim {
  type: AnimType;
  duration: number; // ms
  delay: number; // ms
  easing: "ease" | "ease-in" | "ease-out" | "ease-in-out" | "linear";
  trigger: "view" | "load"; // when it scrolls into view, or as soon as the page opens
  repeat?: boolean; // play again every time it scrolls into view
}

export interface SiteNode {
  id: string;
  type: NodeType;
  name?: string;
  props: Record<string, unknown>;
  styles: Style;
  responsive?: { tablet?: Style; mobile?: Style };
  children?: SiteNode[];
  anim?: Anim;
  locked?: boolean;
  hidden?: boolean;
}

export interface SiteDoc { schemaVersion: number; root: SiteNode }

export const uid = () => "n" + Math.random().toString(36).slice(2, 10);

export const emptyDoc = (): SiteDoc => ({
  schemaVersion: SCHEMA_VERSION,
  root: { id: "root", type: "page", props: {}, styles: {}, children: [] },
});

/** Accepts whatever is stored (or {}) and returns a usable doc. */
export function normalizeDoc(v: unknown): SiteDoc {
  const d = v as Partial<SiteDoc> | null;
  if (!d || typeof d !== "object" || !d.root || d.root.type !== "page") return emptyDoc();
  return { schemaVersion: d.schemaVersion ?? SCHEMA_VERSION, root: d.root };
}

export const isContainer = (n: SiteNode) => n.type === "page" || n.type === "section" || n.type === "box";

// ---------------------------------------------------------------------------- tree helpers (immutable)
export function findNode(root: SiteNode, id: string): SiteNode | null {
  if (root.id === id) return root;
  for (const c of root.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

export function findParent(root: SiteNode, id: string): SiteNode | null {
  for (const c of root.children ?? []) {
    if (c.id === id) return root;
    const f = findParent(c, id);
    if (f) return f;
  }
  return null;
}

/** ids from the root down to the node (inclusive). */
export function pathTo(root: SiteNode, id: string): string[] {
  if (root.id === id) return [root.id];
  for (const c of root.children ?? []) {
    const p = pathTo(c, id);
    if (p.length) return [root.id, ...p];
  }
  return [];
}

export function mapNode(root: SiteNode, id: string, fn: (n: SiteNode) => SiteNode): SiteNode {
  if (root.id === id) return fn(root);
  if (!root.children) return root;
  let changed = false;
  const children = root.children.map((c) => {
    const m = mapNode(c, id, fn);
    if (m !== c) changed = true;
    return m;
  });
  return changed ? { ...root, children } : root;
}

export function removeNode(root: SiteNode, id: string): SiteNode {
  if (!root.children) return root;
  const idx = root.children.findIndex((c) => c.id === id);
  if (idx >= 0) return { ...root, children: root.children.filter((c) => c.id !== id) };
  let changed = false;
  const children = root.children.map((c) => {
    const m = removeNode(c, id);
    if (m !== c) changed = true;
    return m;
  });
  return changed ? { ...root, children } : root;
}

export function insertNode(root: SiteNode, parentId: string, index: number, node: SiteNode): SiteNode {
  return mapNode(root, parentId, (p) => {
    const ch = [...(p.children ?? [])];
    ch.splice(Math.max(0, Math.min(index, ch.length)), 0, node);
    return { ...p, children: ch };
  });
}

/** True if `id` is `ancestorId` or sits somewhere inside it. */
export function isInside(root: SiteNode, ancestorId: string, id: string): boolean {
  const a = findNode(root, ancestorId);
  return !!a && !!findNode(a, id);
}

export type DropPos = "before" | "after" | "inside";

/** Where a dropped node lands: parent id + index. Returns null when the drop is not allowed. */
export function resolveDrop(root: SiteNode, targetId: string, pos: DropPos, dragged: SiteNode | null, draggedId?: string): { parentId: string; index: number } | null {
  const target = findNode(root, targetId);
  if (!target) return null;
  let parentId: string, index: number;
  if (pos === "inside") {
    if (!isContainer(target)) return null;
    parentId = target.id;
    index = target.children?.length ?? 0;
  } else {
    const parent = findParent(root, targetId);
    if (!parent) return null;
    parentId = parent.id;
    const i = parent.children!.findIndex((c) => c.id === targetId);
    index = pos === "before" ? i : i + 1;
  }
  // a node can't go inside itself (no circular reference)
  if (draggedId && isInside(root, draggedId, parentId)) return null;
  // sections only at page level
  const type = dragged?.type ?? (draggedId ? findNode(root, draggedId)?.type : undefined);
  if (type === "section" && parentId !== root.id) return null;
  return { parentId, index };
}

/** Moves an existing node; index is counted before the node is taken out. */
export function moveNode(root: SiteNode, id: string, parentId: string, index: number): SiteNode {
  const node = findNode(root, id);
  const oldParent = findParent(root, id);
  if (!node || !oldParent || isInside(root, id, parentId)) return root;
  let idx = index;
  if (oldParent.id === parentId) {
    const cur = oldParent.children!.findIndex((c) => c.id === id);
    if (cur < idx) idx -= 1;
  }
  return insertNode(removeNode(root, id), parentId, idx, node);
}

/** Deep copy with fresh ids. */
export function cloneWithNewIds(n: SiteNode): SiteNode {
  return { ...structuredClone(n), id: uid(), children: n.children?.map(cloneWithNewIds) };
}

export function countNodes(n: SiteNode): number {
  return 1 + (n.children ?? []).reduce((s, c) => s + countNodes(c), 0);
}

/** Style that applies on a device: desktop base, then tablet, then mobile overrides. */
export function effectiveStyle(n: SiteNode, device: Device): Style {
  if (device === "desktop") return n.styles;
  if (device === "tablet") return { ...n.styles, ...n.responsive?.tablet };
  return { ...n.styles, ...n.responsive?.tablet, ...n.responsive?.mobile };
}
