// TOR Project Registration e-mails (Thai + English): submit confirmation for the customer, "new registration"
// alert for the central Admin inbox, and the approval result. Pure functions.

export interface DueTorEmail {
  event_id: number;
  audience: "customer" | "admin";
  to_email: string;
  action: "submitted" | "approved" | "rejected";
  reg_no: string | null;
  project_name: string | null;
  agency: string | null;
  company_name: string | null;
  sales_name?: string | null;
  applicant_name: string | null;
  note: string | null;
  registration_id: string;
  created_at: string;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const nl2br = (s: string) => esc(s).replace(/\n/g, "<br>");
const bkk = (iso: string) =>
  new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" });

const COPY = {
  submitted: { th: "ได้รับการลงทะเบียนโครงการแล้ว", en: "Project registration received",
    lead: "เราได้รับการลงทะเบียนโครงการของคุณแล้ว สถานะ: กำลังดำเนินการ (In Progress) ทีมงานจะตรวจสอบและแจ้งผลทางอีเมล",
    leadEn: "We have received your project registration. Status: In Progress. We will review it and e-mail you the result." },
  approved: { th: "ผลการพิจารณา: อนุมัติ", en: "Registration approved",
    lead: "การลงทะเบียนโครงการของคุณได้รับการอนุมัติแล้ว ดาวน์โหลดเอกสารที่ออกให้ได้ที่หน้า ลงทะเบียนขอเอกสารรับรองโครงการ",
    leadEn: "Your project registration has been approved. Issued documents can be downloaded from TOR Project Registration." },
  rejected: { th: "ผลการพิจารณา: ไม่อนุมัติ", en: "Registration not approved",
    lead: "การลงทะเบียนโครงการของคุณไม่ได้รับการอนุมัติ ด้วยเหตุผลด้านล่าง",
    leadEn: "Your project registration was not approved for the reason below." },
} as const;

export function buildTorEmail(e: DueTorEmail, ctx: { siteUrl: string }) {
  const base = ctx.siteUrl.replace(/\/$/, "");
  const admin = e.audience === "admin";
  const url = admin ? `${base}/app/admin/tor?tab=queue` : `${base}/app/tor/${e.registration_id}`;
  const c = COPY[e.action] ?? COPY.submitted;
  const title = admin ? "มีการลงทะเบียนโครงการ TOR ใหม่ · New TOR registration" : `${c.th} · ${c.en}`;
  const subject = admin
    ? `[TOR] ลงทะเบียนใหม่ ${e.reg_no ?? ""} · ${e.project_name ?? ""}`.trim()
    : `${c.th} · ${e.reg_no ?? ""}`.trim();
  const lead = admin ? "มีคำขอใหม่เข้าคิวกลาง (Central Registration Queue) รอ Admin รับเรื่องตามลำดับ" : c.lead;
  const leadEn = admin ? "A new request is waiting in the Central Registration Queue (FIFO)." : c.leadEn;
  const rows: [string, string][] = [
    ["Registration ID", esc(e.reg_no ?? "-")],
    ["ชื่อโครงการ / Project", esc(e.project_name ?? "-")],
    ["หน่วยงาน / Agency", esc(e.agency ?? "-")],
  ];
  if (admin) rows.push(["บริษัท / Company", esc(e.company_name ?? "-")], ["ผู้สมัคร / Applicant", esc(e.applicant_name ?? "-")], ["เซลล์ที่ดูแล / Sales", esc(e.sales_name ?? "-")]);
  rows.push(["วันเวลา / Date", esc(bkk(e.created_at))]);
  const name = e.applicant_name?.trim();
  const reason = e.action === "rejected" && e.note && !admin ? e.note : null;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Tahoma,'Noto Sans Thai',sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
  <div style="background:#16235a;color:#fff;border-radius:12px 12px 0 0;padding:18px 22px">
    <div style="font-size:13px;color:#fcd34d;font-weight:bold">SSC One App · ลงทะเบียนขอเอกสารรับรองโครงการ</div>
    <div style="font-size:19px;font-weight:bold;margin-top:4px">${esc(title)}</div>
  </div>
  <div style="background:#fff;border-radius:0 0 12px 12px;padding:22px;font-size:15px;line-height:1.6">
    ${admin ? "" : `<p style="margin:0 0 12px">เรียน คุณ${esc(name || e.to_email)}</p>`}
    <p style="margin:0 0 4px">${esc(lead)}</p>
    <p style="margin:0 0 16px;color:#64748b;font-size:13px">${esc(leadEn)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows.map(([k, v]) => `<tr><td style="padding:7px 10px 7px 0;color:#64748b;white-space:nowrap;border-top:1px solid #e2e8f0">${k}</td><td style="padding:7px 0;border-top:1px solid #e2e8f0">${v}</td></tr>`).join("")}
    </table>
    ${reason ? `<p style="margin:16px 0 0;padding:12px 14px;background:#fef2f2;border-radius:8px;color:#991b1b"><b>เหตุผล / Reason:</b><br>${nl2br(reason)}</p>` : ""}
    <p style="margin:22px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#f59e0b;color:#111827;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px">${admin ? "เปิดคิวลงทะเบียน" : "ดูสถานะ / View status"}</a></p>
  </div>
  <p style="text-align:center;font-size:12px;color:#94a3b8;margin:14px 0 0">อีเมลนี้ส่งอัตโนมัติจากระบบ SSC One App · Automated message</p>
</div></body></html>`;
  const text = [
    admin ? "" : `เรียน คุณ${name || e.to_email}`,
    lead, leadEn, "",
    ...rows.map(([k, v]) => `${k}: ${v.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")}`),
    reason ? `\nเหตุผล / Reason: ${reason}` : "",
    "", url,
  ].join("\n").replace(/\n{3,}/g, "\n\n");
  return { subject, html, text };
}
