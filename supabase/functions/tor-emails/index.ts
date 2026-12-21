// tor-emails: TOR Project Registration mails — submit confirmation (customer), new-registration alert (central
// Admin inbox from tor_settings.admin_emails) and the approval result (customer).
//
// pg_cron calls it every 5 minutes (supabase/cron/tor_emails_schedule.sql) with header x-cron-secret, checked like
// the other cron functions. public.tor_emails_due() lists what to send (new + failed ones after a back-off, up to
// 5 attempts); each result is written with public.record_tor_email() → tor_email_log (Activity Logs → E-mail).
// Sender: tor_settings.email_from / email_from_name, falling back to claim_settings / training_settings.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildTorEmail, type DueTorEmail } from "../_shared/tor_email.ts";
import { makeSender } from "./mailer.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const secret = req.headers.get("x-cron-secret");
  const envSecret = Deno.env.get("CRON_SECRET");
  let ok = Boolean(secret && envSecret && secret === envSecret);
  if (!ok && secret) {
    const { data } = await db.rpc("verify_cron_secret", { p_secret: secret });
    ok = data === true;
  }
  if (!ok) return json({ error: "cron secret ไม่ถูกต้อง" }, 401);

  const { data: cfg } = await db.from("tor_settings").select("email_enabled, email_from, email_from_name").eq("id", 1).single();
  if (!cfg) return json({ error: "ไม่พบ tor_settings" }, 500);
  if (!cfg.email_enabled) return json({ sent: 0, skipped: "email_enabled = false" });

  let from = cfg.email_from as string | null;
  if (!from) {
    const { data: c } = await db.from("claim_settings").select("email_from").eq("id", 1).maybeSingle();
    from = (c?.email_from as string | null) ?? null;
  }
  if (!from) {
    const { data: t } = await db.from("training_settings").select("email_from").eq("id", 1).maybeSingle();
    from = (t?.email_from as string | null) ?? null;
  }
  const send = makeSender(from, cfg.email_from_name);
  if (typeof send === "string") return json({ error: send }, 500);
  const siteUrl = Deno.env.get("SITE_URL") ?? "https://onessc.netlify.app";

  const { data: due, error } = await db.rpc("tor_emails_due", { p_limit: 100 });
  if (error) return json({ error: error.message }, 500);
  let sent = 0;
  const failed: string[] = [];
  for (const e of (due ?? []) as DueTorEmail[]) {
    let err: string | null = null;
    try {
      await send({ to: e.to_email, ...buildTorEmail(e, { siteUrl }) });
      sent++;
    } catch (x) {
      err = (x instanceof Error ? x.message : String(x)).slice(0, 500);
      failed.push(`${e.reg_no}/${e.action}/${e.audience}: ${err}`);
    }
    await db.rpc("record_tor_email", { p_event_id: e.event_id, p_to: e.to_email, p_audience: e.audience, p_error: err });
  }
  return json({ sent, failed });
});
