import "server-only";
import { appUrl } from "./config";
export function assertOrigin(request: Request) {
  if (request.headers.get("origin") !== new URL(appUrl()).origin)
    throw new Error("FORBIDDEN");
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
