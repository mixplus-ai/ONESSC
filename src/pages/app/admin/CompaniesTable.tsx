import { useEffect, useMemo, useState } from "react";
import { Alert, Button, cx } from "../../../components/ui";
import { errorMessage, supabase } from "../../../lib/supabase";
import { PROVINCES } from "../../../lib/provinces";
import type { Company, TeamMember } from "../../../lib/types";

type Editable = "name" | "tax_id" | "phone" | "address" | "province" | "sales_member_id" | "support_member_id";
type Draft = Partial<Record<Editable, string>>;

const cell = "w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-sm outline-none hover:border-slate-200 focus:border-navy-400 focus:bg-white";

/** Spreadsheet-like editor: change many companies inline, then save all changed rows at once. */
export function CompaniesTable({ rows, team, salesTeam, supportTeam, sel, onToggle, onToggleAll, onSaved }: {
  rows: Company[];
  team: Map<string, TeamMember>;
  salesTeam: TeamMember[];
  supportTeam: TeamMember[];
  sel: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  onSaved: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  useEffect(() => setMsg(""), [rows]);

  const val = (c: Company, k: Editable) => drafts[c.id]?.[k] ?? ((c[k] as string | null | undefined) ?? "");
  function set(c: Company, k: Editable, v: string) {
    setDrafts((d) => {
      const next = { ...(d[c.id] ?? {}), [k]: v };
      if (v === ((c[k] as string | null | undefined) ?? "")) delete next[k];
      const out = { ...d, [c.id]: next };
      if (!Object.keys(next).length) delete out[c.id];
      return out;
    });
  }
  const dirtyIds = Object.keys(drafts);
  const byId = useMemo(() => new Map(rows.map((c) => [c.id, c])), [rows]);

  async function saveAll() {
    setBusy(true);
    setMsg("");
    const failed: Record<string, string> = {};
    let ok = 0;
    const ids = [...dirtyIds];
    for (let i = 0; i < ids.length; i += 10) {
      await Promise.all(ids.slice(i, i + 10).map(async (id) => {
        const d = drafts[id];
        if (d.tax_id !== undefined && !/^\d{13}$/.test(d.tax_id)) { failed[id] = "เลขผู้เสียภาษีต้องเป็นตัวเลข 13 หลัก"; return; }
        if (d.name !== undefined && !d.name.trim()) { failed[id] = "ต้องมีชื่อบริษัท"; return; }
        const patch: Record<string, string | null> = {};
        (Object.keys(d) as Editable[]).forEach((k) => { patch[k] = k === "name" ? d[k]!.trim() : (d[k]!.trim() || null); });
        const { error } = await supabase.from("companies").update(patch).eq("id", id);
        if (error) failed[id] = /duplicate|unique/i.test(error.message) ? "เลขผู้เสียภาษีนี้มีบริษัทอื่นใช้แล้ว" : errorMessage(error);
        else ok++;
      }));
    }
    setBusy(false);
    setErrs(failed);
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => failed[id])));
    setMsg(`บันทึกแล้ว ${ok.toLocaleString()} บริษัท${Object.keys(failed).length ? ` · ไม่สำเร็จ ${Object.keys(failed).length} บริษัท (แถวสีแดง)` : ""}`);
    if (ok) onSaved();
  }

  const allSel = rows.length > 0 && rows.every((c) => sel.has(c.id));
  return (
    <div>
      <div className="sticky top-2 z-10 mb-2 flex flex-wrap items-center gap-3 rounded-xl bg-white/95 p-2 text-sm ring-1 ring-slate-200 backdrop-blur">
        <Button onClick={saveAll} loading={busy} disabled={!dirtyIds.length}>บันทึก {dirtyIds.length ? `${dirtyIds.length.toLocaleString()} แถวที่แก้` : ""}</Button>
        {dirtyIds.length > 0 && <button className="font-semibold text-slate-500 hover:underline" onClick={() => { setDrafts({}); setErrs({}); }}>ยกเลิกที่แก้</button>}
        <span className="text-slate-500">คลิกช่องเพื่อแก้ แถวที่แก้จะเป็นสีเหลือง</span>
        {msg && <span className="font-medium text-navy-800">{msg}</span>}
      </div>
      {Object.keys(errs).length > 0 && (
        <Alert>{Object.entries(errs).slice(0, 5).map(([id, e]) => `${byId.get(id)?.name ?? id}: ${e}`).join(" · ")}</Alert>
      )}
      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="w-full min-w-[1650px] table-fixed bg-white text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="w-10 p-2"><input type="checkbox" className="h-4 w-4 accent-navy-700" checked={allSel} onChange={onToggleAll} aria-label="เลือกทั้งหมด" /></th>
              <th className="w-[380px] p-2">ชื่อบริษัท</th>
              <th className="w-40 p-2">เลขผู้เสียภาษี</th>
              <th className="w-36 p-2">เบอร์โทร</th>
              <th className="w-[320px] p-2">ที่อยู่</th>
              <th className="w-40 p-2">จังหวัด</th>
              <th className="w-44 p-2">เซลล์หลัก</th>
              <th className="w-40 p-2">เซลล์ร่วมดูแล</th>
              <th className="w-44 p-2">ซัพพอร์ต</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => (
              <tr key={c.id} className={cx(errs[c.id] ? "bg-red-50" : drafts[c.id] ? "bg-amber-50" : sel.has(c.id) ? "bg-navy-50" : "")}>
                <td className="p-2"><input type="checkbox" className="h-4 w-4 accent-navy-700" checked={sel.has(c.id)} onChange={() => onToggle(c.id)} aria-label="เลือก" /></td>
                <td className="p-1"><input className={cell} value={val(c, "name")} onChange={(e) => set(c, "name", e.target.value)} title={val(c, "name")} /></td>
                <td className="p-1"><input className={cx(cell, "font-mono")} inputMode="numeric" value={val(c, "tax_id")} onChange={(e) => set(c, "tax_id", e.target.value.replace(/\D/g, "").slice(0, 13))} /></td>
                <td className="p-1"><input className={cell} value={val(c, "phone")} onChange={(e) => set(c, "phone", e.target.value)} /></td>
                <td className="p-1"><input className={cell} value={val(c, "address")} onChange={(e) => set(c, "address", e.target.value)} title={val(c, "address")} /></td>
                <td className="p-1">
                  <select className={cell} value={val(c, "province")} onChange={(e) => set(c, "province", e.target.value)}>
                    <option value="">—</option>
                    {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </td>
                <td className="p-1">
                  <select className={cell} value={val(c, "sales_member_id")} onChange={(e) => set(c, "sales_member_id", e.target.value)}>
                    <option value="">—</option>
                    {salesTeam.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                  </select>
                </td>
                <td className="truncate p-2 text-xs text-slate-500" title="แก้ด้วยแถบแก้หลายบริษัท หรือปุ่มแก้ไขในมุมมองการ์ด">
                  {(c.co_sales_member_ids ?? []).map((id) => team.get(id)?.full_name).filter(Boolean).join(", ") || "—"}
                </td>
                <td className="p-1">
                  <select className={cell} value={val(c, "support_member_id")} onChange={(e) => set(c, "support_member_id", e.target.value)}>
                    <option value="">—</option>
                    {supportTeam.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
