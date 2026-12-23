// Main menu of the public site: built-in pages, pages added by Admin, and links.
// Stored in site_settings.nav ({ items }); edited in เนื้อหาเว็บ → เมนูและหน้าเว็บ.
import type { CustomPage, NavItem, SiteSettings } from "./types";

/** Built-in pages of the site, in their original menu order. */
export const BUILTIN_PAGES: { to: string; label: string; hidden?: boolean }[] = [
  { to: "/", label: "หน้าแรก" },
  { to: "/about", label: "เกี่ยวกับเรา" },
  { to: "/products", label: "สินค้า" },
  { to: "/promotions", label: "โปรโมชั่น" },
  { to: "/peoples-solar", label: "โซลาร์ภาคประชาชน" },
  { to: "/atmoce-bom", label: "คำนวณ BOM ATMOCE" },
  { to: "/training", label: "อบรมและกิจกรรม" },
  { to: "/portfolio", label: "ผลงาน" },
  { to: "/claims", label: "แจ้งเคลม" },
  { to: "/contact", label: "ติดต่อเรา" },
  { to: "/team", label: "ทีมงาน", hidden: true },
];

const builtinId = (to: string) => `page:${to}`;

/** Menu items as saved, plus any built-in page the saved list does not have yet (added hidden-state as default). */
export function navItems(s: SiteSettings): NavItem[] {
  const saved = s.nav?.items ?? [];
  const have = new Set(saved.filter((x) => x.kind === "page").map((x) => x.to));
  const missing = BUILTIN_PAGES.filter((b) => !have.has(b.to)).map<NavItem>((b) => ({ id: builtinId(b.to), kind: "page", to: b.to, label: b.label, hidden: b.hidden }));
  if (!saved.length) return missing;
  return [...saved, ...missing];
}

/** Items shown in the public menu. Pages added by Admin whose page was deleted are skipped. */
export function visibleNav(s: SiteSettings): NavItem[] {
  const slugs = new Set((s.custom_pages?.list ?? []).map((p) => `/${p.slug}`));
  return navItems(s).filter((n) => !n.hidden && n.label.trim() && (n.kind !== "custom" || slugs.has(n.to)));
}

export const isExternal = (to: string) => /^[a-z][a-z0-9+.-]*:/i.test(to);

/** "www.x.com" → "https://www.x.com"; keeps /paths, mailto:, tel: and full URLs. */
export function linkHref(raw: string): string {
  const h = raw.trim();
  if (!h || h.startsWith("/") || h.startsWith("#") || isExternal(h)) return h;
  return `https://${h}`;
}

export function findCustomPage(s: SiteSettings, slug: string): CustomPage | undefined {
  return (s.custom_pages?.list ?? []).find((p) => p.slug === slug);
}
