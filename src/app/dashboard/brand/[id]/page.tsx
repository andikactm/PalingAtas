import Link from "next/link";
import { requireUser, ownedBrand, service } from "@/lib/supabase";
import { brandRanks, getRequiredSpendForRank } from "@/lib/data";
import { currency } from "@/lib/config";
import { Stats } from "@/components/ui";
import { CustomSpend, PaymentButton } from "@/components/payment-controls";
import { LiveRefresh } from "@/components/refresh";
import { BrandEdit } from "@/components/brand-edit";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ target?: string; scope?: string }>;
}) {
  const { id } = await params,
    user = await requireUser(),
    b = await ownedBrand(id, user.id),
    ranks = await brandRanks(id);
  const specs: {
    scope: "overall" | "category";
    rank: number;
    label: string;
  }[] = [
    {
      scope: "overall",
      rank: Math.max(1, (ranks.all?.rank || 2) - 1),
      label: "Ambil posisi berikutnya",
    },
    { scope: "overall", rank: 10, label: "Masuk Top 10" },
    { scope: "category", rank: 3, label: "Masuk Top 3 kategori" },
    { scope: "category", rank: 1, label: "Jadi #1 kategori" },
    { scope: "overall", rank: 1, label: "Rebut Puncak" },
  ];
  const query = await searchParams;
  const requested = Number(query.target);
  if (Number.isSafeInteger(requested) && requested > 0 && requested <= 1000000)
    specs.unshift({
      scope: query.scope === "category" ? "category" : "overall",
      rank: requested,
      label: `Rebut posisi #${requested}`,
    });
  const unique = specs.filter(
    (s, i) =>
      specs.findIndex((x) => x.scope === s.scope && x.rank === s.rank) === i,
  );
  const targets = await Promise.all(
    unique.map(async (s) => ({
      ...s,
      target: await getRequiredSpendForRank(id, s.scope, s.rank),
    })),
  );
  const { data: privateData } = await service()
    .from("brand_private")
    .select("rejection_reason")
    .eq("brand_id", id)
    .maybeSingle();
  return (
    <>
      <LiveRefresh />
      <p className="eyebrow">PENDAKIAN BRAND · {b.status}</p>
      <h1>{b.name}</h1>
      {b.status === "submitted" && (
        <p className="message">
          Brand kamu sedang direview. Pembayaran tersedia setelah admin
          menyetujui.
        </p>
      )}
      {b.status === "rejected" && (
        <p className="message">
          Pengajuan belum disetujui:{" "}
          {privateData?.rejection_reason || "Hubungi admin."}
        </p>
      )}
      {b.status === "suspended" && (
        <p className="message">
          Brand ditangguhkan. Penambahan spend tidak tersedia.
        </p>
      )}
      {b.status === "approved" && (
        <p className="message success">
          Brand disetujui! Mulai mendaki dari Rp10.000.
        </p>
      )}
      <Stats
        items={[
          {
            label: "Overall All-Time",
            value: ranks.all ? `#${ranks.all.rank}` : "—",
          },
          {
            label: "Kategori All-Time",
            value: ranks.all ? `#${ranks.all.category_rank}` : "—",
          },
          {
            label: "Overall Today",
            value: ranks.today ? `#${ranks.today.rank}` : "—",
          },
          {
            label: "Kategori Today",
            value: ranks.today ? `#${ranks.today.category_rank}` : "—",
          },
          { label: "Total promotional spend", value: currency(b.total_spend) },
          { label: "Spend Today", value: currency(ranks.today?.spend || 0) },
          { label: "Klik website", value: b.total_clicks },
          {
            label: "Posisi tertinggi · Overall / kategori",
            value: `${b.highest_overall_rank ? "#" + b.highest_overall_rank : "—"} / ${b.highest_category_rank ? "#" + b.highest_category_rank : "—"}`,
          },
        ]}
      />
      {b.status === "active" && (
        <p>
          <Link className="text-link" href={`/brand/${b.slug}`}>
            Lihat posisi & bagikan ↗
          </Link>
        </p>
      )}
      {["active", "approved"].includes(b.status) && (
        <section className="section">
          <p className="eyebrow">NEXT CLIMB</p>
          <h2>Langkah kecil. Posisi baru.</h2>
          <p className="muted">
            Posisi akhir mengikuti seluruh pembayaran yang berhasil diproses
            saat transaksi selesai.
          </p>
          <div className="target-grid" style={{ marginTop: 24 }}>
            {targets
              .filter((t) => t.target?.state === "available")
              .map((t) => (
                <article key={`${t.scope}-${t.rank}`} className="target-card">
                  <h3>{t.label}</h3>
                  <span>
                    Tambah <strong>{currency(t.target!.additional)}</strong>
                  </span>
                  <small>
                    Estimasi setelah pembayaran: #{t.rank}{" "}
                    {t.scope === "category" ? "kategori" : "Overall"}
                  </small>
                  <PaymentButton
                    brandId={id}
                    amount={t.target!.additional}
                    rank={t.rank}
                    scope={t.scope}
                    label={`Rebut #${t.rank} ↑`}
                  />
                </article>
              ))}
          </div>
          <CustomSpend brandId={id} />
        </section>
      )}
      {b.status !== "suspended" && (
        <BrandEdit brand={id} tagline={b.tagline} description={b.description} />
      )}
    </>
  );
}
