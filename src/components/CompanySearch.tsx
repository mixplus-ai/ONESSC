// Search a company in the system by name (or full 13-digit tax ID) via RPC claim_company_search.
// Returns only id + name. allowFree = the typed text is kept as a free-text name when nothing is picked.
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { cx, fieldBase } from "./ui";

export interface CompanyPick { id: string | null; name: string }

export function CompanySearch({ value, onChange, allowFree = false, placeholder, minChars = 3, required }: {
  value: CompanyPick;
  onChange: (v: CompanyPick) => void;
  allowFree?: boolean;
  placeholder?: string;
  minChars?: number;
  required?: boolean;
}) {
  const [q, setQ] = useState(value.name);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { setQ(value.name); }, [value.name, value.id]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < minChars || (value.id && term === value.name)) { setList([]); return; }
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc("claim_company_search", { p_q: term });
      if (!live) return;
      setList((data ?? []) as { id: string; name: string }[]);
      setHi(0);
      setLoading(false);
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, open, minChars, value.id, value.name]);

  function pick(c: { id: string; name: string }) {
    onChange({ id: c.id, name: c.name });
    setQ(c.name);
    setOpen(false);
  }
  function type(text: string) {
    setQ(text);
    setOpen(true);
    onChange({ id: null, name: allowFree ? text : "" });
  }
  function blur() {
    // Without free text, a typed name that was not picked is cleared.
    if (!allowFree && !value.id) setTimeout(() => setQ((x) => (box.current?.contains(document.activeElement) ? x : "")), 150);
  }

  const term = q.trim();
  return (
    <div ref={box} className="relative">
      <div className="relative">
        <input
          className={cx(fieldBase, value.id && "pr-16")}
          value={q}
          placeholder={placeholder}
          required={required}
          onFocus={() => setOpen(true)}
          onBlur={blur}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (!open || !list.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(list[hi]); }
            else if (e.key === "Escape") setOpen(false);
          }}
        />
        {value.id && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">ในระบบ</span>
        )}
      </div>
      {open && term && !(value.id && term === value.name) && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          {term.length < minChars ? (
            <p className="px-3 py-2 text-xs text-slate-500">พิมพ์อย่างน้อย {minChars} ตัวอักษรเพื่อค้นหา</p>
          ) : loading ? (
            <p className="px-3 py-2 text-xs text-slate-500">กำลังค้นหา…</p>
          ) : list.length ? (
            <ul className="max-h-64 overflow-auto py-1">
              {list.map((c, i) => (
                <li key={c.id}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}
                    className={cx("block w-full px-3 py-2 text-left text-sm", i === hi ? "bg-navy-50 text-navy-900" : "text-slate-700 hover:bg-slate-50")}>
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-xs text-slate-500">{allowFree ? `ไม่พบในระบบ · ใช้ชื่อที่พิมพ์ "${term}"` : "ไม่พบบริษัทนี้ในระบบ"}</p>
          )}
          {allowFree && list.length > 0 && <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">ไม่ใช่รายการด้านบน? พิมพ์ต่อได้เลย ระบบจะใช้ชื่อที่พิมพ์</p>}
        </div>
      )}
    </div>
  );
}
