import { useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent } from "react";
import { ImageIcon, XIcon } from "../../../components/icons";
import { Alert, Button, Card, Spinner } from "../../../components/ui";
import { uploadSiteImage } from "../../../lib/content";
import { errorMessage, supabase } from "../../../lib/supabase";
import { PROJECT_TYPE_LABEL, type PortfolioProject } from "../../../lib/types";

type Kind = PortfolioProject["project_type"];
interface Row {
  key: string;
  /** Set when the row is an existing project being edited. */
  id?: string;
  sort: string;
  title: string;
  project_type: Kind;
  size_kwp: string;
  province: string;
  year: string;
  equipment: string;
  description: string;
  cover_url: string;
  images: string[];
  is_published: boolean;
}

const thisYear = String(new Date().getFullYear());
const newRow = (over: Partial<Row> = {}): Row => ({
  key: crypto.randomUUID(),
  sort: "",
  title: "",
  project_type: "residential",
  size_kwp: "",
  province: "",
  year: thisYear,
  equipment: "",
  description: "",
  cover_url: "",
  images: [],
  is_published: true,
  ...over,
});

/** Columns in the order they are pasted from Excel / Google Sheets. */
const COLS = ["title", "project_type", "size_kwp", "province", "year", "equipment", "description"] as const;
const COL_LABEL: Record<(typeof COLS)[number], string> = {
  title: "ชื่อโครงการ",
  project_type: "ประเภท",
  size_kwp: "kWp",
  province: "จังหวัด",
  year: "ปี",
  equipment: "อุปกรณ์",
  description: "รายละเอียด",
};

/** Accepts the Thai label, the English key, or a few common words. */
function parseKind(s: string): Kind {
  const t = s.trim().toLowerCase();
  if (!t) return "residential";
  for (const [k, v] of Object.entries(PROJECT_TYPE_LABEL)) if (t === k || t === v.toLowerCase()) return k as Kind;
  if (/โรงงาน|factory|industr/.test(t)) return "factory";
  if (/float|ลอยน้ำ|ทุ่นลอย/.test(t)) return "solar_floating";
  if (/farm|ฟาร์ม/.test(t)) return "solar_farm";
  if (/บ้าน|ที่พัก|home|house|resid/.test(t)) return "residential";
  return "other";
}

/** Years typed as พ.ศ. (e.g. 2569) are turned into ค.ศ. */
function parseYear(s: string): number | null {
  const n = Number(s.replace(/[^\d]/g, ""));
  if (!n) return null;
  return n > 2400 ? n - 543 : n;
}

const parseKwp = (s: string) => {
  const n = Number(s.replace(/[^\d.]/g, ""));
  return s.trim() && Number.isFinite(n) ? n : null;
};

const fromProject = (p: PortfolioProject): Row => ({
  key: p.id,
  id: p.id,
  sort: String(p.sort ?? 0),
  title: p.title,
  project_type: p.project_type,
  size_kwp: p.size_kwp == null ? "" : String(p.size_kwp),
  province: p.province ?? "",
  year: p.year == null ? "" : String(p.year),
  equipment: p.equipment ?? "",
  description: p.description ?? "",
  cover_url: p.cover_url ?? "",
  images: p.images ?? [],
  is_published: p.is_published,
});

const fileTitle = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

const cell = "block w-full min-w-0 rounded-md border-0 bg-white px-2 py-1.5 text-sm ring-1 ring-slate-300 ring-inset focus:ring-2 focus:ring-navy-600";

async function uploadAll(files: File[]) {
  const urls: string[] = [];
  for (const f of files) {
    if (f.size > 5 * 1024 * 1024) throw new Error(`${f.name} ใหญ่เกิน 5 MB`);
    urls.push(await uploadSiteImage(f, "portfolio"));
  }
  return urls;
}

/** Add many portfolio projects on one page: type in a table, paste rows from Excel, or drop many photos (1 photo = 1 project). */
export default function PortfolioBulk({ nextSort, existing, onClose }: { nextSort: number; existing?: PortfolioProject[]; onClose: (saved: boolean) => void }) {
  const editMode = !!existing;
  const [rows, setRows] = useState<Row[]>(() => (existing ? existing.map(fromProject) : Array.from({ length: 5 }, () => newRow())));
  const original = useMemo(() => new Map((existing ?? []).map((p) => [p.id, JSON.stringify(fromProject(p))])), [existing]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const photosRef = useRef<HTMLInputElement>(null);

  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = (n: number) => setRows((rs) => [...rs, ...Array.from({ length: n }, () => newRow({ project_type: rs.at(-1)?.project_type, year: rs.at(-1)?.year || thisYear }))]);
  const filled = rows.filter((r) => r.title.trim());
  const changed = filled.filter((r) => !r.id || original.get(r.id) !== JSON.stringify(r));
  const removeRow = (r: Row) => {
    if (r.id) {
      if (!confirm(`ลบผลงาน “${r.title}” ออกจากเว็บ? (จะลบจริงเมื่อกดบันทึก)`)) return;
      setRemoved((x) => [...x, r.id!]);
    }
    setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [newRow()]));
  };

  /** Paste a block copied from Excel: fills rows from the cell pasted into, adding rows as needed. */
  function paste(e: ClipboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.trim().includes("\n")) return; // ordinary paste into one cell
    e.preventDefault();
    const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
    setRows((rs) => {
      const out = [...rs];
      lines.forEach((line, i) => {
        const at = rowIdx + i;
        const base = out[at] ?? newRow();
        const next: Row = { ...base };
        line.split("\t").forEach((v, j) => {
          const col = COLS[colIdx + j];
          if (!col) return;
          const val = v.trim();
          if (col === "project_type") next.project_type = parseKind(val);
          else if (col === "year") next.year = val ? String(parseYear(val) ?? "") : next.year;
          else next[col] = val;
        });
        out[at] = next;
      });
      return out;
    });
  }

  async function photosToRows(files: File[]) {
    if (!files.length) return;
    setBusy(`กำลังอัปโหลด 0/${files.length} รูป…`);
    setErr("");
    try {
      const made: Row[] = [];
      for (const [i, f] of files.entries()) {
        setBusy(`กำลังอัปโหลด ${i + 1}/${files.length} รูป…`);
        const [url] = await uploadAll([f]);
        made.push(newRow({ title: fileTitle(f.name), cover_url: url }));
      }
      // Fill empty rows first, then add new ones.
      setRows((rs) => {
        const out = [...rs];
        for (const m of made) {
          const free = out.findIndex((r) => !r.title.trim() && !r.cover_url);
          if (free >= 0) out[free] = { ...m, project_type: out[free].project_type, year: out[free].year };
          else out.push(m);
        }
        return out;
      });
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setBusy("");
    }
  }

  async function rowPhotos(key: string, files: File[], gallery: boolean) {
    if (!files.length) return;
    setUploading((u) => ({ ...u, [key]: true }));
    setErr("");
    try {
      const urls = await uploadAll(files);
      setRows((rs) =>
        rs.map((r) => {
          if (r.key !== key) return r;
          if (gallery) return { ...r, images: [...r.images, ...urls] };
          return { ...r, cover_url: urls[0], images: [...r.images, ...urls.slice(1)] };
        }),
      );
    } catch (x) {
      setErr(errorMessage(x));
    } finally {
      setUploading((u) => ({ ...u, [key]: false }));
    }
  }

  async function saveAll() {
    if (!changed.length && !removed.length) return editMode ? onClose(false) : setErr("ยังไม่มีแถวที่กรอกชื่อโครงการ");
    setBusy(`กำลังบันทึก ${changed.length + removed.length} รายการ…`);
    setErr("");
    const toRow = (r: Row, i: number) => ({
      title: r.title.trim(),
      project_type: r.project_type,
      size_kwp: parseKwp(r.size_kwp),
      province: r.province.trim() || null,
      year: parseYear(r.year),
      equipment: r.equipment.trim() || null,
      description: r.description.trim() || null,
      cover_url: r.cover_url || null,
      images: r.images,
      is_published: r.is_published,
      sort: r.sort.trim() !== "" && Number.isFinite(Number(r.sort)) ? Number(r.sort) : nextSort + i,
    });
    try {
      const fresh = changed.filter((r) => !r.id);
      if (fresh.length) {
        const { error } = await supabase.from("portfolio_projects").insert(fresh.map(toRow));
        if (error) throw error;
      }
      for (const r of changed.filter((x) => x.id)) {
        const { error } = await supabase.from("portfolio_projects").update(toRow(r, 0)).eq("id", r.id!);
        if (error) throw error;
      }
      if (removed.length) {
        const { error } = await supabase.from("portfolio_projects").delete().in("id", removed);
        if (error) throw error;
      }
    } catch (x) {
      setBusy("");
      return setErr(errorMessage(x));
    }
    setBusy("");
    onClose(true);
  }

  return (
    <Card className="mb-6">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-navy-900">{editMode ? `แก้ไขผลงานทั้งหมด (${existing!.length} รายการ)` : "เพิ่มผลงานหลายรายการ"}</h2>
          <p className="mt-1 text-sm text-slate-500">
            กรอกในตารางได้เลย หรือคัดลอกจาก Excel / Google Sheets แล้ววางที่ช่องแรก (เรียงคอลัมน์: {COLS.map((c) => COL_LABEL[c]).join(" · ")})
            <br />
            หรือกด “เลือกรูปหลายรูป” ระบบจะสร้าง 1 ผลงานต่อ 1 รูป ใช้ชื่อไฟล์เป็นชื่อโครงการ แล้วค่อยแก้ชื่อ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => photosRef.current?.click()} disabled={!!busy}>
            <ImageIcon className="h-4 w-4" /> เลือกรูปหลายรูป
          </Button>
          <input
            ref={photosRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              photosToRows(files);
            }}
          />
        </div>
      </div>

      <div className="-mx-2 overflow-x-auto px-2">
        <table className="w-full min-w-[1100px] text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold text-slate-500">
              <th className="w-8 py-2">#</th>
              <th className="w-36 py-2">รูปหน้าปก / แกลเลอรี</th>
              <th className="py-2">ชื่อโครงการ *</th>
              <th className="w-36 py-2">ประเภท</th>
              <th className="w-20 py-2">kWp</th>
              <th className="w-32 py-2">จังหวัด</th>
              <th className="w-20 py-2">ปี</th>
              <th className="py-2">อุปกรณ์ที่ใช้</th>
              <th className="py-2">รายละเอียด</th>
              <th className="w-16 py-2" title="เลขน้อยแสดงก่อน">ลำดับ</th>
              <th className="w-14 py-2 text-center">แสดง</th>
              <th className="w-8 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={`border-t border-slate-100 align-top ${r.id && original.get(r.id) !== JSON.stringify(r) ? "bg-amber-50" : ""}`}>
                <td className="py-2 pr-2 text-slate-400">{i + 1}</td>
                <td className="py-2 pr-2">
                  <RowPhotos row={r} busy={!!uploading[r.key]} onCover={(f) => rowPhotos(r.key, f, false)} onGallery={(f) => rowPhotos(r.key, f, true)} onClear={() => set(r.key, { cover_url: "", images: [] })} />
                </td>
                <td className="py-2 pr-2"><input className={cell} value={r.title} onChange={(e) => set(r.key, { title: e.target.value })} onPaste={(e) => paste(e, i, 0)} placeholder="ชื่อโครงการ" /></td>
                <td className="py-2 pr-2">
                  <select className={cell} value={r.project_type} onChange={(e) => set(r.key, { project_type: e.target.value as Kind })}>
                    {Object.entries(PROJECT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td className="py-2 pr-2"><input className={cell} inputMode="decimal" value={r.size_kwp} onChange={(e) => set(r.key, { size_kwp: e.target.value })} onPaste={(e) => paste(e, i, 2)} /></td>
                <td className="py-2 pr-2"><input className={cell} value={r.province} onChange={(e) => set(r.key, { province: e.target.value })} onPaste={(e) => paste(e, i, 3)} /></td>
                <td className="py-2 pr-2"><input className={cell} inputMode="numeric" value={r.year} onChange={(e) => set(r.key, { year: e.target.value })} onPaste={(e) => paste(e, i, 4)} title="ค.ศ. หรือ พ.ศ. ก็ได้" /></td>
                <td className="py-2 pr-2"><input className={cell} value={r.equipment} onChange={(e) => set(r.key, { equipment: e.target.value })} onPaste={(e) => paste(e, i, 5)} /></td>
                <td className="py-2 pr-2"><input className={cell} value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} onPaste={(e) => paste(e, i, 6)} /></td>
                <td className="py-2 pr-2"><input className={cell} inputMode="numeric" value={r.sort} placeholder="auto" onChange={(e) => set(r.key, { sort: e.target.value })} /></td>
                <td className="py-2 text-center"><input type="checkbox" className="mt-2 h-4 w-4" checked={r.is_published} onChange={(e) => set(r.key, { is_published: e.target.checked })} /></td>
                <td className="py-2">
                  <button type="button" onClick={() => removeRow(r)} className="mt-1 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={r.id ? "ลบผลงาน" : "ลบแถว"}>
                    <XIcon className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={() => add(1)}>+ 1 แถว</Button>
        <Button type="button" variant="ghost" onClick={() => add(10)}>+ 10 แถว</Button>
      </div>

      {err && <div className="mt-3"><Alert>{err}</Alert></div>}
      {busy && <p className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Spinner className="h-4 w-4" /> {busy}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <Button type="button" onClick={saveAll} loading={busy.startsWith("กำลังบันทึก")} disabled={!!busy || Object.values(uploading).some(Boolean)}>
          {editMode ? `บันทึก${changed.length || removed.length ? ` (${[changed.length && `แก้/เพิ่ม ${changed.length}`, removed.length && `ลบ ${removed.length}`].filter(Boolean).join(" · ")})` : ""}` : `บันทึก ${filled.length || ""} ผลงาน`}
        </Button>
        <Button type="button" variant="ghost" onClick={() => onClose(false)}>ยกเลิก</Button>
        <span className="text-xs text-slate-500">{editMode ? "แถวสีเหลือง = มีการแก้ไข · บันทึกเฉพาะแถวที่เปลี่ยน · " : ""}แถวที่ไม่มีชื่อโครงการจะถูกข้าม</span>
      </div>
    </Card>
  );
}

function RowPhotos({ row, busy, onCover, onGallery, onClear }: { row: Row; busy: boolean; onCover: (f: File[]) => void; onGallery: (f: File[]) => void; onClear: () => void }) {
  const coverRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const pick = (cb: (f: File[]) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    cb(files);
  };
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={() => coverRef.current?.click()} title="เลือกรูป (เลือกหลายรูปได้ รูปแรกเป็นหน้าปก ที่เหลือเข้าแกลเลอรี)" className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-md bg-slate-100 ring-1 ring-slate-200 hover:ring-navy-600">
        {busy ? <Spinner className="h-4 w-4" /> : row.cover_url ? <img src={row.cover_url} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-5 w-5 text-slate-400" />}
      </button>
      <div className="flex flex-col items-start text-xs">
        <button type="button" onClick={() => galRef.current?.click()} className="text-navy-700 hover:underline">+ แกลเลอรี{row.images.length ? ` (${row.images.length})` : ""}</button>
        {(row.cover_url || row.images.length > 0) && <button type="button" onClick={onClear} className="text-red-600 hover:underline">ล้างรูป</button>}
      </div>
      <input ref={coverRef} type="file" accept="image/*" multiple hidden onChange={pick(onCover)} />
      <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={pick(onGallery)} />
    </div>
  );
}
