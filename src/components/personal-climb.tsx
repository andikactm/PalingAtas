import { currentUser, service } from "@/lib/supabase";
import { BrandPosition } from "./brand-position";
import type { Brand } from "@/lib/types";
export async function ownerSelection(selected?: string) {
  const user = await currentUser();
  if (!user)
    return {
      ids: [] as string[],
      brands: [] as { id: string; name: string }[],
      selected: undefined as string | undefined,
    };
  const db = service();
  const { data: members } = await db
    .from("brand_members")
    .select("brand_id")
    .eq("user_id", user.id);
  const ids = members?.map((m) => m.brand_id) || [];
  if (!ids.length) return { ids, brands: [], selected: undefined };
  const { data } = await db.from("brands").select("id,name").in("id", ids);
  return {
    ids,
    brands: data || [],
    selected: ids.includes(selected || "") ? selected : ids[0],
  };
}
export async function PersonalClimb({
  selected,
  brands,
}: {
  selected?: string;
  brands: { id: string; name: string }[];
}) {
  if (!selected) return null;
  const { data } = await service()
    .from("all_time_leaderboard")
    .select("*")
    .eq("id", selected)
    .maybeSingle();
  return (
    <div>
      {brands.length > 1 && (
        <form className="filter-form">
          <label htmlFor="my-brand">Brand saya</label>
          <select id="my-brand" name="my" defaultValue={selected}>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <button className="button button-dark">Pilih</button>
        </form>
      )}
      {data && <BrandPosition brand={data as Brand} owned />}
    </div>
  );
}
