import "server-only";
import { service } from "../supabase";
import { paymentProviderName, midtransProvider } from "./provider";
import { openCheckout, paymentEnvironment } from "./checkout";
import { settlePayment } from "./settle";
import { refreshUnchargedSnap } from "./refresh-snap";

type Recovery = {
  action: "resume" | "created" | "unavailable" | "missing";
  name?: string;
  slug?: string;
  reference: string;
  order: string;
  brand_id: string;
  amount: number;
  provider?: string;
  status?: string;
  reused: boolean;
};
export async function recoverDomain(
  domain: string,
  session: string,
  email: string | null,
  amount: number,
  requestKey: string,
  request: Request,
) {
  const recover = async () => {
    const { data, error } = await service().rpc("recover_guest_checkout", {
      p_domain: domain,
      p_session: session,
      p_email: email,
      p_amount: amount,
      p_provider: paymentProviderName(),
      p_environment: paymentEnvironment(),
      p_order: `pa-${crypto.randomUUID()}`,
      p_reference: crypto.randomUUID(),
      p_request: requestKey,
    });
    if (error) throw error;
    return data as Recovery;
  };
  let result = await recover();
  if (
    result.action === "resume" &&
    paymentProviderName() === "midtrans" &&
    result.provider === "midtrans" &&
    ["created", "pending"].includes(result.status || "")
  ) {
    // A missed webhook must not trap an expired order. A timeout / 404 does
    // not prove expiry: Snap may not have a selected payment method yet.
    let verified;
    try {
      verified = await midtransProvider.getPaymentStatus(result.order);
    } catch (error) {
      const midtransError = error as {
        httpStatusCode?: number;
        ApiResponse?: { status_code?: string };
      };
      if (
        midtransError?.httpStatusCode === 404 ||
        midtransError?.ApiResponse?.status_code === "404"
      )
        await refreshUnchargedSnap(result.order, request);
      // A timeout retains the existing order without rotating its token.
    }
    if (
      verified &&
      verified.order === result.order &&
      ["paid", "expired", "failed", "denied", "cancelled"].includes(
        verified.status,
      )
    ) {
      await settlePayment(verified);
      if (verified.status === "paid")
        return Response.json({
          url: `/payment/${result.reference}`,
          reference: result.reference,
        });
      result = await recover();
    }
  }
  if (result.action === "created" || result.action === "resume")
    return Response.json(await openCheckout(result, request));
  return Response.json(
    {
      error: "Listing ini tidak dapat menerima pembayaran saat ini.",
    },
    { status: 409 },
  );
}

export function retryablePayment(p: {
  status: string;
  checkout_url: string | null;
  created_at: string;
}) {
  return (
    ["expired", "failed", "denied", "cancelled"].includes(p.status) ||
    (["created", "pending"].includes(p.status) &&
      !p.checkout_url &&
      Date.parse(p.created_at) < Date.now() - 15 * 60 * 1000)
  );
}
