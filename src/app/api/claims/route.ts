import { currentUser, service } from "@/lib/supabase";
import { assertOrigin } from "@/lib/http";
import { hashToken, limitedBody, guestError, rateLimit } from "@/lib/guest";
import { z } from "zod";
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    await rateLimit(request, "claim", 10, 600);
    const user = await currentUser();
    if (!user?.email || !user.email_confirmed_at)
      return Response.json(
        {
          error:
            "Masuk dengan email kontak yang sudah dikonfirmasi untuk mengajukan klaim.",
        },
        { status: 401 },
      );
    const { token } = z
      .object({ token: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .parse(await (await limitedBody(request)).json());
    const { error } = await service().rpc("redeem_brand_claim", {
      p_hash: hashToken(token),
      p_user: user.id,
      p_email: user.email,
    });
    if (error)
      return Response.json(
        {
          error:
            "Link klaim tidak valid, sudah dipakai, kedaluwarsa, atau email tidak cocok.",
        },
        { status: 400 },
      );
    return Response.json({ ok: true });
  } catch (error) {
    return guestError(error);
  }
}
