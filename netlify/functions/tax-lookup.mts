// GET /.netlify/functions/tax-lookup?tin=<13-digit tax ID>
// Looks the tax ID up in the Revenue Department's public VAT registry (rdws.rd.go.th, anonymous login)
// and returns { name, address } for the head office. Used by the profile page's "ค้นหา" button when
// the tax ID is not in our own companies table yet. Only VAT-registered businesses are listed there.

const ENDPOINT = "https://rdws.rd.go.th/serviceRD3/vatserviceRD3.asmx";
const NS = "https://rdws.rd.go.th/serviceRD3/vatserviceRD3";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

function validTin(id: string) {
  if (!/^\d{13}$/.test(id)) return false;
  const sum = id.slice(0, 12).split("").reduce((s, d, i) => s + Number(d) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

/** First value of a field in the SOAP answer ("-" counts as empty). */
function field(xml: string, tag: string) {
  const block = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? "";
  const v = block.match(/<anyType[^>]*>([\s\S]*?)<\/anyType>/)?.[1]?.trim() ?? "";
  const clean = v.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return clean === "-" ? "" : clean;
}

export default async (req: Request) => {
  const tin = (new URL(req.url).searchParams.get("tin") ?? "").replace(/\D/g, "");
  if (!validTin(tin)) return json({ error: "เลขผู้เสียภาษีไม่ถูกต้อง" }, 400);
  const body =
    `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>` +
    `<Service xmlns="${NS}"><username>anonymous</username><password>anonymous</password><TIN>${tin}</TIN>` +
    `<ProvinceCode>0</ProvinceCode><BranchNumber>0</BranchNumber><AmphurCode>0</AmphurCode></Service></soap:Body></soap:Envelope>`;
  let xml: string;
  try {
    const r = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "text/xml; charset=utf-8", SOAPAction: `"${NS}/Service"` },
      body,
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return json({ error: "ระบบกรมสรรพากรไม่ตอบกลับ ลองใหม่ภายหลัง" }, 502);
    xml = await r.text();
  } catch {
    return json({ error: "เชื่อมต่อระบบกรมสรรพากรไม่ได้ ลองใหม่ภายหลัง" }, 502);
  }
  const name = [field(xml, "vtitleName"), field(xml, "vName"), field(xml, "vSurname")].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (!name) return json({ found: false });
  const address = [
    field(xml, "vBuildingName"),
    field(xml, "vHouseNumber"),
    field(xml, "vMooNumber") && `ม.${field(xml, "vMooNumber")}`,
    field(xml, "vSoiName") && `ซ.${field(xml, "vSoiName")}`,
    field(xml, "vStreetName") && `ถ.${field(xml, "vStreetName")}`,
    field(xml, "vThambol"),
    field(xml, "vAmphur"),
    field(xml, "vProvince"),
    field(xml, "vPostCode"),
  ].filter(Boolean).join(" ");
  return json({ found: true, name, address });
};
