import { guestGuard, guestError, limitedBody } from "@/lib/guest";
import { paymentRecord } from "@/lib/payments/public-status";
import { createGuestOrder, openCheckout } from "@/lib/payments/checkout";
import { z } from "zod";
import { guestTopupSchema } from "@/lib/validation";
import { recoverDomain, retryablePayment } from "@/lib/payments/recovery";
import { service } from "@/lib/supabase";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  try {
    const session = await guestGuard(request, "checkout");
    const { request_key, contact_email } = z
      .object({
        request_key: z.uuid(),
        contact_email: guestTopupSchema.shape.contact_email,
      })
      .strict()
      .parse(await (await limitedBody(request)).json());
    const p = await paymentRecord((await params).reference);
    if (!p) throw new Error("FORBIDDEN");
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
    if (!brand || ["suspended", "rejected"].includes(brand.status))
      return Response.json(
        { error: "Listing ini tidak dapat menerima pembayaran saat ini." },
        { status: 409 },
      );
    if (
      ["pending_payment", "submitted", "approved", "draft"].includes(
        brand.status,
      )
    )
      return await recoverDomain(
        brand.normalized_domain,
        session,
        contact_email,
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
          contact_email,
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
