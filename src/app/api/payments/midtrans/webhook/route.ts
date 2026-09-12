import { midtransProvider } from "@/lib/payments/provider";
import { settlePayment } from "@/lib/payments/settle";
import { service } from "@/lib/supabase";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (
      !body ||
      typeof body.order_id !== "string" ||
      !/^pa-[a-f0-9-]{36}$/.test(body.order_id) ||
      typeof body.transaction_id !== "string" ||
      !/^[a-zA-Z0-9-]{1,100}$/.test(body.transaction_id)
    )
      return Response.json({ error: "Invalid order" }, { status: 400 });
    const { data } = await service()
      .from("payments")
      .select("provider")
      .eq("provider_order_id", body.order_id)
      .maybeSingle();
    if (data?.provider !== "midtrans")
      return Response.json({ error: "Unknown order" }, { status: 404 });
    const verified = await midtransProvider.verifyWebhook(body);
    if (verified.order !== body.order_id)
      return Response.json({ error: "Order mismatch" }, { status: 400 });
    await settlePayment(verified);
    return Response.json({ received: true });
  } catch (error) {
    console.error(
      "[webhook]",
      error instanceof Error ? error.message : "error",
    );
    return Response.json(
      { error: "Verification or settlement unavailable; retry notification." },
      { status: 503 },
    );
  }
}
