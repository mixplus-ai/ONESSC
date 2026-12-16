// Reads Supabase as an anonymous visitor (anon key, no session): only what crawlers and the public may see.
import type { Fetcher } from "./resolve";

const SB_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "") ?? "";
const SB_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "";

export const publicFetch: Fetcher = async (q) => {
  if (!SB_URL || !SB_KEY) return [];
  try {
    const r = await fetch(`${SB_URL}/rest/v1/${q}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
};
