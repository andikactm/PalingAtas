import { limitedBody } from "@/lib/guest";
import { service } from "@/lib/supabase";
import { settlePayment } from "@/lib/payments/settle";
import {
  InvalidIpaymuCallback,
  ipaymuConfig,
  verifyIpaymuCallback,
} from "@/lib/payments/providers/ipaymu";
export const runtime = "nodejs";

export async function POST(request: Request) {
  let verified;
  try {
    const contentType = request.headers
      .get("content-type")
      ?.split(";")[0]
      .trim();
    const bounded = await limitedBody(request, 65536);
    let body: unknown;
    if (contentType === "application/json") body = await bounded.json();
    else if (contentType === "application/x-www-form-urlencoded") {
      const params = new URLSearchParams(await bounded.text());
      if (new Set(params.keys()).size !== [...params.keys()].length)
        throw new Error("INVALID_BODY");
      body = Object.fromEntries(params);
    } else
      return Response.json(
        { error: "Unsupported content type" },
        { status: 415 },
      );
    verified = verifyIpaymuCallback(body, request.headers);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "PAYMENT_CONFIGURATION_REQUIRED"
    )
      return Response.json(
        { error: "Callback temporarily unavailable" },
        { status: 503 },
      );
    return Response.json(
      { error: "Invalid callback" },
      { status: error instanceof InvalidIpaymuCallback ? 401 : 400 },
    );
  }
  try {
    const db = service();
    const { data: p, error } = await db
      .from("payments")
      .select(
        "id,provider,provider_environment,provider_metadata,amount,status,provider_transaction_id",
      )
      .eq("provider_order_id", verified.order)
      .maybeSingle();
    if (error) throw error;
    if (!p || p.provider !== "ipaymu")
      return Response.json({ error: "Unknown order" }, { status: 404 });
    const environment =
      ipaymuConfig().environment === "sandbox" ? "sandbox" : "live";
    if (
      p.provider_environment !== environment ||
      Number(p.amount) !== verified.amount ||
      (p.provider_metadata?.session_id &&
        p.provider_metadata.session_id !== verified.session) ||
      (p.provider_transaction_id &&
        p.provider_transaction_id !== verified.transaction)
    )
      return Response.json({ error: "Payment mismatch" }, { status: 409 });
    if (verified.status === "paid") {
      // Duplicate callbacks are acknowledged; concurrency is still serialized by
      // settle_payment's row/advisory locks and unique transaction/event ledger.
      if (!["paid", "refunded"].includes(p.status))
        await settlePayment(verified);
    } else {
      // Non-paid notifications record state only, never invoke spend settlement.
      // Conditional update prevents a late pending/expired callback undoing paid.
      const { error: updateError } = await db
        .from("payments")
        .update({
          status: verified.status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", p.id)
        .in("status", ["created", "pending"]);
      if (updateError) throw updateError;
    }
    return Response.json({ received: true });
  } catch {
    console.error("[ipaymu callback] processing deferred");
    return Response.json(
      { error: "Callback temporarily unavailable" },
      { status: 503 },
    );
  }
}
