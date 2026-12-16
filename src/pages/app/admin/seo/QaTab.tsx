// Central Q&A bank (AEO). Published answers show on the pages they're attached to (FAQ + FAQPage schema),
// on product pages they're linked to, and in llms.txt. Workflow: Draft → Review → Approved → Published.
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Modal, Select, Textarea } from "../../../../components/ui";
import { useAuth } from "../../../../lib/auth";
import { useRows } from "../../../../lib/content";
import { errorMessage, supabase } from "../../../../lib/supabase";
import { loadCtx, publicFetch } from "../../../../lib/seo/admin";
import { listPublicUrls, resolvePage, type UrlEntry } from "../../../../lib/seo/resolve";
import { askAi, pageText, type QaSuggestion } from "../../../../lib/seo/monitor";

export interface Qa {
  id: string; question: string; question_en: string | null; short_answer: string; short_answer_en: string | null; detailed_answer: string | null;
  reference_ids: string[]; product_ids: string[]; brand_ids: string[]; page_paths: string[]; related_paths: string[]; topic: string | null;
  status: "draft" | "review" | "approved" | "published" | "archived"; ai_generated: boolean; review_date: string | null; author_id: string | null; sort: number; updated_at: string;
}
export const QA_STATUS: Record<Qa["status"], { label: string; tone: "slate" | "amber" | "navy" | "green" }> = {
  draft: { label: "Draft ร่าง", tone: "slate" },
  review: { label: "Review รอตรวจ", tone: "amber" },
  approved: { label: "Approved อนุมัติแล้ว", tone: "navy" },
  published: { label: "Published เผยแพร่", tone: "green" },
  archived: { label: "เก็บถาวร", tone: "slate" },
};

export function QaTab() {
  const { can } = useAuth();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const list = useRows<Qa>(() => {
    let x = supabase.from("seo_qa").select("*").order("updated_at", { ascending: false }).limit(500);
    if (status) x = x.eq("status", status);
    return x;
  }, [status]);
  const [edit, setEdit] = useState<Partial<Qa> | null>(null);
  const [ai, setAi] = useState(false);
  const rows = list.rows.filter((r) => !q || (r.question + r.short_answer).toLowerCase().includes(q.toLowerCase()));
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
        <Input placeholder="ค้นหาคำถาม" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[12rem]">
          <option value="">ทุกสถานะ</option>
          {Object.entries(QA_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        {can("seo") && <Button variant="secondary" className="ml-auto" onClick={() => setAi(true)}>✨ AI ร่างจากหน้าเว็บ</Button>}
        {can("seo") && <Button onClick={() => setEdit({ status: "draft", page_paths: [], product_ids: [], reference_ids: [] })}>+ เพิ่มคำถาม</Button>}
      </div>
      <p className="px-4 pt-3 text-xs text-slate-500">คำตอบที่เผยแพร่จะแสดงเป็น FAQ ในหน้าที่เลือก พร้อม FAQPage Schema ข้อมูลทางเทคนิคและการรับประกันต้องผ่านผู้มีสิทธิ์อนุมัติก่อนเผยแพร่เสมอ</p>
      {list.loading ? <Loading /> : rows.length === 0 ? <div className="p-6"><Empty>ยังไม่มีคำถาม</Empty></div> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3 hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800">{r.question}</p>
                <p className="line-clamp-2 text-sm text-slate-600">{r.short_answer}</p>
                <p className="mt-1 text-xs text-slate-500">{[...r.page_paths, r.product_ids.length ? `สินค้า ${r.product_ids.length} รายการ` : ""].filter(Boolean).join(" · ") || "ยังไม่ได้เลือกหน้าที่แสดง"}{r.review_date && ` · ทบทวน ${r.review_date}`}</p>
              </div>
              <div className="flex items-center gap-2">
                {r.ai_generated && <Badge tone="amber">AI ช่วยเขียน</Badge>}
                <Badge tone={QA_STATUS[r.status].tone}>{QA_STATUS[r.status].label}</Badge>
                <Button variant="secondary" className="px-3 py-1.5" onClick={() => setEdit(r)}>เปิด</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit && <QaForm qa={edit} onClose={(c) => { setEdit(null); if (c) list.reload(); }} />}
      {ai && <AiQa onClose={(c) => { setAi(false); if (c) list.reload(); }} />}
    </Card>
  );
}

function QaForm({ qa, onClose }: { qa: Partial<Qa>; onClose: (changed: boolean) => void }) {
  const { can } = useAuth();
  const [f, setF] = useState(qa);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [refs, setRefs] = useState<{ id: string; title: string }[]>([]);
  useEffect(() => {
    supabase.from("products").select("id, name").eq("is_published", true).order("name").then(({ data }) => setProducts((data ?? []) as { id: string; name: string }[]));
    supabase.from("seo_references").select("id, title").order("title").then(({ data }) => setRefs((data ?? []) as { id: string; title: string }[]));
  }, []);
  const publisher = can("seo.publish");
  const locked = f.status === "published" && !publisher;
  const save = async (status?: Qa["status"]) => {
    setErr("");
    if (!f.question?.trim() || !f.short_answer?.trim()) return setErr("กรุณาใส่คำถามและคำตอบสั้น");
    setBusy(true);
    const row = {
      question: f.question.trim(), question_en: f.question_en || null, short_answer: f.short_answer.trim(), short_answer_en: f.short_answer_en || null,
      detailed_answer: f.detailed_answer || null, page_paths: (f.page_paths ?? []).filter(Boolean), product_ids: f.product_ids ?? [], reference_ids: f.reference_ids ?? [],
      related_paths: (f.related_paths ?? []).filter(Boolean), topic: f.topic || null, review_date: f.review_date || null, status: status ?? f.status ?? "draft",
    };
    const { error } = f.id ? await supabase.from("seo_qa").update(row).eq("id", f.id) : await supabase.from("seo_qa").insert(row);
    setBusy(false);
    if (error) setErr(errorMessage(error)); else onClose(true);
  };
  const remove = async () => {
    if (!f.id) return;
    const { error } = await supabase.from("seo_qa").delete().eq("id", f.id);
    if (error) setErr(errorMessage(error)); else onClose(true);
  };
  const st = f.status ?? "draft";
  return (
    <Modal open wide onClose={() => onClose(false)} title={f.id ? "คำถาม-คำตอบ" : "เพิ่มคำถาม-คำตอบ"}
      footer={<>
        {f.id && (publisher || st === "draft" || st === "archived") && <Button variant="ghost" className="mr-auto text-red-600" onClick={remove}>ลบ</Button>}
        <Button variant="secondary" onClick={() => onClose(false)}>ปิด</Button>
        {!locked && <Button variant="secondary" onClick={() => save()} loading={busy}>บันทึก</Button>}
        {st === "draft" && <Button onClick={() => save("review")} loading={busy}>ส่งตรวจ</Button>}
        {publisher && st === "review" && <Button onClick={() => save("approved")} loading={busy}>อนุมัติ</Button>}
        {publisher && (st === "approved" || (st === "review" && !f.ai_generated)) && <Button variant="sun" onClick={() => save("published")} loading={busy}>เผยแพร่</Button>}
        {st === "published" && publisher && <Button variant="secondary" onClick={() => save("draft")} loading={busy}>ถอนกลับเป็นร่าง</Button>}
      </>}>
      <div className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <p className="text-sm">สถานะ: <Badge tone={QA_STATUS[st].tone}>{QA_STATUS[st].label}</Badge>{f.ai_generated && <span className="ml-2 text-xs text-amber-700">AI ช่วยเขียน ต้องผ่านการอนุมัติก่อนเผยแพร่</span>}</p>
        {locked && <Alert tone="navy">คำตอบนี้เผยแพร่แล้ว ผู้มีสิทธิ์อนุมัติเท่านั้นที่แก้ได้</Alert>}
        <fieldset disabled={locked || !can("seo")} className="space-y-3">
          <Field label="คำถาม" required><Input value={f.question ?? ""} onChange={(e) => setF({ ...f, question: e.target.value })} placeholder="เช่น อินเวอร์เตอร์ SolarEdge รับประกันกี่ปี" /></Field>
          <Field label="คำตอบสั้น (Direct Answer)" required hint="1–2 ประโยค ตอบตรงคำถามทันที ใช้แสดงเป็นคำตอบแรกและใน Schema"><Textarea rows={2} value={f.short_answer ?? ""} onChange={(e) => setF({ ...f, short_answer: e.target.value })} /></Field>
          <Field label="คำตอบละเอียด"><Textarea rows={5} value={f.detailed_answer ?? ""} onChange={(e) => setF({ ...f, detailed_answer: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="คำถาม (อังกฤษ)"><Input value={f.question_en ?? ""} onChange={(e) => setF({ ...f, question_en: e.target.value })} /></Field>
            <Field label="คำตอบสั้น (อังกฤษ)"><Input value={f.short_answer_en ?? ""} onChange={(e) => setF({ ...f, short_answer_en: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="แสดงในหน้า" hint="บรรทัดละ 1 URL เช่น / , /about , /products/se10k"><Textarea rows={3} value={(f.page_paths ?? []).join("\n")} onChange={(e) => setF({ ...f, page_paths: e.target.value.split("\n").map((s) => s.trim()) })} /></Field>
            <Field label="บทความ/หน้าที่เกี่ยวข้อง" hint="บรรทัดละ 1 URL"><Textarea rows={3} value={(f.related_paths ?? []).join("\n")} onChange={(e) => setF({ ...f, related_paths: e.target.value.split("\n").map((s) => s.trim()) })} /></Field>
          </div>
          <Field label="สินค้าที่เกี่ยวข้อง (แสดงในหน้าสินค้านั้นด้วย)">
            <select multiple className="block h-28 w-full rounded-lg bg-white text-sm ring-1 ring-slate-300" value={f.product_ids ?? []} onChange={(e) => setF({ ...f, product_ids: [...e.target.selectedOptions].map((o) => o.value) })}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="แหล่งอ้างอิง">
            <select multiple className="block h-20 w-full rounded-lg bg-white text-sm ring-1 ring-slate-300" value={f.reference_ids ?? []} onChange={(e) => setF({ ...f, reference_ids: [...e.target.selectedOptions].map((o) => o.value) })}>
              {refs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="หัวข้อ"><Input value={f.topic ?? ""} onChange={(e) => setF({ ...f, topic: e.target.value })} placeholder="เช่น การรับประกัน" /></Field>
            <Field label="วันที่ต้องทบทวน"><Input type="date" value={f.review_date ?? ""} onChange={(e) => setF({ ...f, review_date: e.target.value })} /></Field>
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}

// AI drafts Q&A from one page's public content. Picked items are saved as Draft (ai_generated) and still go
// through Review → Approved (seo.publish) before anything is published; the database enforces that.
function AiQa({ onClose }: { onClose: (changed: boolean) => void }) {
  const [urls, setUrls] = useState<UrlEntry[]>([]);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<{ text: string; notConnected?: boolean } | null>(null);
  const [items, setItems] = useState<(QaSuggestion & { pick: boolean })[]>([]);
  useEffect(() => { listPublicUrls(publicFetch).then((u) => setUrls(u.filter((x) => !x.path.includes("?")))); }, []);
  const run = async () => {
    setBusy("ai"); setErr(null); setItems([]);
    try {
      const ctx = await loadCtx();
      const m = await resolvePage(publicFetch, ctx, new URL(path, ctx.siteUrl));
      const r = await askAi<{ items: QaSuggestion[] }>("qa", path, `${m.h1}\n${pageText(m.bodyHtml)}`, { count: 5 });
      if (!r.ok) setErr({ text: r.error, notConnected: r.notConnected });
      else if (!r.result.items.length) setErr({ text: "หน้านี้มีข้อมูลไม่พอให้ตั้งคำถาม-คำตอบ" });
      else setItems(r.result.items.map((x) => ({ ...x, pick: true })));
    } catch (e) { setErr({ text: errorMessage(e) }); }
    setBusy("");
  };
  const save = async () => {
    setBusy("save"); setErr(null);
    const product = path.match(/^\/products\/([^/]+)$/)?.[1];
    const productId = product ? (await supabase.from("products").select("id").eq("slug", product).maybeSingle()).data?.id : null;
    const rows = items.filter((x) => x.pick).map((x) => ({
      question: x.question, short_answer: x.short_answer, detailed_answer: x.detailed_answer || null,
      page_paths: productId ? [] : [path], product_ids: productId ? [productId] : [], status: "draft", ai_generated: true,
    }));
    const { error } = await supabase.from("seo_qa").insert(rows);
    if (error) { setErr({ text: errorMessage(error) }); setBusy(""); return; }
    onClose(true);
  };
  const patch = (k: number, p: Partial<QaSuggestion & { pick: boolean }>) => setItems(items.map((x, i) => (i === k ? { ...x, ...p } : x)));
  return (
    <Modal open onClose={() => onClose(false)} title="AI ร่างคำถาม-คำตอบจากหน้าเว็บ" wide
      footer={<>
        <Button variant="secondary" onClick={() => onClose(false)}>ปิด</Button>
        {items.length > 0 && <Button onClick={save} loading={busy === "save"} disabled={!items.some((x) => x.pick)}>บันทึกเป็นฉบับร่าง ({items.filter((x) => x.pick).length})</Button>}
      </>}>
      <div className="space-y-3">
        <Alert tone="navy">AI ใช้เฉพาะเนื้อหาสาธารณะของหน้าที่เลือก (ข้อความเดียวกับที่ Google/AI อ่าน) ทุกคำตอบบันทึกเป็น Draft ติดป้าย “AI ช่วยเขียน” และต้องผ่านการอนุมัติก่อนเผยแพร่ ตรวจ “ข้อความอ้างอิง” ให้ตรงกับคำตอบเสมอ</Alert>
        <div className="flex gap-2">
          <Select value={path} onChange={(e) => setPath(e.target.value)} className="flex-1">
            <option value="">เลือกหน้า…</option>
            {urls.map((u) => <option key={u.path} value={u.path}>{u.label} ({u.path})</option>)}
          </Select>
          <Button onClick={run} disabled={!path} loading={busy === "ai"}>✨ ร่าง</Button>
        </div>
        {err && <Alert tone={err.notConnected ? "amber" : "red"}>{err.notConnected ? `Not Connected: ${err.text}` : err.text}</Alert>}
        {items.map((x, k) => (
          <div key={k} className="space-y-2 rounded-xl p-3 ring-1 ring-slate-200">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={x.pick} onChange={(e) => patch(k, { pick: e.target.checked })} /> เลือกบันทึก</label>
            <Field label="คำถาม"><Input value={x.question} onChange={(e) => patch(k, { question: e.target.value })} /></Field>
            <Field label="คำตอบสั้น"><Textarea rows={2} value={x.short_answer} onChange={(e) => patch(k, { short_answer: e.target.value })} /></Field>
            <Field label="รายละเอียด"><Textarea rows={2} value={x.detailed_answer} onChange={(e) => patch(k, { detailed_answer: e.target.value })} /></Field>
            <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-600"><b>ข้อความอ้างอิงจากหน้า:</b> “{x.source_quote}”</p>
          </div>
        ))}
      </div>
    </Modal>
  );
}
