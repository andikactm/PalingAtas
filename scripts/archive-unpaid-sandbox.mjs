import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
const { values } = parseArgs({
  options: {
    apply: { type: "boolean", default: false },
    brand: { type: "string" },
    reason: { type: "string" },
  },
});
try {
  if (process.env.MIDTRANS_IS_PRODUCTION === "true")
    throw new Error("Sandbox configuration required");
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  if (values.apply) {
    if (
      process.env.ALLOW_SANDBOX_CLEANUP !== "true" ||
      !/^[a-f0-9-]{36}$/.test(values.brand || "") ||
      (values.reason || "").trim().length < 5
    )
      throw new Error(
        "Apply requires ALLOW_SANDBOX_CLEANUP=true, --brand UUID and --reason",
      );
    const { error } = await db.rpc("archive_unpaid_sandbox", {
      p_brand: values.brand,
      p_reason: values.reason,
    });
    if (error)
      throw new Error(
        "Archive refused: brand must be stale, ownerless, unpaid and sandbox-only, with no usable checkout",
      );
    console.log(
      "Archived",
      values.brand,
      "— all brand and financial records retained; domain remains reserved.",
    );
  } else {
    const { data, error } = await db
      .from("brands")
      .select(
        "id,name,created_at,payments(status,provider_environment,checkout_url,created_at),brand_members(user_id),spend_adjustments(id)",
      )
      .eq("status", "pending_payment")
      .eq("total_spend", 0)
      .is("created_by", null)
      .lt("created_at", new Date(Date.now() - 86400000).toISOString())
      .order("created_at")
      .limit(100);
    if (error)
      throw new Error(
        "Cannot inspect archive candidates; check connection and migrations",
      );
    const eligible = (data || []).filter(
      (b) =>
        !b.brand_members.length &&
        !b.spend_adjustments.length &&
        b.payments.every(
          (p) =>
            ["mock", "sandbox"].includes(p.provider_environment) &&
            !["paid", "refunded"].includes(p.status) &&
            (!["created", "pending"].includes(p.status) ||
              (!p.checkout_url &&
                Date.parse(p.created_at) < Date.now() - 900000)),
        ),
    );
    console.log(
      "DRY RUN — no writes. Eligible stale unpaid sandbox submissions:",
    );
    for (const b of eligible) console.log(b.id, b.name);
    console.log(
      eligible.length,
      "eligible among the oldest 100 pending submissions. Unknown historical Midtrans environments are excluded.",
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Archive failed");
  process.exitCode = 1;
}
