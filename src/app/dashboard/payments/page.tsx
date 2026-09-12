import Link from "next/link";
import { requireUser, sessionClient, service } from "@/lib/supabase";
import { PaymentStatusButton } from "@/components/payment-controls";
import { currency } from "@/lib/config";
import { isMock } from "@/lib/payments/provider";
import { LiveRefresh } from "@/components/refresh";
import type { Payment } from "@/lib/types";
const statuses: Record<string, string> = {
  created: "Menyiapkan pembayaran",
  pending: "Menunggu pembayaran",
  paid: "Pembayaran berhasil",
  failed: "Pembayaran gagal",
  denied: "Pembayaran ditolak",
  cancelled: "Pembayaran dibatalkan",
  expired: "Pembayaran kedaluwarsa",
  refunded: "Pembayaran dikembalikan",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireUser();
  const page = Math.max(1, Number((await searchParams).page) || 1),
    db = await sessionClient();
  const { data, error } = await db
    .from("payments")
    .select("*")
    .order("created_at", { ascending: false })
    .range((page - 1) * 25, page * 25 - 1);
  if (error) throw error;
  const payments = (data || []) as Payment[];
  const paidIds = payments.filter((p) => p.status === "paid").map((p) => p.id);
  const { data: history } = paidIds.length
    ? await service()
        .from("rank_history")
        .select("*")
        .in("trigger_payment_id", paidIds)
    : { data: [] };
  return (
    <>
      <LiveRefresh />
      <p className="eyebrow">SETIAP LANGKAH TERCATAT</p>
      <h1>Riwayat pembayaran.</h1>
      <p>
        Status berasal dari verifikasi server. Jika webhook terlambat, gunakan
        tombol periksa status.
      </p>
      <div className="payment-list section">
        {payments.map((p) => {
          const move = history?.find(
            (h) => h.trigger_payment_id === p.id && h.scope === "overall",
          );
          return (
            <article className="payment-row" key={p.id}>
              <span className="eyebrow">
                {statuses[p.status] || p.status} · {p.provider}
              </span>
              <h3>{currency(p.amount)}</h3>
              <code>{p.provider_order_id}</code>
              <p>
                {p.purpose === "initial" ? "Pembayaran pertama" : "Top-up"} ·{" "}
                {new Intl.DateTimeFormat("id-ID", {
                  timeZone: "Asia/Jakarta",
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(p.created_at))}{" "}
                WIB
              </p>
              {move && (
                <div className="message success">
                  <strong>
                    {move.new_rank === 1
                      ? "Kamu mencapai puncak PalingAtas."
                      : move.previous_rank && move.new_rank < move.previous_rank
                        ? `Kamu naik ${move.previous_rank - move.new_rank} posisi.`
                        : "Promotional spend berhasil ditambahkan."}
                  </strong>
                  <p>
                    #{move.previous_rank || "—"} → #{move.new_rank || "—"} ·
                    Total setelah pembayaran {currency(move.total_spend)}
                  </p>
                  <p>
                    Kategori #
                    {history?.find(
                      (h) =>
                        h.trigger_payment_id === p.id && h.scope === "category",
                    )?.new_rank || "—"}
                  </p>
                </div>
              )}
              {["created", "pending"].includes(p.status) && (
                <>
                  {p.checkout_url && (
                    <a className="button" href={p.checkout_url}>
                      Lanjutkan pembayaran ↗
                    </a>
                  )}
                  <PaymentStatusButton
                    order={p.provider_order_id}
                    mock={isMock() && p.provider === "mock"}
                  />
                </>
              )}
              <Link
                className="button button-outline"
                href={`/dashboard/brand/${p.brand_id}`}
              >
                Lihat posisi & pendakian ↗
              </Link>
            </article>
          );
        })}
        {!payments.length && (
          <div className="empty">
            <h3>Belum ada pembayaran.</h3>
            <p>Mulai dari Rp10.000 melalui checkout publik tanpa login.</p>
          </div>
        )}
      </div>
      <nav className="pagination">
        {page > 1 && <Link href={`?page=${page - 1}`}>← Sebelumnya</Link>}
        {payments.length === 25 && (
          <Link href={`?page=${page + 1}`}>Berikutnya →</Link>
        )}
      </nav>
    </>
  );
}
