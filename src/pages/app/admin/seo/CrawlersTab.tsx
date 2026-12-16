// Robots.txt, AI crawler rules, sitemap, llms.txt (experimental) and IndexNow settings.
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Field, Input, Loading, Textarea } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { errorMessage } from "../../../../lib/supabase";
import { CRAWLERS, CRAWLER_KIND_LABEL, robotsTxt, type SeoConfig } from "../../../../lib/seo/core";
import { loadSeoSettings, saveSetting, siteOrigin } from "../../../../lib/seo/admin";

const FILES = ["/robots.txt", "/sitemap.xml", "/llms.txt"];

export function CrawlersTab() {
  const { can } = useAuth();
  const [cfg, setCfg] = useState<SeoConfig | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<Record<string, string>>({});
  useEffect(() => { loadSeoSettings().then((s) => setCfg(s.cfg)).catch((e) => setMsg({ ok: false, text: errorMessage(e) })); }, []);
  if (!cfg) return msg ? <Alert>{msg.text}</Alert> : <Loading />;
  const set = <K extends keyof SeoConfig>(k: K, v: SeoConfig[K]) => setCfg({ ...cfg, [k]: v });
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await saveSetting("seo_config", { ...cfg, site_url: cfg.site_url.replace(/\/+$/, "") }); setMsg({ ok: true, text: "บันทึกแล้ว robots.txt / sitemap / llms.txt บนเว็บจริงจะอัปเดตภายใน 5 นาที" }); }
    catch (e) { setMsg({ ok: false, text: errorMessage(e) }); }
    setBusy(false);
  };
  const test = async () => {
    const out: Record<string, string> = {};
    for (const f of [...FILES, "/sitemap-products.xml"]) {
      try {
        const r = await fetch(f, { cache: "no-store" });
        const t = await r.text();
        out[f] = `HTTP ${r.status} · ${r.headers.get("content-type")?.split(";")[0] ?? ""}${/<div id="root">/.test(t) ? " · ได้หน้าเว็บแทนไฟล์ (Edge ยังไม่ทำงานในโหมดนี้)" : ""}`;
      } catch (e) { out[f] = String(e); }
    }
    setCheck(out);
  };
  const groups = (["search", "ai_search", "ai_user", "training"] as const).map((k) => ({ k, list: CRAWLERS.filter((c) => c.kind === k) }));
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_26rem]">
      <fieldset disabled={!can("seo")} className="space-y-5">
        <Card className="space-y-3">
          <h2 className="font-semibold text-navy-900">ตั้งค่าเว็บไซต์</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="URL หลักของเว็บไซต์ (Canonical domain)" hint="เปลี่ยนเมื่อย้ายไปโดเมนจริง"><Input value={cfg.site_url} onChange={(e) => set("site_url", e.target.value)} placeholder={siteOrigin()} /></Field>
            <Field label="รูปแบบ Title" hint="%s = ชื่อหน้า"><Input value={cfg.title_template} onChange={(e) => set("title_template", e.target.value)} /></Field>
          </div>
          <Field label="Meta Description เริ่มต้น" hint="ใช้เมื่อหน้าไหนไม่มีคำอธิบาย"><Textarea rows={2} value={cfg.default_description} onChange={(e) => set("default_description", e.target.value)} /></Field>
          <Field label="รูป Social Preview เริ่มต้น (URL)"><Input value={cfg.default_og_image} onChange={(e) => set("default_og_image", e.target.value)} /></Field>
        </Card>

        <Card className="space-y-4">
          <div>
            <h2 className="font-semibold text-navy-900">AI Crawler และ Search Engine</h2>
            <p className="text-xs text-slate-500">กำหนดว่า Bot ไหนอ่านข้อมูลสาธารณะของเว็บได้ หน้าหลังบ้าน (/app), หน้าเข้าสู่ระบบ และหน้าตรวจใบประกาศ ปิดให้ทุก Bot เสมอ ข้อมูลลูกค้า สมาชิก ราคา Dealer เอกสารภายใน และงานเคลม ไม่อยู่ในหน้าสาธารณะอยู่แล้ว</p>
          </div>
          {groups.map((g) => (
            <div key={g.k}>
              <p className="mb-1 text-sm font-medium text-slate-700">{CRAWLER_KIND_LABEL[g.k]}</p>
              <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                {g.list.map((b) => {
                  const allowed = b.locked || cfg.crawlers[b.name] !== "disallow";
                  return (
                    <li key={b.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{b.name} <span className="font-normal text-slate-500">· {b.owner}</span></p><p className="text-xs text-slate-500">{b.note}</p></div>
                      {b.locked ? <Badge tone="green">อนุญาตเสมอ</Badge> : (
                        <label className="flex items-center gap-2"><input type="checkbox" checked={allowed} onChange={(e) => set("crawlers", { ...cfg.crawlers, [b.name]: e.target.checked ? "allow" : "disallow" })} />{allowed ? "อนุญาต" : "ไม่อนุญาต"}</label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <Field label="กฎเพิ่มเติมใน robots.txt" hint="สำหรับผู้ดูแลที่เข้าใจรูปแบบ robots.txt"><Textarea rows={3} value={cfg.robots_extra} onChange={(e) => set("robots_extra", e.target.value)} placeholder={"User-agent: SomeBot\nDisallow: /"} /></Field>
          <Alert tone="navy">
            robots.txt เป็นคำขอ ไม่ใช่การบล็อกจริง Bot บางตัวอาจไม่ทำตาม · Netlify ไม่ได้บล็อก Bot เหล่านี้โดยค่าเริ่มต้น ถ้าภายหลังใช้ Cloudflare หรือ WAF อื่น ให้ตรวจว่าไม่ได้เปิด “Block AI bots / Bot Fight Mode” กับ Bot ที่อนุญาตไว้ที่นี่
          </Alert>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold text-navy-900">llms.txt และ IndexNow</h2>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={cfg.llms_enabled} onChange={(e) => set("llms_enabled", e.target.checked)} />
            <span>เปิด <b>/llms.txt</b> <Badge tone="amber">Experimental</Badge><span className="block text-xs text-slate-500">สรุปบริษัท สินค้า หลักสูตร และ Q&A ที่เผยแพร่แล้วเป็นไฟล์ Markdown สำหรับ AI ยังไม่ใช่มาตรฐานที่ทุกแพลตฟอร์มรองรับ</span></span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={cfg.indexnow_enabled} onChange={(e) => set("indexnow_enabled", e.target.checked)} />
            <span>เปิด <b>IndexNow</b> (Bing, Yandex, Seznam, Naver)<span className="block text-xs text-slate-500">รอบนี้เปิดไฟล์ยืนยัน Key ไว้ก่อน การแจ้ง URL อัตโนมัติเมื่อเผยแพร่หรือแก้หน้าจะมาในรอบ Technical SEO · Google ไม่ใช้ IndexNow</span></span>
          </label>
          {cfg.indexnow_enabled && <p className="text-xs text-slate-500">Key file: <code>/{cfg.indexnow_key}.txt</code></p>}
        </Card>
        {msg && <Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert>}
        {can("seo") && <Button onClick={save} loading={busy}>บันทึกการตั้งค่า</Button>}
      </fieldset>

      <div className="space-y-4">
        <Card>
          <h2 className="mb-2 font-semibold text-navy-900">ตัวอย่าง robots.txt</h2>
          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{robotsTxt(cfg, cfg.site_url.replace(/\/+$/, "") || siteOrigin(), true)}</pre>
          <p className="mt-2 text-xs text-slate-500">Deploy Preview และ Branch Deploy จะได้ “Disallow: /” และ noindex เสมอ เพื่อไม่ให้หน้าทดสอบถูก Index</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold text-navy-900">ไฟล์สำหรับ Search Engine</h2>
          <ul className="space-y-1 text-sm">
            {[...FILES, "/sitemap-products.xml"].map((f) => <li key={f}><a className="text-navy-700 underline" href={f} target="_blank" rel="noreferrer">{f}</a>{check[f] && <span className="ml-2 text-xs text-slate-500">{check[f]}</span>}</li>)}
          </ul>
          <Button variant="secondary" className="mt-3" onClick={test}>ทดสอบการเข้าถึง</Button>
          <p className="mt-2 text-xs text-slate-500">Sitemap แยกเป็น pages / products / training / portfolio สร้างจากข้อมูลจริงทุกครั้ง หน้าที่ตั้ง Noindex หรือปิด Sitemap จะไม่อยู่ในไฟล์</p>
        </Card>
      </div>
    </div>
  );
}
