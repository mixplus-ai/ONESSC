// Data access for builder pages (tables from migration 60). RLS checks every permission server-side.
import { supabase } from "../supabase";
import { cloneWithNewIds, emptyDoc, normalizeDoc, type SiteDoc } from "./model";

export interface SitePage {
  id: string;
  title: string;
  slug: string;
  parent_id: string | null;
  sort: number;
  is_home: boolean;
  hide_in_nav: boolean;
  seo: Record<string, unknown>;
  draft_rev: number;
  updated_at: string;
}
export interface SitePageFull extends SitePage { draft: SiteDoc }

const META = "id, title, slug, parent_id, sort, is_home, hide_in_nav, seo, draft_rev, updated_at";

/** Turns a title into a URL slug (Thai titles fall back to page-N). */
export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9/]+/g, "-").replace(/\/+/g, "/").replace(/-*\/-*/g, "/").replace(/^[-/]+|[-/]+$/g, "");
}
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
export const RESERVED = ["app", "login", "register", "forgot-password", "reset-password", "about", "portfolio", "team", "contact", "privacy", "products", "promotions", "packages", "training", "verify", "claims", "peoples-solar", "assets", "api", "p"];
export function slugProblem(slug: string): string {
  if (!slug) return "กรุณาใส่ลิงก์หน้า";
  if (!SLUG_RE.test(slug)) return "ใช้ได้เฉพาะ a-z 0-9 และขีด - คั่นคำ (ใช้ / แยกหน้าย่อย)";
  if (RESERVED.includes(slug.split("/")[0])) return `"${slug.split("/")[0]}" เป็นหน้าที่มีอยู่แล้วในระบบ ใช้ชื่ออื่น`;
  return "";
}

export async function listPages(): Promise<SitePage[]> {
  const { data, error } = await supabase.from("site_pages").select(META).order("sort").order("created_at");
  if (error) throw error;
  return data as SitePage[];
}

export async function publishedIds(): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("site_published_pages").select("page_id, published_at");
  if (error) throw error;
  return new Map((data ?? []).map((r: { page_id: string; published_at: string }) => [r.page_id, r.published_at]));
}

export async function loadPage(id: string): Promise<SitePageFull> {
  const { data, error } = await supabase.from("site_pages").select(`${META}, draft`).eq("id", id).single();
  if (error) throw error;
  return { ...(data as SitePage), draft: normalizeDoc((data as { draft: unknown }).draft) };
}

export async function createPage(p: { title: string; slug: string; parent_id?: string | null; sort?: number }, draft: SiteDoc = emptyDoc()): Promise<SitePage> {
  const { data, error } = await supabase.from("site_pages").insert({ ...p, draft }).select(META).single();
  if (error) throw error;
  return data as SitePage;
}

export async function updatePageMeta(id: string, patch: Partial<Pick<SitePage, "title" | "slug" | "parent_id" | "sort" | "hide_in_nav" | "seo">>) {
  const { error } = await supabase.from("site_pages").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deletePage(id: string) {
  const { error } = await supabase.from("site_pages").delete().eq("id", id);
  if (error) throw error;
}

export async function duplicatePage(src: SitePage, slug: string, sort: number): Promise<SitePage> {
  const full = await loadPage(src.id);
  const draft: SiteDoc = { ...full.draft, root: { ...full.draft.root, children: (full.draft.root.children ?? []).map(cloneWithNewIds) } };
  return createPage({ title: `${src.title} (สำเนา)`, slug, parent_id: src.parent_id, sort }, draft);
}

export class ConflictError extends Error {}

/** Saves the draft only if nobody else saved since `rev`; returns the new rev. */
export async function saveDraft(id: string, doc: SiteDoc, rev: number): Promise<number> {
  const { data, error } = await supabase.from("site_pages").update({ draft: doc, draft_rev: rev + 1 }).eq("id", id).eq("draft_rev", rev).select("draft_rev");
  if (error) throw error;
  if (!data?.length) throw new ConflictError("หน้านี้ถูกบันทึกจากที่อื่นหลังจากคุณเปิด กรุณาโหลดใหม่ก่อนแก้ต่อ");
  return (data[0] as { draft_rev: number }).draft_rev;
}

export async function saveVersion(pageId: string, doc: SiteDoc, note?: string) {
  const { error } = await supabase.from("site_page_versions").insert({ page_id: pageId, content: doc, kind: "manual", note: note ?? null });
  if (error) throw error;
}

/** Copy the saved draft to the live site (server checks web.publish). */
export async function publishPage(id: string) {
  const { error } = await supabase.rpc("publish_site_page", { p_page: id });
  if (error) throw error;
}
export async function unpublishPage(id: string) {
  const { error } = await supabase.rpc("unpublish_site_page", { p_page: id });
  if (error) throw error;
}
