import "server-only";
import { createHmac } from "node:crypto";
import { Resend } from "resend";
import { service } from "./supabase";
import { hashToken } from "./guest";
import { appUrl, currency } from "./config";
export async function sendReceipt(job: {
  id: string;
  payment_id: string;
  brand_id: string;
  recipient_email: string;
}) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    if (process.env.NODE_ENV !== "production")
      console.info("[development email]", {
        kind: "payment_receipt",
        brandId: job.brand_id,
      });
    return false;
  }
  const db = service();
  const { data: p } = await db
    .from("payments")
    .select("amount,status,purpose,public_reference")
    .eq("id", job.payment_id)
    .single();
  const { data: b } = await db
    .from("brands")
    .select("name,created_by")
    .eq("id", job.brand_id)
    .single();
  if (!p || !b || p.status !== "paid") return false;
  let claim = "";
  if (p.purpose === "initial" && !b.created_by && process.env.CRON_SECRET) {
    // An unpredictable 256-bit keyed token is stable across mail retries. Only its hash is stored.
    const epoch = Math.floor(Date.now() / (7 * 86400000));
    const token = createHmac("sha256", process.env.CRON_SECRET)
      .update(`brand-claim:${job.id}:${epoch}`)
      .digest("hex");
    const { error } = await db
      .from("brand_claim_tokens")
      .upsert(
        {
          brand_id: job.brand_id,
          email: job.recipient_email,
          token_hash: hashToken(token),
          expires_at: new Date((epoch + 1) * 7 * 86400000).toISOString(),
        },
        { onConflict: "token_hash", ignoreDuplicates: true },
      );
    if (error) throw error;
    // Fragment tokens never reach server access logs or Referer headers.
    claim = `\nKlaim pengelolaan opsional (kepemilikan ditinjau admin): ${appUrl()}/claim#token=${token}`;
  }
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: process.env.EMAIL_FROM,
      to: job.recipient_email,
      subject: "Pembayaran diterima — PalingAtas",
      text: `Pembayaran ${currency(p.amount)} untuk ${b.name} telah diterima.\n${appUrl()}/payment/${p.public_reference}${claim}`,
    },
    { idempotencyKey: job.id },
  );
  if (result.error) throw new Error("RECEIPT_DELIVERY_FAILED");
  return true;
}
