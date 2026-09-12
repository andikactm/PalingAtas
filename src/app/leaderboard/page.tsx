import Link from "next/link";
import { categories, leaderboard } from "@/lib/data";
import {
  LeaderboardControls,
  LeaderboardTable,
} from "@/components/leaderboard";
import { DISCLOSURE, CONFIG } from "@/lib/config";
import { LiveRefresh } from "@/components/refresh";
export const metadata = {
  title: "Leaderboard",
  alternates: { canonical: "/leaderboard" },
};
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams,
    mode = q.mode === "today" ? "today" : "all-time",
    page = Math.max(1, Math.min(10000, Number(q.page) || 1));
  const [cats, result] = await Promise.all([
    categories(),
    leaderboard({ mode, category: q.category, search: q.q, page }),
  ]);
  const params = new URLSearchParams({ mode, ...q });
  return (
    <div className="container page">
      <LiveRefresh />
      <p className="eyebrow">THE LEADERBOARD</p>
      <h1>Setiap pendakian tercatat.</h1>
      <p className="muted">{DISCLOSURE}</p>
      <LeaderboardControls
        base="/leaderboard"
        mode={mode}
        categories={cats}
        category={q.category}
        search={q.q}
      />
      <LeaderboardTable brands={result.brands} />
      <nav className="pagination" aria-label="Halaman leaderboard">
        {page > 1 && (
          <Link
            href={`/leaderboard?${new URLSearchParams({ ...Object.fromEntries(params), page: String(page - 1) })}`}
          >
            ← Sebelumnya
          </Link>
        )}
        <span>
          Halaman {page} · {result.count} brand
        </span>
        {page * CONFIG.PAGE_SIZE < result.count && (
          <Link
            href={`/leaderboard?${new URLSearchParams({ ...Object.fromEntries(params), page: String(page + 1) })}`}
          >
            Berikutnya →
          </Link>
        )}
      </nav>
    </div>
  );
}
