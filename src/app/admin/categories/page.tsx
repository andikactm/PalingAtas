import { requireAdmin, service } from "@/lib/supabase";
import { CategoryForm } from "@/components/admin-forms";
import type { Category } from "@/lib/types";
export default async function Page() {
  await requireAdmin();
  const { data, error } = await service()
    .from("categories")
    .select("*")
    .order("display_order");
  if (error) throw error;
  return (
    <>
      <h1>Kategori pendakian.</h1>
      <p>Setiap brand mempunyai tepat satu kategori utama.</p>
      {(data as Category[]).map((c) => (
        <CategoryForm key={c.id} category={c} />
      ))}
    </>
  );
}
