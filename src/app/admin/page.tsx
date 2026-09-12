import { requireAdmin, service } from "@/lib/supabase";
import { Stats } from "@/components/ui";
import { currency } from "@/lib/config";
export default async function Page() {
  await requireAdmin();
  const { data: m, error } = await service().rpc("business_metrics");
  if (error) throw error;
  return (
    <>
      <p className="eyebrow">OPERASIONAL PALINGATAS</p>
      <h1>Pantau pendakian.</h1>
      <Stats
        items={[
          { label: "Gross paid promotional spend", value: currency(m.gross) },
          { label: "Gross hari ini · WIB", value: currency(m.today_gross) },
          { label: "Transaksi berhasil hari ini", value: m.today_payments },
          { label: "Brand aktif", value: m.active_brands },
          { label: "Menunggu approval", value: m.pending_brands },
          { label: "Brand baru hari ini", value: m.new_brands },
          { label: "Brand membayar", value: m.paying_brands },
          { label: "Repeat-paying brands", value: m.repeat_brands },
          {
            label: "Initial → second payment",
            value: `${m.paying_brands ? Math.round((m.repeat_brands / m.paying_brands) * 100) : 0}%`,
          },
          { label: "Rata-rata pembayaran", value: currency(m.average_payment) },
          {
            label: "Rata-rata total per paying brand",
            value: currency(m.average_brand_spend),
          },
          {
            label: "Top-up / pembayaran awal",
            value: `${m.topups} / ${m.initials}`,
          },
          { label: "Kategori aktif", value: m.active_categories },
          { label: "Kategori spend tertinggi", value: m.top_category || "—" },
        ]}
      />
      <p className="muted">
        Gross promotional spend berbeda dari net settlement. Fee provider belum
        dihitung.
      </p>
    </>
  );
}
