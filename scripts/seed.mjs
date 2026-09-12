import { createClient } from "@supabase/supabase-js";
if (
  process.env.NODE_ENV === "production" ||
  process.env.ALLOW_DEMO_SEED !== "true"
)
  throw new Error("Development only: set ALLOW_DEMO_SEED=true explicitly.");
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const owner = process.env.SEED_OWNER_ID;
if (!owner)
  throw new Error(
    "SEED_OWNER_ID required: existing local development auth user.",
  );
const { data: cats, error } = await db
  .from("categories")
  .select("id")
  .order("display_order");
if (error || !cats?.length) throw error || new Error("Apply migrations first");
for (let i = 0; i < 30; i++) {
  if (i > 0) await new Promise((resolve) => setTimeout(resolve, 6100)); // Respect database checkout rate limit.
  const slug = `demo-pendaki-${i + 1}`,
    name = `Demo Pendaki ${String(i + 1).padStart(2, "0")}`;
  const { data: existing } = await db
    .from("brands")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) continue;
  const { data: id, error } = await db.rpc("submit_brand", {
    p_user: owner,
    p_data: {
      slug,
      name,
      website_url: `https://${slug}.example.com`,
      normalized_domain: `${slug}.example.com`,
      tagline: "Fixture development. Bukan brand sungguhan.",
      description:
        "Brand fiktif untuk pengujian PalingAtas lokal. Tidak ada pembayaran sungguhan.",
      category_id: cats[i % cats.length].id,
    },
  });
  if (error) throw error;
  const { error: approve } = await db
    .from("brands")
    .update({ status: "approved", approved_at: new Date().toISOString() })
    .eq("id", id);
  if (approve) throw approve;
  const amount =
      i === 29 ? 10000 : Math.round(3000000 / (1 + i * 0.5) / 10000) * 10000,
    order = `demo-${crypto.randomUUID()}`;
  const { error: payment } = await db.from("payments").insert({
    brand_id: id,
    user_id: owner,
    provider: "mock",
    provider_order_id: order,
    purpose: "initial",
    amount,
  });
  if (payment) throw payment;
  const { error: settle } = await db.rpc("settle_payment", {
    p_order: order,
    p_transaction: order,
    p_amount: amount,
    p_status: "paid",
    p_event: order,
  });
  if (settle) throw settle;
}
console.log(
  "30 fictional development brands seeded through the settlement function.",
);
