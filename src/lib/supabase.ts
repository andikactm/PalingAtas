import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export const configured = () =>
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
export async function sessionClient() {
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll(values) {
          try {
            values.forEach(({ name, value, options }) =>
              jar.set(name, value, options),
            );
          } catch {
            /* Server Component refresh is handled by proxy. */
          }
        },
      },
    },
  );
}
export function service() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new Error("Database service is not configured");
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export async function currentUser() {
  if (!configured()) return null;
  const db = await sessionClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  return user;
}
export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/auth/login");
  return user;
}
export async function requireAdmin() {
  const user = await requireUser();
  const { data } = await service()
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (data?.role !== "admin") redirect("/dashboard");
  return user;
}
export async function ownedBrand(id: string, userId: string) {
  const db = service();
  const { data: member } = await db
    .from("brand_members")
    .select("role")
    .eq("brand_id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member) throw new Error("FORBIDDEN");
  const { data, error } = await db
    .from("brands")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}
