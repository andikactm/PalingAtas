"use server";
import { requireUser, service } from "@/lib/supabase";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function requestEdit(_: unknown, form: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      brand: z.uuid(),
      tagline: z.string().trim().min(5).max(120),
      description: z.string().trim().min(10).max(1200),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Periksa tagline dan deskripsi." };
  const { error } = await service().rpc("request_brand_edit", {
    p_user: user.id,
    p_brand: parsed.data.brand,
    p_tagline: parsed.data.tagline,
    p_description: parsed.data.description,
  });
  if (error)
    return { error: "Perubahan belum dapat diajukan. Periksa status brand." };
  revalidatePath(`/dashboard/brand/${parsed.data.brand}`);
  return {
    success:
      "Perubahan diajukan untuk review. Profil publik tetap memakai data yang sudah disetujui.",
  };
}
