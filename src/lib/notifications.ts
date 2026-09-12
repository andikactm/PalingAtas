import "server-only";
import { Resend } from "resend";
import { service } from "./supabase";
import { getRequiredSpendForRank, brandRanks } from "./data";
import { appUrl, currency } from "./config";
import { sendReceipt } from "./receipts";
export async function sendNotifications() {
  const db = service();
  const { data: jobs, error } = await db.rpc("claim_notifications");
  if (error) throw error;
  let sent = 0;
  for (const job of jobs || []) {
    try {
      if (job.kind === "payment_receipt") {
        const delivered = await sendReceipt(job);
        await db
          .from("notification_outbox")
          .update(
            delivered ? { sent_at: new Date().toISOString() } : { attempts: 0 },
          )
          .eq("id", job.id);
        if (delivered) sent++;
        continue;
      }
      if (!job.user_id) continue;
      const {
        data: { user },
      } = await db.auth.admin.getUserById(job.user_id);
      if (!user?.email) continue;
      const { data: b } = await db
        .from("brands")
        .select("name,total_spend")
        .eq("id", job.brand_id)
        .single();
      if (!b) continue;
      const scope = job.scope === "category" ? "category" : "overall";
      if (job.kind === "position_lost") {
        const { data: recent } = await db
          .from("notification_outbox")
          .select("id")
          .eq("brand_id", job.brand_id)
          .eq("user_id", job.user_id)
          .eq("scope", scope)
          .eq("kind", "position_lost")
          .gte("sent_at", new Date(Date.now() - 30 * 60 * 1000).toISOString())
          .limit(1);
        if (recent?.length) continue; // Lease expires; retry later rather than emailing across a dedupe-bucket boundary.
      }
      const ranks = await brandRanks(job.brand_id);
      const current =
        scope === "overall" ? ranks.all?.rank : ranks.all?.category_rank;
      const target =
        job.kind === "position_lost"
          ? await getRequiredSpendForRank(
              job.brand_id,
              scope,
              job.previous_rank,
            )
          : null;
      if (
        job.kind === "position_lost" &&
        (!current || target?.state === "achieved")
      ) {
        await db
          .from("notification_outbox")
          .update({ sent_at: new Date().toISOString() })
          .eq("id", job.id);
        continue;
      }
      const text =
        job.kind === "brand_approved"
          ? `${b.name} sudah disetujui. Mulai mendaki dari Rp10.000.\n${appUrl()}/dashboard/brand/${job.brand_id}`
          : `Posisi ${b.name} berubah: #${job.previous_rank} → #${current || job.current_rank} ${scope}.\nTotalmu ${currency(b.total_spend)}. ${target?.state === "available" ? `Threshold saat ini ${currency(target.target_total)}. Tambah ${currency(target.additional)} untuk estimasi merebut kembali #${job.previous_rank}.` : "Target sebelumnya sudah tercapai kembali."}\nPosisi akhir mengikuti seluruh pembayaran berhasil.\n${appUrl()}/dashboard/brand/${job.brand_id}`;
      if (process.env.RESEND_API_KEY) {
        const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
          {
            from: process.env.EMAIL_FROM!,
            to: user.email,
            subject:
              job.kind === "brand_approved"
                ? "Brand kamu siap mendaki — PalingAtas"
                : "Posisi pendakianmu berubah — PalingAtas",
            text,
          },
          { idempotencyKey: job.id },
        );
        if (result.error) throw new Error(result.error.message);
      } else if (process.env.NODE_ENV !== "production") {
        console.info("[development email]", {
          kind: job.kind,
          brandId: job.brand_id,
        });
      } else throw new Error("Resend not configured");
      await db
        .from("notification_outbox")
        .update({ sent_at: new Date().toISOString() })
        .eq("id", job.id);
      sent++;
    } catch (error) {
      console.error(
        "[notification]",
        error instanceof Error ? error.message : "failed",
      );
    }
  }
  return sent;
}
