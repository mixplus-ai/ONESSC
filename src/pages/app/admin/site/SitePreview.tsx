// Draft preview in its own tab: the page exactly as visitors would see it, without editor tools.
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { SiteRenderer } from "../../../../components/site/SiteRenderer";
import { Alert, Loading } from "../../../../components/ui";
import { errorMessage } from "../../../../lib/supabase";
import { loadPage, type SitePageFull } from "../../../../lib/site/api";

export default function SitePreview() {
  const { id = "" } = useParams();
  const [page, setPage] = useState<SitePageFull | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    loadPage(id).then((p) => { setPage(p); document.title = `ตัวอย่าง: ${p.title}`; }).catch((e) => setErr(errorMessage(e)));
  }, [id]);
  if (err) return <div className="mx-auto max-w-xl p-8"><Alert>{err}</Alert></div>;
  if (!page) return <Loading />;
  return (
    <div className="min-h-screen bg-white">
      <div className="sticky top-0 z-50 flex items-center gap-3 bg-navy-900 px-4 py-1.5 text-xs text-white">
        <span className="font-semibold">ตัวอย่างฉบับร่าง</span>
        <span className="text-white/70">{page.title} · /{page.slug} · ยังไม่ได้เผยแพร่ ผู้ชมทั่วไปยังไม่เห็นหน้านี้</span>
        <button type="button" onClick={() => window.location.reload()} className="ml-auto rounded bg-white/10 px-2 py-0.5 hover:bg-white/20">โหลดใหม่</button>
      </div>
      <SiteRenderer doc={page.draft} />
    </div>
  );
}
