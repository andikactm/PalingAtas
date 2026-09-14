import { guestGuard, limitedBody } from "@/lib/guest";
import { paymentRecord } from "@/lib/payments/public-status";
import { canManagePayment } from "@/lib/payments/access";
import { currentUser, ownedBrand, service } from "@/lib/supabase";
import { midtransProvider, paymentProviderName } from "@/lib/payments/provider";
import { settlePayment } from "@/lib/payments/settle";
import { assertOrigin, apiError } from "@/lib/http";
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    const body = await (await limitedBody(request)).json();
    let p;
    if (body.reference) {
      const session = await guestGuard(request, "payment-check", 60);
      p = await paymentRecord(body.reference);
      if (!p || !(await canManagePayment(p, session)))
        throw new Error("FORBIDDEN");
    } else {
      const user = await currentUser();
      if (!user) return new Response(null, { status: 401 });
      const result = await service()
        .from("payments")
        .select("*")
        .eq("provider_order_id", body.order)
        .single();
      p = result.data;
      if (!p) throw new Error("FORBIDDEN");
      await ownedBrand(p.brand_id, user.id);
    }
    const order = p.provider_order_id;

    if (p.provider === "midtrans" && paymentProviderName() === "midtrans") {
      const verified = await midtransProvider.getPaymentStatus(order);
      if (verified.order !== order) throw new Error("PAYMENT_MISMATCH");
      await settlePayment(verified);
    }
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
