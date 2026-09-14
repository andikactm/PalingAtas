import "server-only";
import { service } from "../supabase";
import { guestSession } from "../guest";
import { isMock } from "./provider";
import { z } from "zod";
import { canManagePayment } from "./access";
import { retryablePayment } from "./recovery";
export async function paymentRecord(reference: string) {
  if (!z.uuid().safeParse(reference).success) return null;
  const { data, error } = await service()
    .from("payments")
    .select(
      "id,brand_id,public_reference,provider_order_id,provider,amount,status,purpose,checkout_url,guest_session_hash,payer_email,created_at",
    )
    .eq("public_reference", reference)
    .maybeSingle();
  if (error) throw error;
  return data;
}
export async function publicPayment(reference: string) {
  const p = await paymentRecord(reference);
  if (!p) return null;
  const db = service();
  const { data: b, error } = await db
    .from("brands")
    .select("id,slug,name,tagline,category_id,status,total_spend")
    .eq("id", p.brand_id)
    .single();
  if (error || !b) throw error;
  const [{ data: c }, { data: rank }] = await Promise.all([
    db.from("categories").select("name").eq("id", b.category_id).single(),
    db
      .from("all_time_leaderboard")
      .select("rank,category_rank")
      .eq("id", b.id)
      .maybeSingle(),
  ]);
  const sameSession = await guestSession()
    .then((s) => canManagePayment(p, s))
    .catch(() => false);
  return {
    reference: p.public_reference,
    status: p.status,
    amount: Number(p.amount),
    brand: {
      id: b.id,
      slug: b.slug,
      name: b.name,
      tagline: b.tagline,
      status: b.status,
      total_spend: Number(b.total_spend),
      category_name: c?.name || "",
      rank: rank?.rank || null,
      category_rank: rank?.category_rank || null,
    },
    checkout_url: sameSession ? p.checkout_url : null,
    can_manage_payment: sameSession,
    can_retry:
      ["active", "pending_payment", "submitted", "approved"].includes(
        b.status,
      ) && retryablePayment(p),
    mock: sameSession && p.provider === "mock" && isMock(),
  };
}
export type PublicPayment = NonNullable<
  Awaited<ReturnType<typeof publicPayment>>
>;
