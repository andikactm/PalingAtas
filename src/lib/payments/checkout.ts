import "server-only";
import { service } from "../supabase";
import { isMock, provider } from "./provider";
import { assertOrigin } from "../http";
export const paymentEnvironment = () =>
  isMock()
    ? "mock"
    : process.env.MIDTRANS_IS_PRODUCTION === "true"
      ? "live"
      : "sandbox";
export async function openCheckout(
  result: {
    reference: string;
    order: string;
    reused: boolean;
  },
  request: Request,
) {
  // Reuse the validated destination for redirects; never accept a client URL.
  const origin = assertOrigin(request);
  const db = service();
  if (result.reused)
    return { url: `/payment/${result.reference}`, reference: result.reference };
  const { data: p, error } = await db
    .from("payments")
    .select("amount")
    .eq("public_reference", result.reference)
    .single();
  if (error || !p) throw new Error("SERVICE_UNAVAILABLE");
  try {
    const checkout = await provider().createPayment(
      result.order,
      p.amount,
      result.reference,
      origin,
    );
    const { error: saveError } = await db
      .from("payments")
      .update({ checkout_url: checkout.url, status: "pending" })
      .eq("public_reference", result.reference)
      .eq("status", "created");
    if (saveError) throw saveError;
    return { url: checkout.url, reference: result.reference };
  } catch {
    console.error("[checkout] provider setup pending", {
      reference: result.reference,
    });
    return { url: `/payment/${result.reference}`, reference: result.reference };
  }
}
export async function createGuestOrder(
  data: Record<string, unknown>,
  brand: string | null,
  amount: number,
  email: string,
  session: string,
  requestKey: string,
) {
  const { data: result, error } = await service().rpc("create_guest_checkout", {
    p_data: {
      ...data,
      provider: isMock() ? "mock" : "midtrans",
      provider_environment: paymentEnvironment(),
    },
    p_brand: brand,
    p_amount: amount,
    p_order: `pa-${crypto.randomUUID()}`,
    p_reference: crypto.randomUUID(),
    p_session: session,
    p_request: requestKey,
    p_email: email,
  });
  if (error) throw error;
  return result as {
    reference: string;
    order: string;
    brand_id: string;
    reused: boolean;
  };
}
