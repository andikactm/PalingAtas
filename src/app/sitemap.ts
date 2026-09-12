import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/config";
import { categories, leaderboard } from "@/lib/data";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl(),
    cats = await categories();
  const result: MetadataRoute.Sitemap = [
    "",
    "/leaderboard",
    "/activity",
    "/how-it-works",
    "/rules",
    "/terms",
    "/privacy",
    ...cats.map((c) => `/category/${c.slug}`),
  ].map((path) => ({ url: base + path }));
  for (let page = 1; page <= 1000; page++) {
    const { brands } = await leaderboard({ page, limit: 50 });
    result.push(...brands.map((b) => ({ url: `${base}/brand/${b.slug}` })));
    if (brands.length < 50) break;
  }
  return result;
}
