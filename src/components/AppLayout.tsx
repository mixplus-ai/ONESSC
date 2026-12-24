import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { ROLE_LABEL } from "../lib/types";
import { AcademicIcon, BarcodeIcon, BoxIcon, BuildingIcon, CartIcon, ChartIcon, EditIcon, FileIcon, GiftIcon, HomeIcon, ImageIcon, InboxIcon, KeyIcon, LogIcon, LogoutIcon, MailIcon, MegaphoneIcon, MenuIcon, ShieldIcon, StarIcon, TableIcon, TagIcon, UserIcon, UsersIcon, WarehouseIcon, WrenchIcon, XIcon, TruckIcon, LayoutIcon, SearchIcon, ClipboardIcon, BookIcon, SunIcon } from "./icons";
import { useCart } from "../lib/cart";
import { Logo } from "./PublicLayout";
import { Alert, Loading, cx } from "./ui";
import { Avatar } from "./Avatar";
import { MobileTabBar } from "./MobileTabBar";
import { RankBadge } from "./catalog";
import { useMyRank } from "../lib/catalog";

interface Item {
  to: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  show: boolean;
  end?: boolean;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading, profile } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (profile && !profile.is_active)
    return (
      <div className="container-x py-20"><Alert>บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Alert></div>
    );
  return <>{children}</>;
}

/** Hides a page from users that lack the role/permission (RLS still enforces it server-side). */
export function Gate({ allow, children }: { allow: boolean; children: ReactNode }) {
  const { profile } = useAuth();
  if (!profile) return <Loading />;
  if (!allow) return <Alert tone="amber">คุณไม่มีสิทธิ์เข้าถึงหน้านี้ หากต้องการใช้งานกรุณาติดต่อ Admin</Alert>;
  return <>{children}</>;
}

export default function AppLayout() {
  const { profile, isAdmin, can, signOut } = useAuth();
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  // work menus fold by group: by default only the groups used most recently stay open (last use remembered per
  // browser); a click on a group title opens/folds it for this visit; the group holding the current page is always open
  const [recent, setRecent] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem("navRecent") ?? "{}"); } catch { return {}; }
  });
  const [folds, setFolds] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(sessionStorage.getItem("navFolds") ?? "{}"); } catch { return {}; }
  });
  const saveFolds = (n: Record<string, boolean>) => {
    try { sessionStorage.setItem("navFolds", JSON.stringify(n)); } catch { /* private mode */ }
    return n;
  };
  const toggleFold = (title: string, open: boolean) => setFolds((f) => saveFolds({ ...f, [title]: open }));
  useEffect(() => {
    setOpen(false);
  }, [loc.pathname]);
  // stock: loans/withdrawals past their return date + drafts waiting for approval
  const stockOk = can("stock.view") || can("stock.docs") || can("stock.post");
  const [stockAlert, setStockAlert] = useState(0);
  useEffect(() => {
    if (!stockOk) return;
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    Promise.all([
      supabase.from("serials").select("sn_key", { count: "exact", head: true }).in("status", ["borrowed", "withdrawn"]).lt("due_date", today),
      can("stock.post") ? supabase.from("stock_docs").select("id", { count: "exact", head: true }).eq("status", "draft") : Promise.resolve({ count: 0 }),
    ]).then(([a, b]) => setStockAlert((a.count ?? 0) + (b.count ?? 0)));
  }, [stockOk, loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // PDPA: open data-subject requests (30-day deadline) for the DPO
  const [pdpaOpen, setPdpaOpen] = useState(0);
  useEffect(() => {
    if (!can("pdpa")) return;
    supabase.from("account_requests").select("id", { count: "exact", head: true }).in("status", ["pending", "in_progress"])
      .then(({ count }) => setPdpaOpen(count ?? 0));
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const isCustomer = profile?.role === "user";
  const mine: Item[] = [
        { to: "/app/cart", label: count ? `ตะกร้า (${count})` : "ตะกร้า", icon: CartIcon, show: true },
        { to: "/atmoce-bom", label: "คำนวณ BOM ATMOCE", icon: SunIcon, show: true },
        { to: "/app/requests", label: "คำขอของฉัน", icon: FileIcon, show: true },
        { to: "/app/training", label: "การอบรมของฉัน", icon: AcademicIcon, show: true },
        { to: "/app/claims", label: "งานเคลมของฉัน", icon: WrenchIcon, show: true },
        { to: "/app/warranty", label: "ตรวจสอบประกัน", icon: ShieldIcon, show: true },
        { to: "/app/points", label: "แต้มและของรางวัล", icon: GiftIcon, show: true },
        { to: "/app/tor-projects", label: "ลงทะเบียนโครงการ", icon: ClipboardIcon, show: true },
        { to: "/app/tor", label: "ลงทะเบียนขอเอกสารรับรองโครงการ", icon: ClipboardIcon, show: true },
  ];
  // TOR back office: Sales sees Project Lookup only; Admin / Approver see the work menus
  const torAdmin = can("tor.admin");
  const torApprove = can("tor.approve");
  const torAny = torAdmin || torApprove;
  // Staff/Admin: their own customer pages fold into a collapsible "ของฉัน" group so work menus come first
  const groups: { title?: string; items: Item[]; fold?: boolean }[] = ([
    {
      items: [
        { to: "/app", label: "แดชบอร์ด", icon: HomeIcon, show: true, end: true },
        { to: "/app/profile", label: "ข้อมูลส่วนตัว", icon: UserIcon, show: true },
        ...(isCustomer ? mine : []),
      ],
    },
    {
      // งานขาย: everything a salesperson does with customers
      title: "งานขาย",
      items: [
        { to: "/app/admin/requests", label: "ใบเสนอราคาและการจอง", icon: InboxIcon, show: can("requests") || can("requests.all") },
        { to: "/app/admin/customers", label: "ลูกค้า", icon: UserIcon, show: can("companies") },
        { to: "/app/admin/companies", label: "บริษัทลูกค้า", icon: BuildingIcon, show: can("companies") },
        { to: "/app/admin/pricing", label: "ราคาตาม Rank / บริษัท", icon: TagIcon, show: can("pricing") },
        { to: "/app/admin/messages", label: "ข้อความติดต่อ", icon: MailIcon, show: can("contact_messages") },
      ],
    },
    {
      title: "สินค้าและโปรโมชั่น",
      items: [
        { to: "/app/admin/products", label: "สินค้า", icon: BoxIcon, show: can("products") },
        { to: "/app/admin/products-grid", label: "แก้สินค้าแบบตาราง", icon: TableIcon, show: can("products") || can("products.bulk") || can("products.bulk_price") },
        { to: "/app/admin/promotions", label: "โปรโมชั่นและแพ็กเกจ", icon: MegaphoneIcon, show: can("products") },
      ],
    },
    {
      title: "คลังสินค้าและจัดส่ง",
      items: [
        { to: "/app/admin/stock", label: "สต๊อกสินค้า", icon: WarehouseIcon, show: can("stock.view") },
        { to: "/app/admin/stock-docs", label: stockAlert ? `เอกสารคลังและ SN (${stockAlert})` : "เอกสารคลังและ SN", icon: BarcodeIcon, show: can("stock.view") || can("stock.docs") || can("stock.post") || can("stock.check") || can("stock.count") },
        { to: "/app/admin/deliveries", label: "ตารางส่งสินค้า", icon: TruckIcon, show: can("deliveries.view") || can("deliveries.manage") },
      ],
    },
    {
      title: "งานบริการ",
      items: [{ to: "/app/admin/claims", label: "งานบริการและเคลม", icon: WrenchIcon, show: can("claims.view") || can("claims") }],
    },
    {
      title: "อบรมและแต้ม",
      items: [
        { to: "/app/admin/training", label: "อบรมและกิจกรรม", icon: AcademicIcon, show: can("training.view") || can("courses") },
        { to: "/app/admin/company-points", label: "แต้มบริษัท", icon: StarIcon, show: can("company_points") },
        { to: "/app/admin/points", label: "แต้มส่วนตัวและของรางวัล", icon: GiftIcon, show: can("rewards") },
      ],
    },
    {
      // TOR: 1) projects customers registered (Sales: own customers, Admin: all)  2) certificate-document requests (cards inside switch the views)
      title: "TOR",
      items: [
        { to: "/app/admin/tor-projects", label: "ลงทะเบียนโครงการ", icon: ClipboardIcon, show: torAny || can("tor.lookup") },
        { to: "/app/admin/tor", label: "ลงทะเบียนขอเอกสารรับรองโครงการ", icon: ClipboardIcon, show: torAny || can("tor.lookup") || can("tor.settings") },
        // 3) TOR-only document library: Datasheets / certificates uploaded once, customers pick them in their request
        { to: "/app/admin/tor-library", label: "คลังเอกสาร TOR", icon: BookIcon, show: can("tor.admin") },
      ],
    },
    {
      title: "หน้าเว็บ",
      items: [
        { to: "/app/admin/site-pages", label: "สร้างหน้าเว็บ (Editor ลากวาง)", icon: LayoutIcon, show: can("web.edit") || can("web.pages") },
        { to: "/app/admin/content", label: "เนื้อหาเว็บและโฆษณา", icon: EditIcon, show: can("site_content") },
        { to: "/app/admin/seo", label: "SEO & AI Visibility", icon: SearchIcon, show: can("seo") || can("seo.publish") },
        { to: "/app/admin/portfolio", label: "ผลงาน", icon: ImageIcon, show: can("site_content") },
        { to: "/app/admin/team", label: "ทีมงาน", icon: UsersIcon, show: can("site_content") },
      ],
    },
    {
      title: "ผู้ดูแลระบบ",
      items: [
        { to: "/app/admin/users", label: "ผู้ใช้และสิทธิ์", icon: KeyIcon, show: isAdmin },
        { to: "/app/admin/reports", label: "รายงานและส่งออก", icon: ChartIcon, show: can("reports") },
        { to: "/app/admin/logs", label: "Log การใช้งาน", icon: LogIcon, show: isAdmin },
        { to: "/app/admin/pdpa", label: pdpaOpen ? `PDPA ข้อมูลส่วนบุคคล (${pdpaOpen})` : "PDPA ข้อมูลส่วนบุคคล", icon: ShieldIcon, show: can("pdpa") },
      ],
    },
    ...(isCustomer ? [] : [{ title: "ของฉัน (ในฐานะลูกค้า)", items: mine, fold: true }]),
  ] as { title?: string; items: Item[]; fold?: boolean }[]).map((g) => ({ ...g, fold: g.fold ?? Boolean(g.title) }));

  // which group holds the current page → remember when it was last used
  const hereOf = (g: { items: Item[] }) => g.items.some((it) => it.show && (it.end ? loc.pathname === it.to : loc.pathname.startsWith(it.to)));
  const hereTitle = groups.find((g) => g.fold && hereOf(g))?.title;
  useEffect(() => {
    if (!hereTitle) return;
    setRecent((r) => {
      const n = { ...r, [hereTitle]: Date.now() };
      try { localStorage.setItem("navRecent", JSON.stringify(n)); } catch { /* private mode */ }
      return n;
    });
  }, [hereTitle]);
  // the 3 groups used most recently (within 30 days) open by default; the rest start folded
  const RECENT_OPEN = 3;
  const recentOpen = new Set(
    Object.entries(recent).filter(([, t]) => Date.now() - t < 30 * 864e5).sort((a, b) => b[1] - a[1]).slice(0, RECENT_OPEN).map(([t]) => t),
  );
  const foldable = groups.filter((g) => g.fold && g.items.some((it) => it.show));
  const openOf = (g: { title?: string; fold?: boolean; items: Item[] }) =>
    !g.fold || hereOf(g) || (folds[g.title!] ?? recentOpen.has(g.title!));
  const anyOpen = foldable.some((g) => !hereOf(g) && openOf(g));
  const setAll = (open: boolean) => setFolds(saveFolds(Object.fromEntries(foldable.map((g) => [g.title!, open]))));

  const nav = (
    <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4" aria-label="เมนูหลังบ้าน">
      {foldable.length > 2 && (
        <div className="-mb-2 flex justify-end px-3">
          <button type="button" onClick={() => setAll(!anyOpen)} className="text-[11px] text-navy-200/70 underline-offset-2 hover:text-white hover:underline">
            {anyOpen ? "ย่อทั้งหมด" : "ขยายทั้งหมด"}
          </button>
        </div>
      )}
      {groups.map((g, i) => {
        const items = g.items.filter((it) => it.show);
        if (!items.length) return null;
        const isOpen = openOf(g);
        return (
          <div key={i}>
            {g.fold && (
              <button type="button" onClick={() => toggleFold(g.title!, isOpen)} aria-expanded={isOpen} className={cx("flex w-full items-center justify-between rounded-md px-3 py-1.5 text-xs font-semibold tracking-wide hover:bg-white/5 hover:text-white", isOpen ? "mb-1 text-navy-200/80" : "text-navy-200/60")}>
                {g.title}
                <span className="flex items-center gap-2">
                  {!isOpen && <span className="rounded-full bg-white/10 px-1.5 font-normal text-navy-200/80">{items.length}</span>}
                  <span className={cx("text-sm transition", !isOpen && "-rotate-90")}>▾</span>
                </span>
              </button>
            )}
            {isOpen && <div className="grid gap-1">
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cx(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                      isActive ? "bg-white/10 text-white" : "text-navy-100 hover:bg-white/5 hover:text-white",
                    )
                  }
                >
                  <Icon className="h-5 w-5" />
                  {label}
                </NavLink>
              ))}
            </div>}
          </div>
        );
      })}
    </nav>
  );

  const rank = useMyRank();
  const userBox = (
    <div className="border-t border-white/10 p-4">
      <Link to="/app/profile" className="flex items-center gap-3">
        <Avatar url={profile?.avatar_url} name={profile?.full_name || profile?.email} className="h-10 w-10 text-sm" />
        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-1.5"><span className="truncate text-sm font-semibold text-white">{profile?.full_name || profile?.email}</span><RankBadge rank={rank} size="xs" /></span>
          <span className="block truncate text-xs text-navy-200">{profile && (profile.role === "user" ? (profile.company_name || "ลูกค้า") : ROLE_LABEL[profile.role])} · {profile?.email}</span>
        </span>
      </Link>
      <button onClick={signOut} className="mt-3 inline-flex items-center gap-2 text-sm text-navy-100 hover:text-white">
        <LogoutIcon className="h-4 w-4" /> ออกจากระบบ
      </button>
    </div>
  );

  return (
    <RequireAuth>
      <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr]">
        <aside className="hidden bg-navy-900 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
          <div className="p-4"><Logo light /></div>
          {nav}
          {userBox}
        </aside>
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-navy-900 px-4 lg:hidden">
          <Logo light />
          {/* customers use the bottom tab bar + the account hub on the dashboard instead of a second menu */}
          {!isCustomer && <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-white" aria-label="เปิดเมนู"><MenuIcon /></button>}
        </div>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-navy-900">
              <div className="flex items-center justify-between p-4">
                <Logo light />
                <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-white" aria-label="ปิดเมนู"><XIcon /></button>
              </div>
              {nav}
              {userBox}
            </aside>
          </div>
        )}
        <main className={cx("min-w-0 px-4 py-6 sm:px-8 sm:py-8", isCustomer && "pb-24 lg:pb-8")}>
          <div className="mx-auto w-full"><Outlet /></div>
        </main>
        {isCustomer && <MobileTabBar />}
      </div>
    </RequireAuth>
  );
}
