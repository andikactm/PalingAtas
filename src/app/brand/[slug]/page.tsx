import { notFound } from "next/navigation";
import Link from "next/link";
import { brandProfile, activity } from "@/lib/data";
import { configured, service } from "@/lib/supabase";
import { BrandLogo, Stats, ActivityFeed } from "@/components/ui";
import { ShareAchievement } from "@/components/share";
import { currency, DISCLOSURE } from "@/lib/config";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params,
    b = await brandProfile(slug);
  return {
    title: `${b?.name || "Brand"} Ranking`,
    description: b?.tagline,
    alternates: { canonical: `/brand/${slug}` },
    openGraph: { images: [`/brand/${slug}/opengraph-image`] },
  };
}
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params,
    b = await brandProfile(slug);
  if (!b) notFound();
  const moves = await activity(b.id);
  const [{ data: history }, { data: today }] = configured()
    ? await Promise.all([
        service()
          .from("rank_history")
          .select("id,scope,previous_rank,new_rank,total_spend,created_at")
          .eq("brand_id", b.id)
          .order("created_at", { ascending: false })
          .limit(20),
        service()
          .rpc("today_leaderboard")
          .select("rank,category_rank,spend")
          .eq("id", b.id)
          .maybeSingle(),
      ])
    : [{ data: [] }, { data: null }];
  return (
    <div className="container page">
      <p className="eyebrow">BRAND DI GUNUNG PALINGATAS</p>
      <div className="profile-heading">
        <BrandLogo brand={b} size={80} />
        <div>
          <h1>
            {b.name}{" "}
            {b.verification_status === "verified" && (
              <span title="Kepemilikan terverifikasi; tidak memengaruhi ranking">
                ✓
              </span>
            )}
          </h1>
            {b.verification_status !== "verified" && (
              <span
                className="unverified-badge"
                title="PalingAtas belum memverifikasi kepemilikan listing ini."
              >
                Unverified
              </span>
            )}

          <Link
            className="category-badge"
            href={`/category/${b.category_slug}`}
          >
            {b.category_name}
          </Link>
        </div>
      </div>
      <p>{b.tagline}</p>
      <Stats
        items={[
          { label: "Overall All-Time", value: `#${b.rank}` },
          { label: "Kategori All-Time", value: `#${b.category_rank}` },
          { label: "Overall Today", value: today ? `#${today.rank}` : "—" },
          {
            label: "Kategori Today",
            value: today ? `#${today.category_rank}` : "—",
          },
          { label: "Total promotional spend", value: currency(b.total_spend) },
          { label: "Klik website", value: b.total_clicks },
          {
            label: "Overall tertinggi",
            value: b.highest_overall_rank ? `#${b.highest_overall_rank}` : "—",
          },
          {
            label: "Kategori tertinggi",
            value: b.highest_category_rank
              ? `#${b.highest_category_rank}`
              : "—",
          },
        ]}
      />
      <p className="inline-disclosure">{DISCLOSURE}</p>
      <div className="hero-actions">
        <Link className="button" href={`/brand/${b.slug}/bid`}>
          LANJUT MENDAKI ↑
        </Link>
        <a
          href={`/go/${b.slug}`}
          className="button"
          target="_blank"
          rel="sponsored noopener noreferrer"
        >
          Kunjungi {b.name} ↗
        </a>
        <ShareAchievement name={b.name} slug={b.slug} />
      </div>
      <section className="panel">
        <h2>Tentang brand</h2>
        <p>{b.description}</p>
        <p className="muted">
          Mulai mendaki:{" "}
          {new Intl.DateTimeFormat("id-ID", {
            timeZone: "Asia/Jakarta",
            month: "long",
            year: "numeric",
          }).format(new Date(b.published_at || b.created_at))}
        </p>
      </section>
      <section className="section">
        <h2>Ranking history</h2>
        {history?.length ? (
          <div className="activity-feed">
            {history.map((h) => (
              <article key={h.id} className="activity-row">
                <strong>
                  {h.scope === "overall" ? "Overall" : "Kategori"}
                </strong>
                <span>
                  #{h.previous_rank || "—"} → #{h.new_rank || "—"}
                </span>
                <span className="activity-amount">
                  {currency(h.total_spend)}
                  <small>
                    {new Intl.DateTimeFormat("id-ID", {
                      timeZone: "Asia/Jakarta",
                      dateStyle: "medium",
                    }).format(new Date(h.created_at))}
                  </small>
                </span>
              </article>
            ))}
          </div>
        ) : (
          <p className="muted">Riwayat pendakian belum tersedia.</p>
        )}
      </section>
      <section className="section">
        <h2>Recent Moves</h2>
        <ActivityFeed items={moves} />
      </section>
    </div>
  );
}
