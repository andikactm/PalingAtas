import "server-only";
import { service } from "../supabase";
export async function contributionSummary(domain: string) {
  const db = service();
  const { data: b, error } = await db
    .from("brands")
    .select(
      "id,name,slug,website_url,tagline,logo_path,category_id,status,total_spend,created_by,brand_members(user_id)",
    )
    .eq("normalized_domain", domain)
    .maybeSingle();
  if (error) throw error;
  if (!b) return null;
  if (
    !["active", "pending_payment", "submitted", "approved"].includes(
      b.status,
    ) &&
    !(b.status === "draft" && !b.created_by && !b.brand_members.length)
  )
    return { blocked: true as const };
  const [{ data: c, error: ce }, { data: rank, error: re }] = await Promise.all(
    [
      db.from("categories").select("name").eq("id", b.category_id).single(),
      db
        .from("all_time_leaderboard")
        .select("rank,category_rank")
        .eq("id", b.id)
        .maybeSingle(),
    ],
  );
  if (ce || re) throw ce || re;
  // Explicit public summary; never spread the private query row.
  return {
    blocked: false as const,
    brand: {
      id: b.id,
      name: b.name,
      slug: b.slug,
      website_url: b.website_url,
      tagline: b.tagline,
      logo_path: b.logo_path,
      category_id: b.category_id,
      category_name: c?.name || "",
      status: b.status,
      total_spend: Number(b.total_spend),
      rank: rank?.rank || null,
      category_rank: rank?.category_rank || null,
    },
  };
}
