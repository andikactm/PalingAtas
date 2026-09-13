import "server-only";
import { service } from "../supabase";
export async function canManagePayment(
  p: { id: string; guest_session_hash: string | null },
  session: string,
) {
  if (p.guest_session_hash === session) return true;
  const { data, error } = await service()
    .from("guest_payment_access")
    .select("payment_id")
    .eq("payment_id", p.id)
    .eq("session_hash", session)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
