import "server-only";
import { createClient } from "@supabase/supabase-js";
import { configured, service } from "./supabase";
import { demoEnabled, demoBrands, demoCategories } from "./demo";
import type { Activity, Brand, Category } from "./types";
import { requiredSpend, type Mode } from "./ranking";
import { CONFIG } from "./config";
function publicDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
}
export async function categories(): Promise<Category[]> {
  if (demoEnabled()) return demoCategories;
  if (!configured()) return [];
  const { data, error } = await publicDb()
    .from("categories")
    .select("*")
    .eq("is_active", true)
    .order("display_order");
  if (error) throw error;
  return data || [];
}
export async function leaderboard({
  mode = "all-time",
  category,
  search = "",
  page = 1,
  limit = CONFIG.PAGE_SIZE,
}: {
  mode?: Mode;
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<{ brands: Brand[]; count: number }> {
  if (demoEnabled()) {
    let rows = mode === "today" ? [] : demoBrands();
    if (category)
      rows = rows
        .filter((b) => b.category_id === category)
        .map((b) => ({ ...b, rank: b.category_rank }));
    if (search)
      rows = rows.filter((b) =>
        (b.name + b.normalized_domain)
          .toLowerCase()
          .includes(search.toLowerCase()),
      );
    return {
      brands: rows.slice((page - 1) * limit, page * limit),
      count: rows.length,
    };
  }
  if (!configured()) return { brands: [], count: 0 };
  const db = publicDb();
  let query =
    mode === "today"
      ? db.rpc("today_leaderboard", {}, { count: "exact" }).select("*")
      : db.from("all_time_leaderboard").select("*", { count: "exact" });
  if (category) query = query.eq("category_id", category);
  const clean = search.replace(/[^\p{L}\p{N}\s.-]/gu, "").slice(0, 80);
  if (clean)
    query = query.or(
      `name.ilike.%${clean}%,normalized_domain.ilike.%${clean}%`,
    );
  const { data, count, error } = await query
    .order(category ? "category_rank" : "rank")
    .range((page - 1) * limit, page * limit - 1);
  if (error) throw error;
  return {
    brands: ((data || []) as Brand[]).map((b) => ({
      ...b,
      rank: category ? b.category_rank : b.rank,
    })),
    count: count || 0,
  };
}
export async function brandProfile(slug: string): Promise<Brand | null> {
  if (demoEnabled()) return demoBrands().find((b) => b.slug === slug) || null;
  if (!configured()) return null;
  const { data, error } = await publicDb()
    .from("all_time_leaderboard")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return data;
}
export async function activity(brandId?: string): Promise<Activity[]> {
  if (!configured() || demoEnabled()) return [];
  let q = publicDb()
    .from("public_activity")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);
  if (brandId) q = q.eq("brand_id", brandId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}
export async function getRequiredSpendForRank(
  brandId: string,
  scope: "overall" | "category",
  rank: number,
) {
  const db = service();
  const { data: b, error } = await db
    .from("brands")
    .select("id,total_spend,category_id,status")
    .eq("id", brandId)
    .single();
  if (error || !b) throw new Error("Brand tidak ditemukan.");
  const { data: self } = await db
    .from("all_time_leaderboard")
    .select("rank,category_rank")
    .eq("id", brandId)
    .maybeSingle();
  let q = db
    .from("all_time_leaderboard")
    .select("total_spend")
    .eq(scope === "overall" ? "rank" : "category_rank", rank);
  if (scope === "category") q = q.eq("category_id", b.category_id);
  const { data: target, error: targetError } = await q.maybeSingle();
  if (targetError) throw targetError;
  if (!target && rank !== 1) return null;
  return {
    ...requiredSpend(
      b.total_spend,
      target?.total_spend || 0,
      self ? (scope === "overall" ? self.rank : self.category_rank) : null,
      rank,
    ),
    scope,
    category_id: scope === "category" ? b.category_id : null,
  };
}
export async function brandRanks(id: string) {
  const db = service();
  const [{ data: all }, { data: today }] = await Promise.all([
    db.from("all_time_leaderboard").select("*").eq("id", id).maybeSingle(),
    db.rpc("today_leaderboard").select("*").eq("id", id).maybeSingle(),
  ]);
  return { all: all as Brand | null, today: today as Brand | null };
}
