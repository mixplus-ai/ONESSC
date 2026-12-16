// SEO & AI Visibility Center: AI writing assistant (round 3).
// Writes DRAFTS only: page title/description suggestions and Q&A drafts, from the page's own public content
// that the caller sends (the same text crawlers get). Nothing is published from here: Q&A drafts are saved by
// the browser as status "draft", ai_generated = true, and the database refuses to publish them before a
// person with seo.publish approves them.
//
// Deploy: supabase functions deploy seo-ai
// Secret (server-side only, never in the browser): supabase secrets set ANTHROPIC_API_KEY=...
// Without the secret the function answers { error: "not_connected" } and the SEO Center shows "Not Connected".
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@^1.21.0";

const MODEL = "claude-opus-5-5";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SYSTEM = `You help the SEO team of SIAM SOLAR CELL, a Thai importer and distributor of solar panels, solar inverters and battery energy storage systems, write search and AI-answer friendly text.
Rules you must follow:
- Use ONLY facts that appear in the page content you are given. Never invent prices, stock, warranty terms, certifications, reviews, ratings, statistics or specifications.
- If the content does not support something, leave it out. For warranty or technical claims, quote the content exactly.
- Write in Thai unless asked otherwise. Keep brand and model names as written.
- Do not promise search rankings or AI citations.`;

const META_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "primary_keyword", "keywords", "notes"],
  properties: {
    title: { type: "string", description: "page title, max 60 characters, without the site name" },
    description: { type: "string", description: "meta description, 120-155 characters" },
    primary_keyword: { type: "string" },
    keywords: { type: "array", items: { type: "string" } },
    notes: { type: "string", description: "short note for the reviewer: which facts were used, anything missing" },
  },
};
const QA_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "short_answer", "detailed_answer", "source_quote"],
        properties: {
          question: { type: "string" },
          short_answer: { type: "string", description: "1-2 sentences that directly answer the question" },
          detailed_answer: { type: "string" },
          source_quote: { type: "string", description: "exact sentence(s) from the page content that support the answer" },
        },
      },
    },
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: allowed } = await caller.rpc("has_perm", { p_perm: "seo" });
  if (allowed !== true) return json({ error: "ต้องมีสิทธิ์ SEO" }, 403);

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "not_connected" });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  const task = body.task === "qa" ? "qa" : body.task === "meta" ? "meta" : null;
  const target = String(body.target ?? "").slice(0, 300);
  const content = String(body.content ?? "").slice(0, 60000);
  const keyword = String(body.keyword ?? "").slice(0, 100);
  const count = Math.min(Math.max(Number(body.count) || 5, 1), 10);
  if (!task || content.trim().length < 40) return json({ error: "เนื้อหาหน้านี้สั้นเกินไปสำหรับให้ AI ร่าง" }, 400);

  const ask = task === "meta"
    ? `Suggest an SEO title and meta description for the page ${target}.${keyword ? ` The main keyword the team wants is "${keyword}".` : ""}\n\nPage content:\n<page>\n${content}\n</page>`
    : `Write up to ${count} questions customers really ask that this page answers, with answers taken only from the page. Skip any question the page cannot answer. Page: ${target}\n\nPage content:\n<page>\n${content}\n</page>`;

  const client = new Anthropic({ apiKey });
  const log = (row: Record<string, unknown>) => caller.from("seo_ai_log").insert({ task, target, model: MODEL, ...row });
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: task === "meta" ? META_SCHEMA : QA_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: ask }],
    });
    if (res.stop_reason === "refusal") {
      await log({ ok: false, error: "refusal", input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens });
      return json({ error: "AI ไม่สามารถร่างเนื้อหานี้ได้" });
    }
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const result = JSON.parse(text);
    await log({ ok: true, input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens });
    return json({ result, model: res.model });
  } catch (e) {
    const msg = e instanceof Anthropic.AuthenticationError ? "API key ไม่ถูกต้อง"
      : e instanceof Anthropic.RateLimitError ? "ใช้งาน AI ถี่เกินไป ลองใหม่อีกครั้ง"
      : e instanceof Anthropic.APIError ? `AI error ${e.status}`
      : "AI ตอบกลับไม่สำเร็จ";
    await log({ ok: false, error: msg });
    return json({ error: msg }, 502);
  }
});
