import Link from "next/link";
import { leaderboard } from "@/lib/data";
import { requiredSpend } from "@/lib/ranking";
import { currency } from "@/lib/config";
import type { Brand } from "@/lib/types";
export async function BrandPosition({
  brand,
  owned = false,
  category,
}: {
  brand: Brand;
  owned?: boolean;
  category?: string;
}) {
  const milestones = [brand.rank - 1, 150, 100, 50, 10, 1]
    .filter((r, i, a) => r > 0 && r < brand.rank && a.indexOf(r) === i)
    .slice(0, 3);
  const targets = await Promise.all(
    milestones.map(async (rank) => {
      const result = await leaderboard({ category, page: rank, limit: 1 });
      const target = result.brands[0];
      return target
        ? {
            rank,
            ...requiredSpend(
              brand.total_spend,
              target.total_spend,
              brand.rank,
              rank,
            ),
          }
        : null;
    }),
  );
  return (
    <article className="panel">
      <p className="eyebrow">
        {brand.rank > 24 ? "YOU ARE HERE · BASECAMP" : "POSISI PENDAKIAN"}{" "}
        {owned ? "· BRAND KAMU" : ""}
      </p>
      <h3 style={{ marginTop: 10 }}>
        <Link href={`/brand/${brand.slug}`}>
          {brand.name} saat ini #{brand.rank}.
        </Link>
      </h3>
      <p>
        {currency(brand.total_spend)} promotional spend · All-Time{" "}
        {category ? "kategori" : "Overall"}
      </p>
      <div className="spend-select">
        {targets
          .filter((t) => t !== null)
          .map((t) => (
            <Link
              className="button button-outline"
              key={t.rank}
              href={`/brand/${brand.slug}/bid?amount=${t.additional}&rank=${t.rank}&scope=${category ? "category" : "overall"}`}
            >
              #{t.rank} · Tambah {currency(t.additional)}
            </Link>
          ))}
      </div>
    </article>
  );
}
