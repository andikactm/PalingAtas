import { configured, service } from "@/lib/supabase";
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path");
  if (
    !configured() ||
    !path ||
    !/^[-a-f0-9]{36}\/[-a-f0-9]{36}\.webp$/.test(path)
  )
    return new Response(null, { status: 404 });
  const { data } = await service()
    .from("brands")
    .select("id")
    .eq("logo_path", path)
    .eq("status", "active")
    .limit(1);
  if (!data?.length) return new Response(null, { status: 404 });
  const { data: file, error } = await service()
    .storage.from("brand-logos")
    .download(path);
  if (error || !file) return new Response(null, { status: 404 });
  return new Response(file, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
