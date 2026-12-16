// Shared helpers for the SEO Center server functions (Netlify Functions).
// Secrets live in Netlify environment variables and never reach the browser. Every call is checked against
// the caller's own Supabase session: has_perm('seo') runs in the database with the caller's JWT.

export const env = (k: string) => (globalThis as { Netlify?: { env: { get(k: string): string | undefined } } }).Netlify?.env.get(k) ?? process.env[k];
const SB_URL = () => (env("SUPABASE_URL") ?? env("VITE_SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SB_KEY = () => env("SUPABASE_ANON_KEY") ?? env("VITE_SUPABASE_ANON_KEY") ?? "";

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

/** Supabase REST call as the signed-in caller (RLS applies). */
export async function asCaller(token: string, path: string, init: RequestInit = {}) {
  return fetch(`${SB_URL()}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY(), Authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

/** Returns the caller's token if they hold the permission, else null. */
export async function requirePerm(req: Request, perm = "seo"): Promise<string | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token || !SB_URL() || !SB_KEY()) return null;
  try {
    const r = await asCaller(token, "rpc/has_perm", { method: "POST", body: JSON.stringify({ p_perm: perm }) });
    return r.ok && (await r.json()) === true ? token : null;
  } catch {
    return null;
  }
}
