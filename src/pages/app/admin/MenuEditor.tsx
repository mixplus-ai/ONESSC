// เนื้อหาเว็บ → เมนูและหน้าเว็บ: hide, reorder and rename menu items, and add pages or links.
// Saved with the rest of the page by "บันทึกทั้งหมด" (site_settings.nav + site_settings.custom_pages).
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Field, Input, Modal, Select, cx } from "../../../components/ui";
import { newSection, uid } from "../../../lib/homeSections";
import { BUILTIN_PAGES, navItems } from "../../../lib/nav";
import { RESERVED, SLUG_RE, slugify } from "../../../lib/site/api";
import { supabase, supabaseConfigured } from "../../../lib/supabase";
import type { CustomPage, NavItem, SiteSettings } from "../../../lib/types";
import { HomeBuilder } from "./HomeBuilder";

type AddKind = "custom" | "editor" | "link";
interface AddForm { kind: AddKind; label: string; slug: string; to: string; new_tab: boolean }
const blankAdd: AddForm = { kind: "custom", label: "", slug: "", to: "", new_tab: false };

const KIND_BADGE: Record<NavItem["kind"], { label: string; tone: "slate" | "green" | "amber" }> = {
  page: { label: "หน้าหลักของเว็บ", tone: "slate" },
  custom: { label: "หน้าที่เพิ่มเอง", tone: "green" },
  link: { label: "ลิงก์", tone: "amber" },
};

function IconBtn({ label, onClick, disabled, children, danger }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode; danger?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}
      className={cx("grid h-8 w-8 place-items-center rounded-lg text-sm disabled:opacity-25", danger ? "text-slate-400 hover:bg-red-50 hover:text-red-600" : "text-navy-700 hover:bg-slate-100")}>
      {children}
    </button>
  );
}

export function MenuEditor({ s, update }: { s: SiteSettings; update: (fn: (prev: SiteSettings) => SiteSettings) => void }) {
  const items = navItems(s);
  const pages = s.custom_pages.list;
  const [adding, setAdding] = useState<AddForm | null>(null);
  const [addErr, setAddErr] = useState("");
  const [editing, setEditing] = useState<string | null>(null); // custom page id
  const [editorPages, setEditorPages] = useState<{ slug: string; title: string }[]>([]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    supabase.from("site_published_pages").select("slug, title").order("title").then(({ data }) => setEditorPages(data ?? []));
  }, []);

  const setItems = (next: NavItem[]) => update((prev) => ({ ...prev, nav: { items: next } }));
  const patch = (id: string, p: Partial<NavItem>) => setItems(items.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };
  const setPages = (fn: (list: CustomPage[]) => CustomPage[]) => update((prev) => ({ ...prev, custom_pages: { list: fn(prev.custom_pages.list) } }));
  const pageOf = (n: NavItem) => (n.kind === "custom" ? pages.find((p) => `/${p.slug}` === n.to) : undefined);

  const remove = (n: NavItem) => {
    const page = pageOf(n);
    if (!confirm(page ? `ลบหน้า “${n.label}” พร้อมเนื้อหาทั้งหมด? (มีผลเมื่อกดบันทึก)` : `ลบ “${n.label}” ออกจากเมนู? (มีผลเมื่อกดบันทึก)`)) return;
    update((prev) => ({
      ...prev,
      nav: { items: navItems(prev).filter((x) => x.id !== n.id) },
      custom_pages: { list: page ? prev.custom_pages.list.filter((p) => p.id !== page.id) : prev.custom_pages.list },
    }));
  };

  function slugError(slug: string, selfId?: string): string {
    if (!slug) return "ใส่ลิงก์ของหน้า";
    if (!SLUG_RE.test(slug)) return "ลิงก์ใช้ได้เฉพาะ a-z 0-9 และขีด - เช่น solar-rooftop";
    if (RESERVED.includes(slug.split("/")[0])) return "ลิงก์นี้ระบบใช้อยู่แล้ว ลองชื่ออื่น";
    if (pages.some((p) => p.slug === slug && p.id !== selfId)) return "มีหน้าที่ใช้ลิงก์นี้แล้ว";
    if (editorPages.some((p) => p.slug === slug)) return "ลิงก์นี้ซ้ำกับหน้าที่สร้างใน Editor ลากวาง";
    return "";
  }

  function submitAdd() {
    if (!adding) return;
    const label = adding.label.trim();
    if (adding.kind === "custom") {
      if (!label) return setAddErr("ใส่ชื่อหน้า");
      const slug = adding.slug.trim().toLowerCase();
      const err = slugError(slug);
      if (err) return setAddErr(err);
      const hero = newSection("hero");
      const text = newSection("text");
      const page: CustomPage = {
        id: uid(), slug, title: label,
        sections: [
          hero.type === "hero" ? { ...hero, title: label, subtitle: "", buttons: [], height: "medium" as const } : hero,
          text.type === "text" ? { ...text, title: "", body: "ใส่เนื้อหาของหน้านี้", align: "left" as const } : text,
        ],
      };
      update((prev) => ({
        ...prev,
        custom_pages: { list: [...prev.custom_pages.list, page] },
        nav: { items: [...navItems(prev), { id: uid(), kind: "custom", to: `/${slug}`, label }] },
      }));
      setAdding(null);
      setEditing(page.id);
      return;
    }
    const to = adding.to.trim();
    if (!to) return setAddErr(adding.kind === "editor" ? "เลือกหน้า" : "ใส่ลิงก์");
    const fallback = adding.kind === "editor" ? editorPages.find((p) => `/${p.slug}` === to)?.title ?? "" : "";
    if (!label && !fallback) return setAddErr("ใส่ชื่อที่แสดงในเมนู");
    setItems([...items, { id: uid(), kind: adding.kind === "editor" ? "page" : "link", to, label: label || fallback, new_tab: adding.new_tab || undefined }]);
    setAdding(null);
  }

  const editingPage = pages.find((p) => p.id === editing);
  if (editingPage) {
    const navItem = items.find((n) => n.kind === "custom" && n.to === `/${editingPage.slug}`);
    const setPage = (p: Partial<CustomPage>) => setPages((list) => list.map((x) => (x.id === editingPage.id ? { ...x, ...p } : x)));
    const slugErr = slugError(editingPage.slug, editingPage.id);
    return (
      <div className="space-y-4">
        <button type="button" className="text-sm font-semibold text-navy-700 hover:underline" onClick={() => setEditing(null)}>← กลับไปรายการเมนู</button>
        <div className="grid gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:grid-cols-2">
          <Field label="ชื่อหน้า" hint="ใช้เป็นชื่อแท็บเบราว์เซอร์ และชื่อในเมนูถ้ายังไม่ได้ตั้งชื่ออื่น">
            <Input value={editingPage.title} onChange={(e) => {
              const title = e.target.value;
              setPage({ title });
              if (navItem && (!navItem.label || navItem.label === editingPage.title)) patch(navItem.id, { label: title });
            }} />
          </Field>
          <Field label="ลิงก์ของหน้า" hint={slugErr ? <span className="text-red-600">{slugErr}</span> : `${location.origin}/${editingPage.slug}`}>
            <Input value={editingPage.slug} onChange={(e) => {
              const slug = e.target.value.toLowerCase().replace(/\s+/g, "-");
              if (navItem) patch(navItem.id, { to: `/${slug}` });
              setPage({ slug });
            }} />
          </Field>
        </div>
        <HomeBuilder name={`หน้า “${editingPage.title}” `} value={editingPage.sections} onChange={(v) => setPage({ sections: v })} />
      </div>
    );
  }

  const customWithoutMenu = pages.filter((p) => !items.some((n) => n.kind === "custom" && n.to === `/${p.slug}`));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-navy-50 p-4 ring-1 ring-navy-100">
        <p className="max-w-2xl text-sm text-navy-800">
          รายการนี้คือเมนูด้านบนของเว็บ (และลิงก์ท้ายเว็บ) ใช้ลูกศรสลับลำดับ กด <b>◉</b> เพื่อซ่อน/แสดง แก้ชื่อที่แสดงในช่องได้เลย
          กด <b>+ เพิ่มหน้า</b> เพื่อสร้างหน้าใหม่หรือเพิ่มลิงก์ แล้วกด <b>บันทึกทั้งหมด</b>
        </p>
        <Button onClick={() => { setAdding({ ...blankAdd }); setAddErr(""); }}>+ เพิ่มหน้า</Button>
      </div>

      <ol className="space-y-2">
        {items.map((n, i) => {
          const page = pageOf(n);
          const kb = KIND_BADGE[n.kind];
          const builtin = n.kind === "page" && BUILTIN_PAGES.some((b) => b.to === n.to);
          return (
            <li key={n.id} className={cx("flex flex-wrap items-center gap-2 rounded-2xl bg-white px-3 py-2.5 ring-1 ring-slate-200", n.hidden && "opacity-60")}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <input
                  value={n.label}
                  onChange={(e) => patch(n.id, { label: e.target.value })}
                  aria-label="ชื่อในเมนู"
                  className="w-full max-w-xs rounded-md border-0 bg-transparent px-1 py-0.5 font-medium text-navy-900 ring-1 ring-transparent hover:ring-slate-200 focus:ring-navy-300 focus:outline-none"
                />
                <span className="flex flex-wrap items-center gap-2 px-1 text-xs text-slate-500">
                  <span className="truncate">{n.to}</span>
                  <Badge tone={kb.tone}>{builtin ? kb.label : n.kind === "page" ? "หน้าจาก Editor" : kb.label}</Badge>
                  {n.hidden && <Badge>ซ่อนจากเมนู</Badge>}
                  {n.new_tab && <span>เปิดแท็บใหม่</span>}
                </span>
              </div>
              <div className="flex shrink-0 items-center">
                {page && <Button variant="secondary" className="mr-1 !px-3 !py-1.5 text-xs" onClick={() => setEditing(page.id)}>แก้เนื้อหา</Button>}
                <a href={n.to} target="_blank" rel="noreferrer" title="เปิดหน้านี้" className="grid h-8 w-8 place-items-center rounded-lg text-sm text-navy-700 hover:bg-slate-100">↗</a>
                <IconBtn label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)}>↑</IconBtn>
                <IconBtn label="เลื่อนลง" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</IconBtn>
                <IconBtn label={n.hidden ? "แสดงในเมนู" : "ซ่อนจากเมนู"} onClick={() => patch(n.id, { hidden: !n.hidden })}>{n.hidden ? "◌" : "◉"}</IconBtn>
                {builtin ? <span className="h-8 w-8" /> : <IconBtn label="ลบ" danger onClick={() => remove(n)}>✕</IconBtn>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-slate-500">
        การซ่อนจะเอาออกจากเมนูด้านบนและลิงก์ท้ายเว็บ แต่หน้ายังเปิดได้จากลิงก์ตรง หน้าหลักของเว็บลบไม่ได้ ซ่อนได้อย่างเดียว
      </p>

      {customWithoutMenu.length > 0 && (
        <Alert tone="amber">
          หน้าที่เพิ่มเองแต่ไม่อยู่ในเมนู:{" "}
          {customWithoutMenu.map((p) => (
            <button key={p.id} type="button" className="mr-2 font-semibold underline" onClick={() => setItems([...items, { id: uid(), kind: "custom", to: `/${p.slug}`, label: p.title }])}>
              + {p.title}
            </button>
          ))}
        </Alert>
      )}

      <Modal
        open={!!adding}
        onClose={() => setAdding(null)}
        title="เพิ่มหน้า / ลิงก์ในเมนู"
        footer={<><Button variant="secondary" onClick={() => setAdding(null)}>ยกเลิก</Button><Button onClick={submitAdd}>{adding?.kind === "custom" ? "สร้างหน้า" : "เพิ่มในเมนู"}</Button></>}
      >
        {adding && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {([
                ["custom", "หน้าใหม่", "ออกแบบด้วยบล็อกแบบหน้าแรก"],
                ["editor", "หน้าจาก Editor", "หน้าที่เผยแพร่แล้วใน Editor ลากวาง"],
                ["link", "ลิงก์", "ลิงก์หน้าอื่นหรือเว็บภายนอก"],
              ] as [AddKind, string, string][]).map(([k, t, d]) => (
                <button key={k} type="button" onClick={() => { setAdding({ ...adding, kind: k, to: "" }); setAddErr(""); }}
                  className={cx("rounded-xl p-3 text-left ring-1", adding.kind === k ? "bg-navy-800 text-white ring-navy-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-navy-200")}>
                  <span className="block text-sm font-semibold">{t}</span>
                  <span className={cx("block text-xs", adding.kind === k ? "text-navy-100" : "text-slate-500")}>{d}</span>
                </button>
              ))}
            </div>

            <Field label={adding.kind === "custom" ? "ชื่อหน้า" : "ชื่อที่แสดงในเมนู"} required={adding.kind !== "editor"}>
              <Input value={adding.label} autoFocus onChange={(e) => {
                const label = e.target.value;
                setAdding((a) => a && ({ ...a, label, slug: a.kind === "custom" && (!a.slug || a.slug === slugify(a.label)) ? slugify(label) : a.slug }));
              }} placeholder={adding.kind === "custom" ? "เช่น บริการติดตั้ง" : undefined} />
            </Field>

            {adding.kind === "custom" && (
              <Field label="ลิงก์ของหน้า" hint={`${location.origin}/${adding.slug || "…"} · ใช้ a-z 0-9 และขีด - (ชื่อไทยต้องพิมพ์ลิงก์เอง)`}>
                <Input value={adding.slug} placeholder="installation-service" onChange={(e) => setAdding({ ...adding, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} />
              </Field>
            )}

            {adding.kind === "editor" && (
              editorPages.length ? (
                <Field label="เลือกหน้า">
                  <Select value={adding.to} onChange={(e) => setAdding({ ...adding, to: e.target.value })}>
                    <option value="">— เลือก —</option>
                    {editorPages.map((p) => <option key={p.slug} value={`/${p.slug}`}>{p.title} (/{p.slug})</option>)}
                  </Select>
                </Field>
              ) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">ยังไม่มีหน้าที่เผยแพร่ใน “สร้างหน้าเว็บ (Editor ลากวาง)”</p>
            )}

            {adding.kind === "link" && (
              <Field label="ลิงก์" hint="หน้าในเว็บเช่น /team หรือ /products?brand=solaredge หรือลิงก์เต็ม https://…">
                <Input value={adding.to} onChange={(e) => setAdding({ ...adding, to: e.target.value })} placeholder="https://" />
              </Field>
            )}

            {adding.kind !== "custom" && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={adding.new_tab} onChange={(e) => setAdding({ ...adding, new_tab: e.target.checked })} /> เปิดในแท็บใหม่
              </label>
            )}
            {addErr && <Alert tone="red">{addErr}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  );
}
