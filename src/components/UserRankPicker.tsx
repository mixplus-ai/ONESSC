import { useState } from "react";
import type { PriceRank } from "../lib/catalog";
import { errorMessage, supabase } from "../lib/supabase";
import type { Company } from "../lib/types";
import { RankBadge } from "./catalog";
import { Select, cx } from "./ui";

/** A user's row in user_price_access (no row = rank prices not opened). */
export interface PriceAccessRow {
  user_id: string;
  company_id: string;
  rank_code: string | null;
  company_prices: boolean;
}

const CLOSED = "";
const COMPANY = "__company";

/**
 * Per-user rank (sales picks it): closed = normal price · company's rank · or a rank of its own,
 * so two people of one company can see different prices (e.g. พนักงาน Gold, จัดซื้อ Platinum).
 */
export function UserRankPicker({ userId, company, ranks, hasCompanyPrices, access, onChanged, className }: {
  userId: string;
  company: Pick<Company, "id" | "price_rank">;
  ranks: PriceRank[];
  hasCompanyPrices: boolean;
  access: PriceAccessRow | null | undefined;
  onChanged: () => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const open = !!access && access.company_id === company.id;
  const value = !open ? CLOSED : access.rank_code ?? COMPANY;
  const companyRank = ranks.find((r) => r.code === company.price_rank);
  const shown = !open ? null : ranks.find((r) => r.code === (access.rank_code ?? company.price_rank));
  const plus = open && access.company_prices && hasCompanyPrices;

  async function save(v: string, withCompanyPrices = open ? access.company_prices : true) {
    setBusy(true);
    setErr("");
    const { error } = v === CLOSED
      ? await supabase.rpc("set_user_price_access", { p_user_id: userId, p_open: false })
      : await supabase.rpc("set_user_price_rank", { p_user_id: userId, p_rank: v === COMPANY ? "" : v, p_company_prices: withCompanyPrices });
    setBusy(false);
    if (error) return setErr(errorMessage(error));
    onChanged();
  }

  return (
    <div className={cx("flex flex-wrap items-center gap-2", className)}>
      <Select value={value} disabled={busy} onChange={(e) => save(e.target.value)} className="!w-56" aria-label="Rank ราคาของผู้ใช้นี้">
        <option value={CLOSED}>ยังไม่เปิด (ราคาปกติ)</option>
        <option value={COMPANY}>ตาม Rank บริษัท{companyRank ? ` (${companyRank.name})` : " (ไม่มี Rank)"}</option>
        {ranks.filter((r) => r.is_active || r.code === access?.rank_code).map((r) => <option key={r.code} value={r.code}>Rank {r.name}</option>)}
      </Select>
      {shown && <RankBadge rank={{ ...shown, plus }} />}
      {open && hasCompanyPrices && (
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" checked={access.company_prices} disabled={busy} onChange={(e) => save(value, e.target.checked)} />
          เห็นราคาเฉพาะบริษัท (Rank+)
        </label>
      )}
      {err && <span className="w-full text-xs text-red-600">{err}</span>}
    </div>
  );
}
