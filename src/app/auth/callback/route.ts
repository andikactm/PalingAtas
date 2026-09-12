import { sessionClient } from "@/lib/supabase";
import { appUrl } from "@/lib/config";
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code");
  if (code) {
    const db = await sessionClient();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return Response.redirect(`${appUrl()}/dashboard`);
  }
  return Response.redirect(`${appUrl()}/auth/login`);
}
