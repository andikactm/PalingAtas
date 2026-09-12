import { notFound } from "next/navigation";
import Link from "next/link";
import { categories, leaderboard } from "@/lib/data";
import { MountainLeaderboard } from "@/components/mountain";
import { LeaderboardTable } from "@/components/leaderboard";
import { CategoryList } from "@/components/ui";
import { DISCLOSURE } from "@/lib/config";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const c = (await categories()).find((c) => c.slug === slug);
  return {
    title: `${c?.name || "Kategori"} Leaderboard`,
    alternates: { canonical: `/category/${slug}` },
  };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mode?: string; page?: string }>;
}) {
  const { slug } = await params;
  const q = await searchParams;
  const cats = await categories(),
    c = cats.find((c) => c.slug === slug);
  if (!c) notFound();
  const mode = q.mode === "today" ? "today" : "all-time";
  const result = await leaderboard({
    mode,
    category: c.id,
    page: Math.max(1, Number(q.page) || 1),
  });
  return (
    <div className="container page">
      <p className="eyebrow">PUNCAK KATEGORI</p>
      <h1>{c.name}</h1>
      <p>Siapa yang menguasai puncak {c.name} hari ini?</p>
      <div className="tabs">
        <Link
          className={mode === "all-time" ? "selected" : ""}
          href={`?mode=all-time`}
        >
          All-Time
        </Link>
        <Link
          className={mode === "today" ? "selected" : ""}
          href={`?mode=today`}
        >
          Today
        </Link>
      </div>
      <MountainLeaderboard brands={result.brands.slice(0, 24)} category />
      <p className="inline-disclosure">{DISCLOSURE}</p>
      <LeaderboardTable brands={result.brands} category />
      <p>
        <Link href={`/leaderboard?category=${c.id}&mode=${mode}`}>
          Lihat semua {result.count} brand di kategori ini ↗
        </Link>
      </p>
      <section className="section">
        <h2>Jalur pendakian lainnya.</h2>
        <CategoryList categories={cats} />
      </section>
    </div>
  );
}
