import "server-only";
import { service } from "../supabase";
import type { VerifiedPayment } from "./provider";
import { revalidatePath } from "next/cache";
export async function settlePayment(value: VerifiedPayment) {
  const { data, error } = await service().rpc("settle_payment", {
    p_order: value.order,
    p_transaction: value.transaction,
    p_amount: value.amount,
    p_status: value.status,
    p_event: value.event,
  });
  if (error) throw error;
  revalidatePath("/", "layout");
  return data;
}
