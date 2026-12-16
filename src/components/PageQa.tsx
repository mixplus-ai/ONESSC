// Published Q&A (from the SEO Center Q&A bank) + author / reviewer / last-reviewed date for the current page.
// Uses the same queries as the Netlify edge (resolve.ts), so what visitors see matches the FAQPage JSON-LD
// and byline that crawlers get. Reads as an anonymous visitor: only published, public rows.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { experts, override, qaFor } from "../lib/seo/resolve";
import { publicFetch } from "../lib/seo/public";
import { isPrivatePath, type ExpertLite, type Faq } from "../lib/seo/core";

interface Info { faqs: Faq[]; author?: ExpertLite; reviewer?: ExpertLite; reviewedAt?: string }

/** the page key the edge uses for this URL (brand/category filters are pages of their own) */
function pageKey(pathname: string, search: string): string {
  const path = decodeURIComponent(pathname).replace(/\/+$/, "") || "/";
  if (path !== "/products") return path;
  const q = new URLSearchParams(search);
  const keep = new URLSearchParams();
  if (q.get("brand")) keep.set("brand", q.get("brand")!);
  if (q.get("category")) keep.set("category", q.get("category")!);
  return `/products${keep.toString() ? `?${keep}` : ""}`;
}

const thaiDate = (d: string) => new Date(d).toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });

export function PageQa() {
  const { pathname, search } = useLocation();
  const key = pageKey(pathname, search);
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    setInfo(null);
    if (isPrivatePath(key)) return;
    let alive = true;
    (async () => {
      const m = key.match(/^\/products\/([^/?]+)$/);
      const productId = m ? (await publicFetch(`products?select=id&is_published=eq.true&slug=eq.${encodeURIComponent(m[1])}`))[0]?.id : undefined;
      const [faqs, ov] = await Promise.all([qaFor(publicFetch, key, productId), override(publicFetch, key)]);
      const people = await experts(publicFetch, [ov?.author_id, ov?.reviewer_id]);
      if (!alive) return;
      setInfo({
        faqs,
        author: ov?.author_id ? people.get(ov.author_id) : undefined,
        reviewer: ov?.reviewer_id ? people.get(ov.reviewer_id) : undefined,
        reviewedAt: ov?.reviewed_at ?? undefined,
      });
    })().catch(() => undefined);
    return () => { alive = false; };
  }, [key]);

  if (!info || (!info.faqs.length && !info.author && !info.reviewer && !info.reviewedAt)) return null;
  return (
    <section className="container-x py-10" aria-labelledby={info.faqs.length ? "page-faq" : undefined}>
      {info.faqs.length > 0 && (
        <>
          <h2 id="page-faq" className="text-xl font-bold text-navy-900 sm:text-2xl">คำถามที่พบบ่อย</h2>
          <div className="mt-4 max-w-4xl divide-y divide-slate-200 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
            {info.faqs.map((f, k) => (
              <details key={k} className="group" open={k === 0}>
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 font-medium text-slate-800 hover:bg-slate-50">
                  <span className="flex-1">{f.q}</span>
                  <span className="text-slate-400 transition-transform group-open:rotate-45">+</span>
                </summary>
                <div className="space-y-2 px-4 pb-4 text-sm leading-relaxed text-slate-600">
                  {f.a.split(/\n{2,}/).map((p, i) => <p key={i} className={i === 0 ? "font-medium text-slate-700" : ""}>{p}</p>)}
                </div>
              </details>
            ))}
          </div>
        </>
      )}
      {(info.author || info.reviewer || info.reviewedAt) && (
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
          {info.author && <span>เขียนโดย <b className="text-slate-700">{info.author.full_name}</b>{info.author.job_title ? ` (${info.author.job_title})` : ""}</span>}
          {info.reviewer && <span>ตรวจสอบข้อมูลโดย <b className="text-slate-700">{info.reviewer.full_name}</b>{info.reviewer.job_title ? ` (${info.reviewer.job_title})` : ""}</span>}
          {info.reviewedAt && <span>ตรวจสอบข้อมูลล่าสุด <time dateTime={info.reviewedAt}>{thaiDate(info.reviewedAt)}</time></span>}
        </div>
      )}
    </section>
  );
}
