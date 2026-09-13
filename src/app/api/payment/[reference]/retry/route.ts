import { guestGuard, guestError, limitedBody } from "@/lib/guest";
import { paymentRecord } from "@/lib/payments/public-status";
import { createGuestOrder, openCheckout } from "@/lib/payments/checkout";
import { z } from "zod";
import { canManagePayment } from "@/lib/payments/access";
import { recoverDomain, retryablePayment } from "@/lib/payments/recovery";
import { service } from "@/lib/supabase";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  try {
    const session = await guestGuard(request, "checkout");
    const { request_key } = z
      .object({ request_key: z.uuid() })
      .strict()
      .parse(await (await limitedBody(request)).json());
    const p = await paymentRecord((await params).reference);
    if (!p || !(await canManagePayment(p, session)))
      throw new Error("FORBIDDEN");
    if (!retryablePayment(p))
      return Response.json(
        {
          error:
            "Pembayaran masih diproses. Periksa status sebelum mencoba lagi.",
        },
        { status: 409 },
      );
    const { data: brand, error } = await service()
      .from("brands")
      .select("status,normalized_domain")
      .eq("id", p.brand_id)
      .single();
    if (error) throw error;
    if (brand?.status === "pending_payment")
      return await recoverDomain(
        brand.normalized_domain,
        session,
        p.payer_email,
        p.amount,
        request_key,
        request,
      );
    return Response.json(
      await openCheckout(
        await createGuestOrder(
          {},
          p.brand_id,
          p.amount,
          p.payer_email,
          session,
          request_key,
        ),
        request,
      ),
    );
  } catch (error) {
    return guestError(error);
  }
}
