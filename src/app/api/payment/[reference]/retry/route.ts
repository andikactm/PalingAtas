import { guestGuard, guestError, limitedBody } from "@/lib/guest";
import { paymentRecord } from "@/lib/payments/public-status";
import { createGuestOrder, openCheckout } from "@/lib/payments/checkout";
import { z } from "zod";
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
    if (!p || p.guest_session_hash !== session) throw new Error("FORBIDDEN");
    if (!["expired", "failed", "denied", "cancelled"].includes(p.status))
      return Response.json(
        {
          error:
            "Pembayaran masih diproses. Periksa status sebelum mencoba lagi.",
        },
        { status: 409 },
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
