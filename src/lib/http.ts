import "server-only";
import { appUrl } from "./config";
export function assertOrigin(request: Request) {
  let expected: string;
  if (process.env.VERCEL === "1") {
    // Vercel overwrites X-Forwarded-Host with the routed public host. Never
    // trust this header on arbitrary self-hosted deployments, or trust Origin
    // itself as the destination. Canonical URL settings can differ from aliases.
    const host =
      request.headers.get("x-forwarded-host") || request.headers.get("host");
    if (!host || !/^[a-z0-9.-]+(?::[0-9]+)?$/i.test(host))
      throw new Error("FORBIDDEN");
    expected = new URL(`https://${host}`).origin;
  } else expected = new URL(appUrl()).origin;
  if (request.headers.get("origin") !== expected) throw new Error("FORBIDDEN");
  return expected;
}
export function apiError(error: unknown) {
  console.error(
    "[request failed]",
    error instanceof Error ? error.message : "Unknown",
  );
  return Response.json(
    {
      error:
        error instanceof Error && error.message === "FORBIDDEN"
          ? "Akses ditolak."
          : "Permintaan belum berhasil. Silakan coba lagi.",
    },
    {
      status:
        error instanceof Error && error.message === "FORBIDDEN" ? 403 : 400,
    },
  );
}
