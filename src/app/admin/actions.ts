"use server";
import { requireAdmin, service } from "@/lib/supabase";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function reviewClaim(_: unknown, form: FormData) {
  const admin = await requireAdmin();
  const p = z
    .object({
      claim: z.uuid(),
      approve: z.enum(["yes", "no"]),
      reason: z.string().trim().min(5).max(1000),
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Isi keputusan dan alasan verifikasi." };
  const { error } = await service().rpc("review_brand_claim", {
    p_admin: admin.id,
    p_claim: p.data.claim,
    p_approve: p.data.approve === "yes",
    p_reason: p.data.reason,
  });
  if (error) return { error: "Klaim belum dapat diproses." };
  revalidatePath("/", "layout");
  return { success: "Keputusan klaim disimpan dan diaudit." };
}
export async function reviewEdit(_: unknown, form: FormData) {
  const admin = await requireAdmin();
  const p = z
    .object({
      revision: z.uuid(),
      approve: z.enum(["yes", "no"]),
      reason: z.string().trim().min(5).max(1000),
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Pilih keputusan dan isi alasan." };
  const { error } = await service().rpc("review_brand_edit", {
    p_admin: admin.id,
    p_revision: p.data.revision,
    p_approve: p.data.approve === "yes",
    p_reason: p.data.reason,
  });
  if (error) return { error: "Review belum berhasil atau sudah diproses." };
  revalidatePath("/", "layout");
  return { success: "Review perubahan tersimpan." };
}
export async function moderate(_: unknown, form: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      brand: z.uuid(),
      action: z.enum([
        "approve",
        "reject",
        "suspend",
        "unsuspend",
        "verify",
        "unverify",
        "category",
      ]),
      reason: z.string().trim().min(5).max(1000),
      category: z.union([z.uuid(), z.literal("")]),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return { error: "Pilih tindakan dan isi alasan minimal 5 karakter." };
  const b = parsed.data;
  const { error } = await service().rpc("moderate_brand", {
    p_admin: admin.id,
    p_brand: b.brand,
    p_action: b.action,
    p_reason: b.reason,
    p_category: b.category || null,
  });
  if (error)
    return {
      error:
        "Transisi status tidak diizinkan atau data berubah. Muat ulang dan coba lagi.",
    };
  revalidatePath("/", "layout");
  return { success: "Perubahan disimpan dan diaudit." };
}
export async function editCategory(_: unknown, form: FormData) {
  const admin = await requireAdmin();
  const p = z
    .object({
      id: z.uuid(),
      name: z.string().trim().min(2).max(80),
      description: z.string().max(500),
      order: z.coerce.number().int().min(0).max(1000),
    })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Data kategori tidak valid." };
  const { error } = await service().rpc("update_category", {
    p_admin: admin.id,
    p_id: p.data.id,
    p_name: p.data.name,
    p_description: p.data.description,
    p_order: p.data.order,
    p_active: form.get("active") === "on",
  });
  if (error) return { error: "Kategori belum dapat diperbarui." };
  revalidatePath("/", "layout");
  return { success: "Kategori diperbarui." };
}
