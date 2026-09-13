import "server-only";
import { service } from "../supabase";
import { assertOrigin } from "../http";
import { midtransProvider } from "./provider";

// Called only after domain recovery authorizes payment access and the
// authenticated Midtrans API reports 404 (no payment method selected).
export async function refreshUnchargedSnap(order: string, request: Request) {
  const origin = assertOrigin(request);
  const db = service();
  // Atomically take a short lease. Concurrent recovery requests must not
  // repeatedly rotate tokens. Recent initializations retain their current URL.
  const { data: p, error } = await db
    .from("payments")
    .update({ updated_at: new Date().toISOString() })
    .eq("provider_order_id", order)
    .eq("provider", "midtrans")
    .in("status", ["created", "pending"])
    .lt("updated_at", new Date(Date.now() - 15 * 60 * 1000).toISOString())
    .select("amount,public_reference,updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!p) return;
  try {
    // Midtrans supports replacing a Snap token using the SAME order ID.
    // The financial order, amount, public reference and payer remain unchanged.
    const checkout = await midtransProvider.createPayment(
      order,
      Number(p.amount),
      p.public_reference,
      origin,
    );
    const { error: saveError } = await db
      .from("payments")
      .update({ checkout_url: checkout.url })
      .eq("provider_order_id", order)
      .eq("updated_at", p.updated_at)
      .in("status", ["created", "pending"]);
    if (saveError) throw saveError;
  } catch {
    // Preserve the order if provider refresh fails; never create a new charge
    // or mark an unknown transaction failed/paid on this evidence.
    console.error("[checkout] Snap refresh deferred");
  }
}
