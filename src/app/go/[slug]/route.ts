import { after } from "next/server";
import { brandProfile } from "@/lib/data";
import { service, configured } from "@/lib/supabase";
import { safeWebsite } from "@/lib/validation";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const b = await brandProfile((await params).slug);
  if (!b || b.status !== "active")
    return new Response("Brand tidak tersedia.", { status: 404 });
  let target: string;
  try {
    target = safeWebsite(b.website_url).url;
  } catch {
    return new Response("Website belum tersedia.", { status: 404 });
  }
  if (configured())
    after(async () => {
      try {
        let referrer: string | null = null;
        try {
          const ref = request.headers.get("referer");
          if (ref) referrer = new URL(ref).origin;
        } catch {}
        const { error } = await service().rpc("record_click", {
          p_brand: b.id,
          p_referrer: referrer,
        });
        if (error) console.error("[click] insertion failed");
      } catch {
        console.error("[click] unavailable");
      }
    });
  return new Response(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "no-store" },
  });
}
