import Link from "next/link";
import { requireAdmin, service } from "@/lib/supabase";
import { ModerationForm } from "@/components/admin-forms";
import { currency } from "@/lib/config";
import type { Category } from "@/lib/types";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; brand?: string }>;
}) {
  await requireAdmin();
  const q = await searchParams,
    db = service(),
    page = Math.max(1, Number(q.page) || 1);
  let query = db
    .from("brands")
    .select("*")
    .order("created_at", { ascending: false })
    .range((page - 1) * 25, page * 25 - 1);
  if (q.status) query = query.eq("status", q.status);
  if (q.brand) query = query.eq("id", q.brand);
  const [{ data: brands, error }, { data: cats }] = await Promise.all([
    query,
    db.from("categories").select("*").order("display_order"),
  ]);
  if (error) throw error;
  return (
    <>
      <h1>Moderasi brand.</h1>
      <p>
        Periksa identitas, website, logo, dan kewajaran kepemilikan. Verifikasi
        tidak memengaruhi ranking.
      </p>
      <form className="filter-form panel">
        <select
          aria-label="Filter status brand"
          name="status"
          defaultValue={q.status || ""}
        >
          <option value="">Semua status</option>
          {[
            "pending_payment",
            "submitted",
            "approved",
            "active",
            "rejected",
            "suspended",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="button button-dark">Filter</button>
      </form>
      {brands?.map((b) => (
        <article className="panel" key={b.id}>
          <p className="eyebrow">
            {b.status} · {b.verification_status}
          </p>
          <h2>{b.name}</h2>
          <p>
            <a href={b.website_url} target="_blank" rel="noopener noreferrer">
              {b.website_url} ↗
            </a>
          </p>
          <p>{b.tagline}</p>
          <p>{b.description}</p>
          <p>
            {currency(b.total_spend)} ·{" "}
            <Link href={`/admin/payments?brand=${b.id}`}>
              Lihat pembayaran ↗
            </Link>{" "}
            ·{" "}
            <Link href={`/admin/brands/${b.id}`}>
              Detail privat, logo & audit ↗
            </Link>
          </p>
          <ModerationForm
            brand={b.id}
            categories={(cats || []) as Category[]}
          />
        </article>
      ))}
      <nav className="pagination">
        {page > 1 && (
          <Link href={`?status=${q.status || ""}&page=${page - 1}`}>
            ← Sebelumnya
          </Link>
        )}
        {brands?.length === 25 && (
          <Link href={`?status=${q.status || ""}&page=${page + 1}`}>
            Berikutnya →
          </Link>
        )}
      </nav>
    </>
  );
}
