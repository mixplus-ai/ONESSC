/**
 * TOR documents the customer downloads (owner, 24 Dec): every page gets the project name written across the
 * middle at 45°, 10% opacity, plus the small "จำหน่ายโดย บริษัท สยาม โซล่าร์ เซลล์ จำกัด" line in the bottom-left
 * corner (no centre logo — owner, 24 Dec), so the file can't be reused for another project. MAF / warranty letters (หนังสือ
 * แต่งตั้งและรับรอง) are left alone — the caller only uses this for the other documents.
 * PDFs are stamped page by page; JPG/PNG come back as a one-page PDF; other file types download unchanged.
 * Thai text is drawn by the browser on a canvas (pdf-lib can't shape Thai) and placed on the page as an image.
 */
import { PDFDocument, degrees, rgb, type PDFImage, type PDFPage } from "pdf-lib";
import { supabase } from "./supabase";

const FONT = "'IBM Plex Sans Thai', 'Noto Sans Thai', sans-serif";

/** "ใช้สำหรับโครงการ" + the project name (up to 2 lines), as a transparent PNG. */
async function stampPng(project: string): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  await document.fonts?.load(`700 40px ${FONT}`).catch(() => undefined);
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const big = 120, small = 72, maxW = 2600;
  g.font = `700 ${big}px ${FONT}`;
  // wrap the name into at most 2 lines at spaces (Thai names often have none: then it stays one line and shrinks)
  const words = project.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && g.measureText(next).width > maxW && lines.length < 1) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  const head = "ใช้สำหรับโครงการ";
  g.font = `700 ${small}px ${FONT}`;
  const headW = g.measureText(head).width;
  g.font = `700 ${big}px ${FONT}`;
  const W = Math.ceil(Math.max(headW, ...lines.map((l) => g.measureText(l).width)) + 40);
  const H = Math.ceil(small * 1.5 + lines.length * big * 1.45 + 20);
  c.width = W; c.height = H;
  g.fillStyle = "#0f2a4a";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${small}px ${FONT}`;
  g.fillText(head, W / 2, small * 0.8 + 10);
  g.font = `700 ${big}px ${FONT}`;
  lines.forEach((l, i) => g.fillText(l, W / 2, small * 1.5 + 10 + big * 1.45 * (i + 0.5)));
  const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("canvas"))), "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: H };
}

function stampPage(page: PDFPage, img: PDFImage, soldBy: PDFImage | null) {
  const box = page.getCropBox();
  const rot = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const side = rot === 90 || rot === 270;
  // layout on the page as shown (W × H), then mapped back for pages saved with /Rotate
  const W = side ? box.height : box.width, H = side ? box.width : box.height;
  const map = (u: number, v: number) =>
    rot === 90 ? [box.width - v, u] : rot === 180 ? [box.width - u, box.height - v] : rot === 270 ? [v, box.height - u] : [u, v];
  // the longest 45° line through the middle of the page is √2 × the short side
  const len = Math.min(W, H) * Math.SQRT2 * 0.82;
  // as wide as that line, but not taller than 35% of the short side (short names would grow huge)
  const scale = Math.min(len / img.width, (Math.min(W, H) * 0.35) / img.height);
  const iw = img.width * scale, ih = img.height * scale;
  // anchor = bottom-left of the image; rotate 45° about it so the image centre lands on the page centre
  const a = Math.PI / 4;
  const cx = iw / 2, cy = ih / 2;
  const u = W / 2 - (cx * Math.cos(a) - cy * Math.sin(a));
  const v = H / 2 - (cx * Math.sin(a) + cy * Math.cos(a));
  const [x, y] = map(u, v);
  page.drawImage(img, { x: box.x + x, y: box.y + y, width: iw, height: ih, rotate: degrees(45 + rot), opacity: 0.1 });

  // small "สินค้านี้จำหน่ายโดย บริษัท สยาม โซล่าร์ เซลล์ จำกัด" in the bottom-left corner, same as product downloads
  if (soldBy) {
    const sw = Math.min(W, H) * 0.34;
    const sh = sw * (soldBy.height / soldBy.width);
    const pad = sh * 0.15;
    const su = Math.max(8, W * 0.02), sv = Math.max(4, H * 0.006);
    const at = (uu: number, vv: number) => { const [px, py] = map(uu, vv); return { x: box.x + px, y: box.y + py, rotate: degrees(rot) }; };
    page.drawRectangle({ ...at(su - pad, sv - pad * 0.5), width: sw + pad * 2, height: sh + pad, color: rgb(1, 1, 1), opacity: 0.85 });
    page.drawImage(soldBy, { ...at(su, sv), width: sw, height: sh });
  }
}

async function stampBytes(src: Uint8Array, kind: "pdf" | "png" | "jpg", project: string): Promise<Uint8Array> {
  const mark = await stampPng(project);
  let doc: PDFDocument;
  if (kind === "pdf") {
    doc = await PDFDocument.load(src, { updateMetadata: false });
  } else {
    doc = await PDFDocument.create();
    const pic = kind === "png" ? await doc.embedPng(src) : await doc.embedJpg(src);
    const land = pic.width > pic.height;
    const [pw, ph] = land ? [841.89, 595.28] : [595.28, 841.89];
    const page = doc.addPage([pw, ph]);
    const s = Math.min((pw - 48) / pic.width, (ph - 48) / pic.height);
    page.drawImage(pic, { x: (pw - pic.width * s) / 2, y: (ph - pic.height * s) / 2, width: pic.width * s, height: pic.height * s });
  }
  const img = await doc.embedPng(mark.bytes);
  const sold = await fetch("/brand/doc-issued-by.png").then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  const soldBy = sold ? await doc.embedPng(sold) : null;
  for (const p of doc.getPages()) stampPage(p, img, soldBy);
  return doc.save();
}

function kindOf(bytes: Uint8Array, name: string): "pdf" | "png" | "jpg" | null {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf";
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpg";
  return /\.pdf$/i.test(name) ? "pdf" : null;
}

function show(w: Window, bytes: Uint8Array | Blob, type: string) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type });
  w.location.href = URL.createObjectURL(blob);
}

function saveFile(bytes: Uint8Array | Blob, name: string, type = "application/pdf") {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Download a TOR file for the customer with the project name stamped on it.
 *  preview: open it in a new tab instead (staff check what the customer will get). */
export async function downloadTorFileForProject(path: string, project: string, fileName?: string, preview = false) {
  // open the tab before any await, or the popup blocker stops it
  const w = preview ? window.open("", "_blank") : null;
  const save = (bytes: Uint8Array | Blob, name: string, type = "application/pdf") => w ? show(w, bytes, type) : saveFile(bytes, name, type);
  const { data, error } = await supabase.storage.from("tor-files").download(path);
  if (error || !data) { w?.close(); alert("เปิดไฟล์ไม่ได้: " + (error?.message ?? "")); return; }
  const raw = new Uint8Array(await data.arrayBuffer());
  // stored as <uuid>-<name>: show the customer just the name
  fileName = fileName || (path.split("/").pop() ?? "").replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, "") || undefined;
  const base = (fileName || path.split("/").pop() || "document").replace(/\.[a-z0-9]{1,5}$/i, "");
  const kind = kindOf(raw, fileName || path);
  if (!kind || !project.trim()) { save(data, fileName || path.split("/").pop() || "document", data.type); return; }
  try {
    save(await stampBytes(raw, kind, project), `${base}.pdf`);
  } catch (e) {
    console.error("tor stamp failed", e);
    // a PDF we can't open (e.g. password protected): don't hand out an unmarked copy
    w?.close();
    alert("ใส่ชื่อโครงการลงในไฟล์นี้ไม่ได้ (ไฟล์อาจมีรหัสผ่าน) กรุณาติดต่อเจ้าหน้าที่");
  }
}

export const __test = { stampBytes };
