import "server-only";
import { service } from "../supabase";
import { isMock, provider, paymentProviderName } from "./provider";
import { ipaymuConfig } from "./providers/ipaymu";
import { assertOrigin } from "../http";
export const paymentEnvironment = () =>
  isMock()
    ? "mock"
    : paymentProviderName() === "ipaymu"
      ? ipaymuConfig().environment === "sandbox"
        ? "sandbox"
        : "live"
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
  const { data: p, error } = await db
    .from("payments")
    .select("amount,status,checkout_url")
    .eq("public_reference", result.reference)
    .single();
  if (error || !p) throw new Error("SERVICE_UNAVAILABLE");
  if (result.reused)
    return {
      url:
        ["created", "pending"].includes(p.status) && p.checkout_url
          ? p.checkout_url
          : `/payment/${result.reference}`,
      reference: result.reference,
    };
  try {
    const checkout = await provider().createPayment(
      result.order,
      p.amount,
      result.reference,
      origin,
    );
    const { error: saveError } = await db
      .from("payments")
      .update({
        checkout_url: checkout.url,
        status: "pending",
        ...(checkout.metadata ? { provider_metadata: checkout.metadata } : {}),
      })
      .eq("public_reference", result.reference)
      .eq("status", "created");
    if (saveError) throw saveError;
    return { url: checkout.url, reference: result.reference };
  } catch {
    console.error("[checkout] provider setup pending", {
      reference: result.reference,
    });
    return {
      url: `/payment/${result.reference}`,
      reference: result.reference,
      error: "Pembayaran belum dapat dibuat. Silakan coba lagi.",
    };
  }
}
export async function createGuestOrder(
  data: Record<string, unknown>,
  brand: string | null,
  amount: number,
  email: string | null,
  session: string,
  requestKey: string,
) {
  const { data: result, error } = await service().rpc("create_guest_checkout", {
    p_data: {
      ...data,
      provider: paymentProviderName(),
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
  if (result?.action === "unavailable" || result?.action === "missing")
    throw new Error("BRAND_UNAVAILABLE");
  return result as {
    reference: string;
    order: string;
    brand_id: string;
    reused: boolean;
  };
}
