import "server-only";
import { cookies } from "next/headers";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { service } from "./supabase";
import { assertOrigin } from "./http";
import { demoEnabled } from "./demo";
export const guestCookie = "pa_guest";
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function guestSession() {
  const value = (await cookies()).get(guestCookie)?.value;
  if (!value || !/^[a-f0-9]{64}$/.test(value))
    throw new Error("GUEST_SESSION_REQUIRED");
  return hashToken(value);
}
export async function beginGuest() {
  const jar = await cookies();
  if (!/^[a-f0-9]{64}$/.test(jar.get(guestCookie)?.value || ""))
    jar.set(guestCookie, randomBytes(32).toString("hex"), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
}
export async function rateLimit(
  request: Request,
  purpose: string,
  limit: number,
  seconds: number,
  session?: string,
) {
  // Only trust proxy-added headers behind the configured proxy.
  const ip = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")
    : process.env.TRUST_PROXY === "true"
      ? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      : "local";
  const secret =
    process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SERVICE_UNAVAILABLE");
  for (const identity of [ip || "unknown", ...(session ? [session] : [])]) {
    const key = createHmac("sha256", secret)
      .update(`${purpose}:${identity}`)
      .digest("hex");
    const { data, error } = await service().rpc("guest_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_seconds: seconds,
    });
    if (error) throw new Error("SERVICE_UNAVAILABLE");
    if (!data) throw new Error("RATE_LIMITED");
  }
}
export async function checkBot(token?: string) {
  if (!process.env.TURNSTILE_SECRET_KEY) return;
  if (!token) throw new Error("BOT_CHECK_REQUIRED");
  const result = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY,
        response: token,
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!result.ok || !(await result.json()).success)
    throw new Error("BOT_CHECK_REQUIRED");
}
export async function guestGuard(
  request: Request,
  purpose: string,
  limit = 20,
) {
  if (demoEnabled()) throw new Error("SERVICE_UNAVAILABLE");
  assertOrigin(request);
  const session = await guestSession();
  await rateLimit(request, purpose, limit, 600, session);
  return session;
}
export async function limitedBody(request: Request, max = 16384) {
  if (Number(request.headers.get("content-length")) > max)
    throw new Error("BODY_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), {
    headers: {
      "content-type": request.headers.get("content-type") || "application/json",
    },
  });
}
export function guestError(error: unknown) {
  const code = error instanceof Error ? error.message : "INVALID_REQUEST";
  const messages: Record<string, string> = {
    FORBIDDEN: "Akses ditolak.",
    GUEST_SESSION_REQUIRED: "Muat ulang halaman untuk melanjutkan checkout.",
    RATE_LIMITED:
      "Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.",
    BOT_CHECK_REQUIRED: "Verifikasi anti-bot diperlukan.",
    BODY_TOO_LARGE: "Ukuran formulir atau logo terlalu besar.",
    SERVICE_UNAVAILABLE: "Checkout belum tersedia. Coba sebentar lagi.",
    PAYMENT_CONFIGURATION_REQUIRED:
      "Pembayaran belum dapat dibuat. Silakan coba lagi.",
  };
  return Response.json(
    {
      error:
        messages[code] ||
        "Periksa data brand, email, logo, dan jumlah minimal Rp10.000.",
    },
    {
      status:
        code === "FORBIDDEN"
          ? 403
          : code === "RATE_LIMITED"
            ? 429
            : [
                  "SERVICE_UNAVAILABLE",
                  "PAYMENT_CONFIGURATION_REQUIRED",
                ].includes(code)
              ? 503
              : 400,
    },
  );
}
