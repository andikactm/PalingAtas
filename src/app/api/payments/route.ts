import { service } from "@/lib/supabase";
import { guestGuard, guestError, limitedBody, checkBot } from "@/lib/guest";
import { guestTopupSchema } from "@/lib/validation";
import { getRequiredSpendForRank } from "@/lib/data";
import { createGuestOrder, openCheckout } from "@/lib/payments/checkout";
import { recoverDomain } from "@/lib/payments/recovery";
export async function POST(request: Request) {
  try {
    const session = await guestGuard(request, "checkout");
    const body = guestTopupSchema.parse(
      await (await limitedBody(request)).json(),
    );
    await checkBot(body.bot_token);
    const { data: brand, error } = await service()
      .from("brands")
      .select("id,status,normalized_domain")
      .eq("id", body.brand_id)
      .maybeSingle();
    if (error) throw error;
    if (!brand || ["suspended", "rejected"].includes(brand.status))
      return Response.json(
        { error: "Brand belum aktif atau sedang dinonaktifkan." },
        { status: 403 },
      );
    if (brand.status !== "active") {
      if (body.rank || body.scope)
        return Response.json(
          { error: "Target ranking tersedia untuk brand aktif." },
          { status: 400 },
        );
      return await recoverDomain(
        brand.normalized_domain,
        session,
        body.contact_email,
        body.amount,
        body.request_key,
        request,
      );
    }
    const target =
      body.rank && body.scope
        ? await getRequiredSpendForRank(brand.id, body.scope, body.rank)
        : null;
    if (body.rank && (!target || target.state === "achieved"))
      return Response.json(
        { error: "Target sudah tercapai atau tidak tersedia." },
        { status: 409 },
      );
    if (target && target.additional !== body.amount)
      return Response.json(
        {
          code: "TARGET_CHANGED",
          amount: target.additional,
          error: "Leaderboard berubah. Konfirmasi ulang jumlah terbaru.",
        },
        { status: 409 },
      );
    return Response.json(
      await openCheckout(
        await createGuestOrder(
          {},
          brand.id,
          body.amount,
          body.contact_email,
          session,
          body.request_key,
        ),
        request,
      ),
    );
  } catch (error) {
    return guestError(error);
  }
}
