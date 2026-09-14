import { notFound } from "next/navigation";
import { brandProfile, categories, getRequiredSpendForRank } from "@/lib/data";
import { SubmissionForm, type BidTarget } from "@/components/submission-form";
import { demoEnabled } from "@/lib/demo";
import { z } from "zod";
export const dynamic = "force-dynamic";
export const metadata = { title: "Lanjut Mendaki", robots: { index: false } };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const brand = await brandProfile((await params).slug);
  if (!brand) notFound();
  const query = await searchParams;
  const amount = z.coerce
    .number()
    .int()
    .min(10000)
    .max(1000000000)
    .safeParse(query.amount);
  const rank = z.coerce
    .number()
    .int()
    .min(1)
    .max(1000000)
    .safeParse(query.rank);
  let initialTarget: BidTarget | null = null;
  if (
    !demoEnabled() &&
    rank.success &&
    (query.scope === "overall" || query.scope === "category")
  ) {
    const target = await getRequiredSpendForRank(
      brand.id,
      query.scope,
      rank.data,
    );
    if (target?.state === "available" && target.additional <= 1000000000)
      initialTarget = {
        label: `Rebut #${rank.data}`,
        rank: rank.data,
        scope: query.scope,
        amount: target.additional,
      };
  }
  const specs: {
    rank: number;
    scope: "overall" | "category";
    label: string;
  }[] = [
    { rank: 10, scope: "overall", label: "Rebut Top 10" },
    { rank: 5, scope: "overall", label: "Rebut Top 5" },
    { rank: 1, scope: "category", label: `#1 ${brand.category_name}` },
    { rank: 1, scope: "overall", label: "Rebut Summit" },
  ];
  const targets: BidTarget[] = [];
  if (!demoEnabled())
    for (const s of specs) {
      const t = await getRequiredSpendForRank(brand.id, s.scope, s.rank);
      if (t?.state === "available" && t.additional <= 1000000000)
        targets.push({ ...s, amount: t.additional });
    }
  return (
    <div className="container page">
      <p className="eyebrow">LANJUT MENDAKI</p>
      <h1>Naikkan {brand.name}.</h1>
      <p>
        Tambahkan promotional spend tanpa login. Informasi brand tetap
        terlindungi; pembayaran tidak memberikan hak mengedit.
      </p>
      <SubmissionForm
        categories={await categories()}
        brand={{
          id: brand.id,
          name: brand.name,
          slug: brand.slug,
          tagline: brand.tagline,
          category_id: brand.category_id,
          logo_path: brand.logo_path,
          rank: brand.rank,
          total_spend: brand.total_spend,
          category_name: brand.category_name,
          status: brand.status,
        }}
        targets={targets}
        initialAmount={amount.success ? amount.data : 10000}
        initialTarget={initialTarget}
      />
    </div>
  );
}
