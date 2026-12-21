import { esc } from "./printdoc";
import { supabase } from "./supabase";
import { signedTorUrl, type TorLetter } from "./tor";
import { qrDataUrl } from "./training";

/** MAF / warranty letters in the SOLAR PPM layout — used by the staff case screen and the customer download. */
/** Thai long date, e.g. 17 ธันวาคม 2569 (input YYYY-MM-DD). */
export function thaiDate(iso: string) {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00+07:00`).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long", year: "numeric" });
}
/** Wording saved before the stamp token existed: put the stamp next to the signature. */
export const withStampToken = (html: string) => /\[\[\s*ตราประทับ/.test(html) ? html : html.replace(/\[\[\s*ลายเซ็น\s*\]\]/, "[[ตราประทับ]][[ลายเซ็น]]");

/** Titles printed on the SOLAR PPM originals. */
export const LETTER_TITLE: Record<string, string> = { MAF: "หนังสือแต่งตั้งตัวแทนจำหน่าย", WARRANTY: "หนังสือรับประกันผลิตภัณฑ์และรับรองคุณสมบัติ" };

/** Classes the MAF / warranty templates use; shared by the print page and the editor box. */
export const LETTER_CSS = `.c{text-align:center}.ind{text-indent:13mm}.gap{margin-top:5mm}.gap2{margin-top:9mm}
.sign{position:relative;text-align:center;margin-top:14mm}.sign-r{margin-left:40%;margin-top:4mm}.sign p{margin:0 0 3.4mm}
.sigline{height:17mm;display:flex;align-items:flex-end;justify-content:center;margin-bottom:1mm}.sigline img{max-height:19mm;max-width:105mm;object-fit:contain}
.stamp{position:absolute;width:44mm;left:-8mm;top:4mm}.sign-r .stamp{left:-45mm;top:12mm}.brand{height:6mm;vertical-align:middle;margin-left:24mm}`;

/** Print a letter in the A4 layout of the SOLAR PPM originals: letterhead, double frame, watermark band,
 *  title, number + date on the right, body, signature over the names, stamp at the left, footer bar. */
export async function printLetter(w: Window | null, o: { title: string; no: string; date: string; body: string; draft: boolean; signed: boolean; fileName: string; approverView?: boolean; verifyUrl?: string }) {
  if (!w || w.closed) return;
  const qr = o.verifyUrl ? await qrDataUrl(o.verifyUrl, 300, "#1b2a6b") : null;
  const { data: st } = await supabase.from("tor_settings").select("letter").eq("id", 1).maybeSingle();
  const L = ((st as { letter?: TorLetter } | null)?.letter ?? {}) as TorLetter;
  const [header, footer, watermark, logo, signature, stamp] = await Promise.all([
    signedTorUrl(L.header_path), signedTorUrl(L.footer_path), signedTorUrl(L.watermark_path), signedTorUrl(L.logo_path),
    o.signed ? signedTorUrl(L.signature_path) : null, o.signed ? signedTorUrl(L.stamp_path) : null,
  ]);
  const body = withStampToken(o.body)
    .replace(/\[\[\s*ตราประทับ\s*\]\]/g, stamp ? `<img class="stamp" src="${stamp}" alt="">` : "")
    .replace(/\[\[\s*ลายเซ็น\s*\]\]/g, `<div class="sigline">${signature ? `<img src="${signature}" alt="">` : ""}</div>`)
    .replace(/\[\[\s*โลโก้\s*\]\]/g, logo ? `<img class="brand" src="${logo}" alt="SOLAR PPM">` : "SOLAR PPM");
  w.document.open();
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(o.fileName)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600&display=swap" rel="stylesheet">
<style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#e5e7eb}
body{font-family:Sarabun,"TH Sarabun New",sans-serif;color:#1f2937;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{width:210mm;height:297mm;margin:0 auto;background:#fff;position:relative;overflow:hidden}
.head{position:absolute;left:9mm;width:189mm;top:2.5mm}.head img{width:100%;display:block}
.frame{position:absolute;left:7mm;right:7mm;top:21.8mm;bottom:11mm;border:3.5px double #1b2a6b}
.wm{position:absolute;left:0;right:0;top:98mm;opacity:.07}.wm img{width:100%;display:block}
.gold{position:absolute;left:21mm;right:13mm;top:117mm;height:1px;background:linear-gradient(90deg,#c9c9c9,#d4a017 15%,#d4a017 70%,#c9c9c9)}
.foot{position:absolute;left:0;right:0;bottom:0}.foot img{width:100%;display:block}
.content{position:absolute;left:25mm;right:25mm;top:29.5mm;bottom:16mm;font-size:13.6px;line-height:1.84}
h1{text-align:center;font-size:23px;font-weight:600;margin:0 0 2mm;color:#111827;line-height:1.4}
.meta{text-align:right;margin-bottom:0}.meta div{margin:0 0 3.6mm}
.body p{margin:0 0 3.5mm}.body table{border-collapse:collapse;width:100%;font-size:13px}.body td,.body th{border:1px solid #999;padding:2px 5px}
${LETTER_CSS}
.qr{position:absolute;right:12mm;bottom:15mm;width:24mm;text-align:center;font-size:7.5px;line-height:1.25;color:#1b2a6b}.qr img{width:22mm;height:22mm;display:block;margin:0 auto 0.6mm}
.draft{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:150px;font-weight:600;color:rgba(220,38,38,.10);transform:rotate(-28deg);pointer-events:none}
.bar{position:sticky;top:0;z-index:5;background:#0f2a5c;color:#fff;padding:8px 12px;font:13px sans-serif}.bar button{margin-left:8px}
@media print{html,body{background:#fff}.bar{display:none}.sheet{margin:0}}</style></head><body>
<div class="bar">${o.draft ? "ฉบับร่าง · " : ""}${o.approverView ? "ตัวอย่างสำหรับผู้อนุมัติ (แสดงลายเซ็น/ตราประทับ) · " : o.signed ? "" : "ยังไม่ใส่ลายเซ็น/ตราประทับ (รอ SPPM อนุมัติ) · "}กด Ctrl+P → ขนาด A4, ระยะขอบ "ไม่มี", เปิด "กราฟิกพื้นหลัง" แล้วบันทึกเป็น PDF <button onclick="print()">พิมพ์ / บันทึก PDF</button></div>
<div class="sheet">
  ${watermark ? `<div class="wm"><img src="${watermark}" alt=""></div><div class="gold"></div>` : ""}
  <div class="head">${header ? `<img src="${header}" alt="">` : ""}</div>
  <div class="frame"></div>
  <div class="content"><h1>${esc(o.title)}</h1>
    <div class="meta">${o.no ? `<div>${esc(o.no)}</div>` : ""}${o.date ? `<div>วันที่ ${esc(thaiDate(o.date))}</div>` : ""}</div>
    <div class="body">${body}</div></div>
  ${footer ? `<div class="foot"><img src="${footer}" alt=""></div>` : ""}
  ${qr ? `<div class="qr"><img src="${qr}" alt="QR"><div>สแกนตรวจสอบเอกสาร</div></div>` : ""}
  ${o.draft ? '<div class="draft">ร่าง</div>' : ""}
</div></body></html>`);
  w.document.close();
}

