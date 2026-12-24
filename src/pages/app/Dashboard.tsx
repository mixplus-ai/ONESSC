import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AcademicIcon, ArrowRightIcon, BoxIcon, BuildingIcon, CartIcon, ClipboardIcon, FileIcon, GiftIcon, InboxIcon, LogoutIcon, UserIcon, UsersIcon, WrenchIcon, SunIcon } from "../../components/icons";
import { useCart } from "../../lib/cart";
import { ContactSalesNote, RankBadge, RankCard } from "../../components/catalog";
import { useMyRank } from "../../lib/catalog";
import { Alert, Badge, Card, PageTitle } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { COMPANY_STATUS_LABEL, ROLE_LABEL, type Company } from "../../lib/types";
import { formatPoints, formatThaiDate, todayBkk, type TrainingStatus } from "../../lib/training";
import { CLAIM_STATUS, type ClaimStatus } from "../../lib/claims";

interface Update { key: string; to: string; tone: "navy" | "amber" | "green"; title: string; text: string }

/** "What's new for me": open claims with their step, answered quotes, the next training. Hidden when there is nothing. */
function MyUpdates() {
  const { session } = useAuth();
  const uid = session?.user.id;
  const [items, setItems] = useState<Update[] | null>(null);
  useEffect(() => {
    if (!uid) return;
    Promise.all([
      supabase.rpc("my_claims").then(({ data }) => (data ?? []) as { id: string; claim_no: string; status: ClaimStatus; model: string | null; returned_at: string | null; ship_status: string | null; ship_fee: number | null }[]),
      supabase.from("quote_requests").select("id, status, created_at").eq("user_id", uid).eq("status", "quoted").then(({ data }) => data ?? []),
      supabase.from("training_registrations").select("id, status, course_sessions!inner(title, starts_on)").eq("user_id", uid).eq("status", "registered")
        .gte("course_sessions.starts_on", todayBkk()).then(({ data }) => (data ?? []) as unknown as { id: string; course_sessions: { title: string | null; starts_on: string } }[]),
    ]).then(([claims, quotes, regs]) => {
      const out: Update[] = [];
      claims.filter((c) => c.ship_status === "unpaid" || c.ship_status === "rejected").forEach((c) => out.push({ key: `s${c.id}`, to: "/app/claims", tone: "amber",
        title: `ค้างชำระค่าส่ง เคลม ${c.claim_no}${c.ship_fee != null ? ` · ${Number(c.ship_fee).toLocaleString("th-TH")} บาท` : ""}`,
        text: c.ship_status === "rejected" ? "สลิปไม่ถูกต้อง กรุณาแนบสลิปใหม่" : "โอนค่าจัดส่งแล้วแนบสลิปในหน้าเคลม" }));
      claims.filter((c) => c.status === "done").forEach((c) => out.push({ key: c.id, to: "/app/claims", tone: "amber", title: `เคลม ${c.claim_no}: รอส่งของคืน`, text: "ดำเนินการเสร็จแล้ว กรุณาส่งสินค้าตัวเก่ากลับ และยืนยัน SN ในหน้าเคลม" }));
      claims.filter((c) => ["submitted", "in_progress", "returned"].includes(c.status)).slice(0, 3).forEach((c) =>
        out.push({ key: c.id, to: "/app/claims", tone: "navy", title: `เคลม ${c.claim_no}: ${CLAIM_STATUS[c.status].label}`, text: `ขั้นที่ ${CLAIM_STATUS[c.status].step} จาก 3${c.model ? ` · ${c.model}` : ""}` }));
      if (quotes.length) out.push({ key: "q", to: "/app/requests", tone: "green", title: `ได้รับใบเสนอราคาแล้ว ${quotes.length} รายการ`, text: "เปิดดูราคาและแจ้งผลกับทีมขาย" });
      const next = regs.map((r) => r.course_sessions).sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
      if (next) out.push({ key: "t", to: "/app/training", tone: "navy", title: `อบรมครั้งถัดไป ${formatThaiDate(next.starts_on)}`, text: next.title ?? "ดูรายละเอียดและเช็กอินในหน้าการอบรม" });
      setItems(out);
    });
  }, [uid]);
  if (!items?.length) return null;
  const dot = { navy: "bg-navy-600", amber: "bg-amber-500", green: "bg-emerald-500" };
  return (
    <Card className="!p-0">
      <p className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-navy-900">อัปเดตของฉัน</p>
      <ul className="divide-y divide-slate-100">
        {items.map((u) => (
          <li key={u.key}>
            <Link to={u.to} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dot[u.tone]}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-navy-900">{u.title}</span>
                <span className="block truncate text-xs text-slate-500">{u.text}</span>
              </span>
              <ArrowRightIcon className="h-4 w-4 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Stat({ label, value, to, icon: Icon }: { label: string; value: number | string; to?: string; icon: typeof UsersIcon }) {
  const body = (
    <Card className="flex items-center gap-4 transition hover:ring-navy-200">
      <span className="grid h-12 w-12 place-items-center rounded-xl bg-navy-50 text-navy-700"><Icon className="h-6 w-6" /></span>
      <div>
        <p className="text-2xl font-bold text-navy-900">{value}</p>
        <p className="text-sm text-slate-500">{label}</p>
      </div>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

/** Mobile "บัญชี" tab: every customer page in one list, so the app needs no second (hamburger) menu. */
function AccountHub() {
  const { signOut } = useAuth();
  const { count } = useCart();
  const items = [
    { to: "/app/cart", label: "ตะกร้า", icon: CartIcon, badge: count || undefined },
    { to: "/atmoce-bom", label: "คำนวณ BOM/BOQ ATMOCE", icon: SunIcon },
    { to: "/app/requests", label: "ใบเสนอราคา/จอง", icon: FileIcon },
    { to: "/app/training", label: "การอบรมของฉัน", icon: AcademicIcon },
    { to: "/app/claims", label: "งานเคลมของฉัน", icon: WrenchIcon },
    { to: "/app/points", label: "แต้มและของรางวัล", icon: GiftIcon },
    { to: "/app/tor-projects", label: "ลงทะเบียนโครงการ", icon: ClipboardIcon },
    { to: "/app/tor", label: "ลงทะเบียนขอเอกสารรับรองโครงการ", icon: ClipboardIcon },
    { to: "/app/profile", label: "ข้อมูลส่วนตัวและบริษัท", icon: UserIcon },
  ];
  return (
    <Card className="!p-0 lg:hidden">
      <ul className="divide-y divide-slate-100">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-navy-900 active:bg-slate-50">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-navy-50 text-navy-700"><Icon className="h-5 w-5" /></span>
              <span className="flex-1">{label}</span>
              {badge != null && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sun-500 px-1.5 text-[11px] font-bold text-navy-950">{badge}</span>}
              <ArrowRightIcon className="h-4 w-4 text-slate-400" />
            </Link>
          </li>
        ))}
        <li>
          <button type="button" onClick={signOut} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-red-600 active:bg-red-50">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-red-50"><LogoutIcon className="h-5 w-5" /></span>
            ออกจากระบบ
          </button>
        </li>
      </ul>
    </Card>
  );
}

function UserDashboard() {
  const { profile } = useAuth();
  const rank = useMyRank();
  const [company, setCompany] = useState<Company | null>(null);
  const [training, setTraining] = useState<TrainingStatus | null>(null);
  const [claims, setClaims] = useState<{ open: number; toReturn: number } | null>(null);
  useEffect(() => {
    supabase.rpc("my_training_status").then(({ data }) => setTraining(data as TrainingStatus));
    supabase.rpc("my_claims").then(({ data }) => {
      const list = (data ?? []) as { status: string }[];
      setClaims({ open: list.filter((c) => !["closed", "rejected"].includes(c.status)).length, toReturn: list.filter((c) => c.status === "done").length });
    });
  }, []);
  useEffect(() => {
    if (profile?.company_id && profile.company_status === "approved")
      supabase.from("companies").select("*").eq("id", profile.company_id).maybeSingle().then(({ data }) => setCompany(data as Company));
  }, [profile?.company_id, profile?.company_status]);
  if (!profile) return null;
  const tone = { none: "slate", pending: "amber", approved: "green", rejected: "red" } as const;

  return (
    <div className="space-y-6">
      <MyUpdates />
      <AccountHub />
      {!profile.tax_id && (
        <Alert tone="navy">
          กรอกเลขผู้เสียภาษีและชื่อบริษัทใน <Link to="/app/profile" className="font-semibold underline">ข้อมูลส่วนตัว</Link> เพื่อดูราคาเฉพาะบริษัทและแต้มบริษัท
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <p className="text-sm text-slate-500">บัญชีของฉัน</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-navy-900">{profile.full_name || "-"}<RankBadge rank={rank} /></p>
          <p className="text-sm text-slate-600">{profile.email}</p>
          {profile.phone && <p className="text-sm text-slate-600">{profile.phone}</p>}
          <RankCard rank={rank} className="mt-3" />
          <ContactSalesNote className="mt-3" />
          <Link to="/app/profile" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700 hover:underline">แก้ไขโปรไฟล์ <ArrowRightIcon className="h-4 w-4" /></Link>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">บริษัทที่สังกัด</p>
            <Badge tone={tone[profile.company_status]}>{COMPANY_STATUS_LABEL[profile.company_status]}</Badge>
          </div>
          <p className="mt-1 text-lg font-semibold text-navy-900">{company?.name ?? profile.company_name ?? "-"}</p>
          {profile.tax_id && <p className="text-sm text-slate-600">เลขผู้เสียภาษี {profile.tax_id}</p>}
          {profile.company_status === "pending" && <p className="mt-2 text-xs text-slate-500">ทีมงานกำลังตรวจสอบ เมื่ออนุมัติแล้วจะเห็นราคาและแต้มของบริษัท</p>}
          {profile.company_status === "rejected" && <p className="mt-2 text-xs text-red-600">ไม่ผ่านการตรวจสอบ กรุณาตรวจเลขผู้เสียภาษีหรือติดต่อเซลล์</p>}
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Link to="/app/requests">
          <Card className="h-full transition hover:ring-navy-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun-500/15 text-sun-600"><BoxIcon /></span>
            <h3 className="mt-4 font-semibold text-navy-900">ใบเสนอราคา/จอง</h3>
            <p className="mt-1 text-sm text-slate-500">ติดตามคำขอใบเสนอราคาและสถานะการจองสินค้าของคุณ</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">ดูรายการ <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>
        <Link to="/app/training">
          <Card className="h-full transition hover:ring-navy-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun-500/15 text-sun-600"><AcademicIcon /></span>
            <h3 className="mt-4 font-semibold text-navy-900">การอบรมของฉัน</h3>
            <p className="mt-1 text-sm text-slate-500">{training?.active_bookings != null ? `จองไว้ ${training.active_bookings} รอบ · ` : ""}ประวัติอบรม ใบประกาศ และเช็กอิน</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">ดูการอบรม <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>
        <Link to="/app/points">
          <Card className="h-full transition hover:ring-navy-200">
            <p className="text-sm text-slate-500">แต้มส่วนตัว</p>
            <p className="text-3xl font-bold text-emerald-700">{formatPoints(training?.personal_points ?? 0)}</p>
            <p className="mt-2 text-sm text-slate-500">แต้มบริษัท</p>
            <p className="text-xl font-bold text-navy-900">{training?.company_points != null ? formatPoints(training.company_points) : "ยังไม่ผูกบริษัท"}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">แลกของรางวัล <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>
        <Link to="/app/claims">
          <Card className="h-full transition hover:ring-navy-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun-500/15 text-sun-600"><WrenchIcon /></span>
            <h3 className="mt-4 font-semibold text-navy-900">สถานะเคลมของฉัน</h3>
            <p className="mt-1 text-sm text-slate-500">{claims ? (claims.open ? `เคลมที่กำลังดำเนินการ ${claims.open} รายการ${claims.toReturn ? ` · รอส่งของคืน ${claims.toReturn}` : ""}` : "ไม่มีเคลมค้าง") : "แจ้งเคลมและติดตาม 3 ขั้นตอน"}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">ดู / แจ้งเคลม <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>
      </div>
    </div>
  );
}

function StaffDashboard() {
  const { isAdmin, can } = useAuth();
  const claimsOk = can("claims.view") || can("claims");
  const trainingOk = can("training.view") || can("courses");
  const stockOk = can("stock.view") || can("stock.docs") || can("stock.post");
  const [stats, setStats] = useState({ pending: 0, messages: 0, users: 0, staff: 0, companies: 0, quotes: 0, reservations: 0, coupons: 0, slips: 0, sessions: 0, claimsNew: 0, claimsOpen: 0, overdue: 0, drafts: 0, shipSlips: 0 });
  useEffect(() => {
    const count = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
    Promise.all([
      count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("company_status", "pending")),
      can("contact_messages") ? count(supabase.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "new")) : Promise.resolve(0),
      count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "user")),
      count(supabase.from("profiles").select("id", { count: "exact", head: true }).in("role", ["staff", "admin"])),
      count(supabase.from("companies").select("id", { count: "exact", head: true })),
      count(supabase.from("quote_requests").select("id", { count: "exact", head: true }).in("status", ["new", "in_progress"])),
      count(supabase.from("reservations").select("id", { count: "exact", head: true }).in("status", ["pending", "confirmed"]).gt("expires_at", new Date().toISOString())),
      count(supabase.from("redemptions").select("id", { count: "exact", head: true }).eq("wallet", "personal").eq("status", "issued")),
      count(supabase.from("training_registrations").select("id", { count: "exact", head: true }).eq("pay_status", "pending").eq("status", "registered")),
      count(supabase.from("course_sessions").select("id", { count: "exact", head: true }).eq("is_archived", false).neq("status", "cancelled").gte("starts_on", todayBkk())),
      count(supabase.from("claims").select("id", { count: "exact", head: true }).eq("source", "customer").eq("status", "submitted")),
      count(supabase.from("claims").select("id", { count: "exact", head: true }).eq("source", "customer").in("status", ["in_progress", "done", "returned"])),
      stockOk ? count(supabase.from("serials").select("sn_key", { count: "exact", head: true }).in("status", ["borrowed", "withdrawn"]).lt("due_date", todayBkk())) : Promise.resolve(0),
      stockOk ? count(supabase.from("stock_docs").select("id", { count: "exact", head: true }).eq("status", "draft")) : Promise.resolve(0),
      claimsOk ? count(supabase.from("claims").select("id", { count: "exact", head: true }).eq("ship_status", "slip")) : Promise.resolve(0),
    ]).then(([pending, messages, users, staff, companies, quotes, reservations, coupons, slips, sessions, claimsNew, claimsOpen, overdue, drafts, shipSlips]) =>
      setStats({ pending, messages, users, staff, companies, quotes, reservations, coupons, slips, sessions, claimsNew, claimsOpen, overdue, drafts, shipSlips }));
  }, [can, claimsOk, stockOk]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {claimsOk && <Stat label="เคลมใหม่รอรับเรื่อง" value={stats.claimsNew} to="/app/admin/claims?tab=queue" icon={WrenchIcon} />}
        {claimsOk && <Stat label="เคลมค้าง (กำลังดำเนินการ)" value={stats.claimsOpen} to="/app/admin/claims?tab=queue" icon={WrenchIcon} />}
        {claimsOk && stats.shipSlips > 0 && <Stat label="สลิปค่าส่งเคลมรอตรวจ" value={stats.shipSlips} to="/app/admin/claims?tab=queue" icon={InboxIcon} />}
        {stockOk && <Stat label="ของยืม/เบิก เลยกำหนดคืน" value={stats.overdue} to="/app/admin/stock-docs?tab=out" icon={BoxIcon} />}
        {stockOk && <Stat label="เอกสารคลังรอยืนยัน" value={stats.drafts} to="/app/admin/stock-docs?tab=docs" icon={InboxIcon} />}
        {can("requests") && <Stat label="คำขอใบเสนอราคาที่เปิดอยู่" value={stats.quotes} to="/app/admin/requests?tab=quotes" icon={InboxIcon} />}
        {can("requests") && <Stat label="การจองที่รอดำเนินการ" value={stats.reservations} to="/app/admin/requests?tab=reservations" icon={BoxIcon} />}
        {can("companies") && <Stat label="รออนุมัติผูกบริษัท" value={stats.pending} to="/app/admin/companies" icon={BuildingIcon} />}
        {trainingOk && <Stat label="รอบอบรมที่จะถึง" value={stats.sessions} to="/app/admin/training" icon={AcademicIcon} />}
        {trainingOk && <Stat label="สลิปค่าอบรมรอตรวจ" value={stats.slips} to="/app/admin/training" icon={InboxIcon} />}
        {can("rewards") && <Stat label="คูปองที่ยังไม่ได้ใช้" value={stats.coupons} to="/app/admin/points?tab=coupons" icon={InboxIcon} />}
        {can("contact_messages") && <Stat label="ข้อความใหม่" value={stats.messages} to="/app/admin/messages" icon={InboxIcon} />}
        <Stat label="ลูกค้า (User)" value={stats.users} to={isAdmin ? "/app/admin/users" : undefined} icon={UsersIcon} />
        <Stat label="บริษัทลูกค้า" value={stats.companies} to={can("companies") ? "/app/admin/companies" : undefined} icon={BuildingIcon} />
        {isAdmin && <Stat label="Staff / Admin" value={stats.staff} to="/app/admin/users" icon={UsersIcon} />}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {can("company_points") && <Link to="/app/admin/company-points">
          <Card className="h-full transition hover:ring-navy-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun-500/15 text-sun-600"><AcademicIcon /></span>
            <h3 className="mt-4 font-semibold text-navy-900">เพิ่มแต้มบริษัท</h3>
            <p className="mt-1 text-sm text-slate-500">บันทึกยอดซื้อ ระบบคำนวณแต้มตามกติกาที่ Admin ตั้ง และตัดแต้มเป็นส่วนลด</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">เปิด <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>}
        {claimsOk && <Link to="/app/admin/claims?tab=board">
          <Card className="h-full transition hover:ring-navy-200">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-sun-500/15 text-sun-600"><WrenchIcon /></span>
            <h3 className="mt-4 font-semibold text-navy-900">ผัง 5 ขั้นตอนงานเคลม</h3>
            <p className="mt-1 text-sm text-slate-500">ติดตามทุกหน่วยสินค้า เลขที่เบิก SN และรายงานตรวจสอบ</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy-700">เปิด <ArrowRightIcon className="h-4 w-4" /></span>
          </Card>
        </Link>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { profile, isStaff } = useAuth();
  if (!profile) return null;
  return (
    <>
      <PageTitle title={`สวัสดี ${profile.full_name?.split(" ")[0] ?? ""}`} subtitle={profile.role === "user" ? ["ลูกค้า", profile.company_name].filter(Boolean).join(" · ") : `บทบาท: ${ROLE_LABEL[profile.role]}`} />
      {isStaff ? <StaffDashboard /> : <UserDashboard />}
    </>
  );
}
