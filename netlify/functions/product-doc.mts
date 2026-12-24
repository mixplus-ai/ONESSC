// GET /doc/<product-slug>/datasheet.pdf  ·  /doc/<product-slug>/manual.pdf
// Product documents (Datasheet / คู่มือ) as customers get them from the product page or by scanning the QR on a
// quotation: the stored file is fetched and every page gets
//   - the SSC THAILAND logo as a watermark in the middle of the page (20% opacity), and
//   - a strip at the bottom: "สินค้านี้จำหน่ายโดย บริษัท สยาม โซล่าร์ เซลล์ จำกัด"
// so the document can't be passed off as someone else's offer. The original file stays as it is in storage.
// Only the URL saved on the product is fetched (never a URL from the request), so this is not an open proxy.
// Image files (JPG/PNG) come back as a one-page PDF with the same stamp. Anything else (or a PDF that can't be
// opened, e.g. password protected) is sent to the original link.
import { PDFDocument, degrees, rgb, type PDFImage, type PDFPage } from "pdf-lib";
import { env } from "../lib/seo-auth.mts";
import { SOLD_BY_PNG, WATERMARK_LOGO_PNG } from "../lib/doc-stamp-assets.mts";

const KINDS = { datasheet: "datasheet_url", manual: "manual_url" } as const;
type Kind = keyof typeof KINDS;

const SB_URL = () => (env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SB_KEY = () => env("SUPABASE_ANON_KEY") ?? env("VITE_SUPABASE_ANON_KEY") ?? "";
const b64 = (s: string) => Uint8Array.from(Buffer.from(s, "base64"));

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

async function productUrl(slug: string, kind: Kind): Promise<string | null> {
  if (!SB_URL() || !SB_KEY()) return null;
  const col = KINDS[kind];
  const r = await fetch(`${SB_URL()}/rest/v1/products?slug=eq.${encodeURIComponent(slug)}&select=${col}&limit=1`, {
    headers: { apikey: SB_KEY(), Authorization: `Bearer ${SB_KEY()}` },
  });
  if (!r.ok) return null;
  const rows = (await r.json()) as Record<string, string | null>[];
  return rows[0]?.[col]?.trim() || null;
}

function stampPage(page: PDFPage, logo: PDFImage, soldBy: PDFImage) {
  // the visible area (crop box), which may not start at 0,0 in some scanned / exported PDFs
  const box = page.getCropBox();
  const rot = (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const side = rot === 90 || rot === 270;
  // layout is done on the page as it is shown (W × H), then mapped back for pages saved with /Rotate
  const W = side ? box.height : box.width, H = side ? box.width : box.height;
  const at = (u: number, v: number) => {
    const [x, y] = rot === 90 ? [box.width - v, u] : rot === 180 ? [box.width - u, box.height - v] : rot === 270 ? [v, box.height - u] : [u, v];
    return { x: box.x + x, y: box.y + y, rotate: degrees(rot) };
  };
  const short = Math.min(W, H);

  // 1) logo watermark, centred, 10% opacity (owner, 24 Dec)
  const lw = short * 0.6;
  const lh = lw * (logo.height / logo.width);
  page.drawImage(logo, { ...at((W - lw) / 2, (H - lh) / 2), width: lw, height: lh, opacity: 0.1 });

  // 2) small "sold by" line in the bottom-left corner, on a white band so it reads on any background
  const sw = short * 0.34;
  const sh = sw * (soldBy.height / soldBy.width);
  const pad = sh * 0.15;
  const su = Math.max(8, W * 0.02);
  const sv = Math.max(4, H * 0.006);
  page.drawRectangle({ ...at(su - pad, sv - pad * 0.5), width: sw + pad * 2, height: sh + pad, color: rgb(1, 1, 1), opacity: 0.85 });
  page.drawImage(soldBy, { ...at(su, sv), width: sw, height: sh });
}

/** Google Drive "view" / "open" links → the file itself (the file must be shared "anyone with the link"). */
function directUrl(u: string): string {
  const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{20,})/);
  return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : u;
}

async function download(u: string, signal: AbortSignal): Promise<{ bytes: Uint8Array; type: string }> {
  let r = await fetch(u, { redirect: "follow", signal });
  if (!r.ok) throw new Error(`fetch ${r.status}`);
  let type = (r.headers.get("content-type") ?? "").toLowerCase();
  // Drive answers bigger files with a "can't scan for viruses" page: follow its download form once
  if (type.includes("text/html") && /drive|google/.test(new URL(r.url).host)) {
    const html = await r.text();
    const action = html.match(/<form[^>]+id="download-form"[^>]+action="([^"]+)"/)?.[1];
    if (!action) throw new Error("drive file is not public");
    const q = new URLSearchParams();
    for (const m of html.matchAll(/<input[^>]+type="hidden"[^>]+name="([^"]+)"[^>]+value="([^"]*)"/g)) q.set(m[1], m[2]);
    r = await fetch(`${action.replace(/&amp;/g, "&")}?${q}`, { redirect: "follow", signal });
    if (!r.ok) throw new Error(`fetch ${r.status}`);
    type = (r.headers.get("content-type") ?? "").toLowerCase();
  }
  return { bytes: new Uint8Array(await r.arrayBuffer()), type };
}

async function stampPdf(src: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(src, { ignoreEncryption: false, updateMetadata: false });
  const logo = await doc.embedPng(b64(WATERMARK_LOGO_PNG));
  const soldBy = await doc.embedPng(b64(SOLD_BY_PNG));
  for (const page of doc.getPages()) stampPage(page, logo, soldBy);
  doc.setProducer("SSC THAILAND");
  return doc.save();
}

async function imageToPdf(src: Uint8Array, png: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const img = png ? await doc.embedPng(src) : await doc.embedJpg(src);
  // A4 portrait / landscape to match the picture
  const land = img.width > img.height;
  const [pw, ph] = land ? [841.89, 595.28] : [595.28, 841.89];
  const page = doc.addPage([pw, ph]);
  const m = 24, bottom = 70;
  const s = Math.min((pw - m * 2) / img.width, (ph - m - bottom) / img.height);
  const iw = img.width * s, ih = img.height * s;
  page.drawImage(img, { x: (pw - iw) / 2, y: bottom + (ph - m - bottom - ih) / 2, width: iw, height: ih });
  stampPage(page, await doc.embedPng(b64(WATERMARK_LOGO_PNG)), await doc.embedPng(b64(SOLD_BY_PNG)));
  doc.setTitle("SSC THAILAND");
  return doc.save();
}

export default async (req: Request, context: { params: Record<string, string> }) => {
  const slug = context.params.slug ?? "";
  const kind = (context.params.file ?? "").replace(/\.pdf$/i, "") as Kind;
  if (!slug || !(kind in KINDS)) return text("Not found", 404);

  const stored = await productUrl(slug, kind);
  if (!stored) return text("ไม่พบเอกสารของสินค้านี้", 404);
  const src = new URL(stored, new URL(req.url).origin).toString();

  // functions stop after ~10 s: give up a little before that and send the original link instead of an error
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const { bytes, type } = await download(directUrl(src), ctl.signal);
    const head = String.fromCharCode(...bytes.slice(0, 8));
    let out: Uint8Array;
    if (head.startsWith("%PDF") || type.includes("pdf")) out = await stampPdf(bytes);
    else if (head.startsWith("\x89PNG") || type.includes("png")) out = await imageToPdf(bytes, true);
    else if ((bytes[0] === 0xff && bytes[1] === 0xd8) || type.includes("jpeg") || type.includes("jpg")) out = await imageToPdf(bytes, false);
    else return Response.redirect(src, 302);
    clearTimeout(timer);
    if (out.byteLength > 19.5e6) throw new Error(`too big ${out.byteLength}`); // streamed responses max 20 MB

    // streamed (a buffered response is limited to 6 MB; manuals can be bigger)
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < out.byteLength; i += 1 << 20) c.enqueue(out.subarray(i, i + (1 << 20)));
        c.close();
      },
    });
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${slug}-${kind}.pdf"`,
        "cache-control": "public, max-age=300",
        "netlify-cdn-cache-control": "public, durable, max-age=3600, stale-while-revalidate=86400",
        "x-robots-tag": "noindex",
      },
    });
  } catch (e) {
    clearTimeout(timer);
    console.error("product-doc stamp failed", slug, kind, String(e));
    return Response.redirect(src, 302);
  }
};

export const config = { path: "/doc/:slug/:file" };
