import { publicPayment } from "@/lib/payments/public-status";
import { guestError, rateLimit } from "@/lib/guest";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  try {
    await rateLimit(request, "payment-status", 120, 60);
    const data = await publicPayment((await params).reference);
    return Response.json(data || { error: "Pembayaran tidak ditemukan." }, {
      status: data ? 200 : 404,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return guestError(error);
  }
}
