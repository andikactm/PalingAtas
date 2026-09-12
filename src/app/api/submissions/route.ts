import { guestGuard, guestError, limitedBody, checkBot } from "@/lib/guest";
import { guestSubmissionSchema, safeWebsite } from "@/lib/validation";
import { uploadLogo } from "@/lib/logo";
import { service } from "@/lib/supabase";
import { createGuestOrder, openCheckout } from "@/lib/payments/checkout";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const session = await guestGuard(request, "checkout");
    const form = await (await limitedBody(request, 3 * 1024 * 1024)).formData();
    const logo = form.get("logo");
    form.delete("logo");
    const data = guestSubmissionSchema.parse(Object.fromEntries(form));
    await checkBot(data.bot_token);
    const db = service();
    const { data: existingOrder } = await db
      .from("payments")
      .select("public_reference,guest_session_hash")
      .eq("request_key", data.request_key)
      .maybeSingle();
    if (existingOrder) {
      if (existingOrder.guest_session_hash !== session)
        throw new Error("FORBIDDEN");
      return Response.json({
        url: `/payment/${existingOrder.public_reference}`,
      });
    }
    const website = safeWebsite(data.website);
    async function duplicate() {
      const { data: existing } = await db
        .from("brands")
        .select("slug,status")
        .eq("normalized_domain", website.domain)
        .maybeSingle();
      return Response.json(
        {
          error:
            existing?.status === "active"
              ? "Brand ini sudah ada di PalingAtas."
              : "Domain ini sudah diajukan. Lanjutkan melalui halaman pembayaran sebelumnya atau hubungi pengelola.",
          slug: existing?.status === "active" ? existing.slug : undefined,
        },
        { status: 409 },
      );
    }
    const { data: found } = await db
      .from("brands")
      .select("id")
      .eq("normalized_domain", website.domain)
      .maybeSingle();
    if (found) return duplicate();
    if (!(logo instanceof File) || !logo.size) throw new Error("INVALID_LOGO");
    const id = crypto.randomUUID();
    const logoPath = await uploadLogo(logo, id);
    let result;
    try {
      result = await createGuestOrder(
        {
          ...data,
          id,
          slug: `${
            data.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "") || "brand"
          }-${id.slice(0, 8)}`,
          website_url: website.url,
          normalized_domain: website.domain,
          logo_path: logoPath,
        },
        null,
        data.amount,
        data.contact_email,
        session,
        data.request_key,
      );
    } catch (error) {
      await db.storage.from("brand-logos").remove([logoPath]);
      if ((error as { code?: string }).code === "23505") return duplicate();
      throw error;
    }
    if (result.reused) await db.storage.from("brand-logos").remove([logoPath]);
    return Response.json(await openCheckout(result, request));
  } catch (error) {
    return guestError(error);
  }
}
