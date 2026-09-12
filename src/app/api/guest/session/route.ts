import { beginGuest, rateLimit, guestError } from "@/lib/guest";
import { assertOrigin } from "@/lib/http";
import { demoEnabled } from "@/lib/demo";
export async function POST(request: Request) {
  try {
    assertOrigin(request);
    if (demoEnabled()) return Response.json({ ok: true });
    await rateLimit(request, "session", 120, 60);
    await beginGuest();
    return Response.json({ ok: true });
  } catch (error) {
    return guestError(error);
  }
}
