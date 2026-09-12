import Link from "next/link";
import { requireAdmin, service } from "@/lib/supabase";
import { currency } from "@/lib/config";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    brand?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  await requireAdmin();
  const q = await searchParams,
    page = Math.max(1, Number(q.page) || 1);
  let query = service()
    .from("payments")
    .select("*")
    .order("created_at", { ascending: false })
    .range((page - 1) * 50, page * 50 - 1);
  if (q.status) query = query.eq("status", q.status);
  if (q.brand) query = query.eq("brand_id", q.brand);
  if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from))
    query = query.gte("created_at", `${q.from}T00:00:00+07:00`);
  if (q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to))
    query = query.lte("created_at", `${q.to}T23:59:59.999+07:00`);
  const { data, error } = await query;
  if (error) throw error;
  return (
    <>
      <h1>Ledger pembayaran.</h1>
      <p>
        Hanya pembayaran paid menambah promotional spend. Semua adjustment wajib
        diaudit.
      </p>
      <form className="panel form-grid">
        <label className="field">
          Status
          <select name="status" defaultValue={q.status || ""}>
            <option value="">Semua</option>
            {[
              "created",
              "pending",
              "paid",
              "failed",
              "denied",
              "cancelled",
              "expired",
              "refunded",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Brand ID
          <input name="brand" defaultValue={q.brand} />
        </label>
        <label className="field">
          Dari (WIB)
          <input name="from" type="date" defaultValue={q.from} />
        </label>
        <label className="field">
          Sampai (WIB)
          <input name="to" type="date" defaultValue={q.to} />
        </label>
        <button className="button full">Filter</button>
      </form>
      {data?.map((p) => (
        <article className="payment-row panel" key={p.id}>
          <p className="eyebrow">
            {p.status} · {p.provider} · {p.purpose}
          </p>
          <h3>{currency(p.amount)}</h3>
          <code>{p.provider_order_id}</code>
          <p>
            Brand:{" "}
            <Link href={`/admin/brands/${p.brand_id}`}>{p.brand_id} ↗</Link>
          </p>
          <p>User: {p.user_id}</p>
          <p>
            Dibuat: {p.created_at} · Paid: {p.paid_at || "—"}
          </p>
          <p>Provider transaction: {p.provider_transaction_id || "—"}</p>
          <p>
            Target snapshot: {p.target_scope || "Custom"} #
            {p.target_rank || "—"} ·{" "}
            {p.target_total_snapshot ? currency(p.target_total_snapshot) : "—"}
          </p>
        </article>
      ))}
      <nav className="pagination">
        {page > 1 && (
          <Link
            href={`?${new URLSearchParams({ ...q, page: String(page - 1) })}`}
          >
            ← Sebelumnya
          </Link>
        )}
        {data?.length === 50 && (
          <Link
            href={`?${new URLSearchParams({ ...q, page: String(page + 1) })}`}
          >
            Berikutnya →
          </Link>
        )}
      </nav>
    </>
  );
}
