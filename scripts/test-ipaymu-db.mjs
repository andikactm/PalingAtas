import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
export async function testIpaymuDatabase(q, category) {
  const id = randomUUID(),
    domain = `${id}.example.test`;
  const profile = {
    id,
    slug: `ipaymu-${id}`,
    name: "iPaymu test",
    tagline: "Original",
    description: "Integration fixture",
    website_url: `https://${domain}`,
    normalized_domain: domain,
    category_id: category,
    provider: "ipaymu",
    provider_environment: "sandbox",
  };
  const create = async (brand, amount, email = null) =>
    (
      await q("select create_guest_checkout($1,$2,$3,$4,$5,$6,$7,$8) result", [
        profile,
        brand,
        amount,
        `pa-${randomUUID()}`,
        randomUUID(),
        randomBytes(32).toString("hex"),
        randomUUID(),
        email,
      ])
    ).rows[0].result;
  const first = await create(null, 10000);
  assert.equal(first.brand_id, id);
  assert.equal(
    (await q("select count(*) from all_time_leaderboard where id=$1", [id]))
      .rows[0].count,
    "0",
  );
  const before = (
    await q(
      "select name,website_url,tagline,category_id,created_by,verification_status from brands where id=$1",
      [id],
    )
  ).rows[0];
  // A callback only updates non-paid state; no activation or spend until shared settlement.
  await q(
    "update payments set status='pending',provider_metadata=$2 where public_reference=$1",
    [first.reference, { session_id: "fixture-session" }],
  );
  assert.equal(
    (await q("select total_spend from brands where id=$1", [id])).rows[0]
      .total_spend,
    "0",
  );
  const tx = `ipaymu:sandbox:${randomUUID()}`;
  const settle = () =>
    q("select settle_payment($1,$2,10000,'paid',$3)", [
      first.order,
      tx,
      `${tx}:1`,
    ]);
  await Promise.all([settle(), settle()]);
  await q("select settle_payment($1,$2,10000,'paid',$3)", [
    first.order,
    tx,
    `${tx}:redelivery`,
  ]);
  assert.equal(
    (await q("select status,total_spend from brands where id=$1", [id])).rows[0]
      .status,
    "active",
  );
  assert.equal(
    (await q("select total_spend from brands where id=$1", [id])).rows[0]
      .total_spend,
    "10000",
  );
  assert.equal(
    (
      await q(
        "select count(*) from activity_events where payment_id=(select id from payments where public_reference=$1)",
        [first.reference],
      )
    ).rows[0].count,
    "1",
  );
  const topup = await create(id, 25000, "another@example.test");
  await q("select settle_payment($1,$2,25000,'paid',$3)", [
    topup.order,
    `ipaymu:sandbox:topup-${id}`,
    `topup-${id}`,
  ]);
  assert.equal(
    (await q("select total_spend from brands where id=$1", [id])).rows[0]
      .total_spend,
    "35000",
  );
  for (const status of ["expired", "failed"]) {
    const unpaid = await create(id, 10000);
    await q(
      "update payments set status=$2 where public_reference=$1 and status in ('created','pending')",
      [unpaid.reference, status],
    );
  }
  assert.equal(
    (await q("select total_spend from brands where id=$1", [id])).rows[0]
      .total_spend,
    "35000",
  );
  assert.deepEqual(
    (
      await q(
        "select name,website_url,tagline,category_id,created_by,verification_status from brands where id=$1",
        [id],
      )
    ).rows[0],
    before,
  );
  assert.equal(
    (
      await q("select count(*) from brands where normalized_domain=$1", [
        domain,
      ])
    ).rows[0].count,
    "1",
  );
  assert.equal(
    (await q("select count(*) from brand_members where brand_id=$1", [id]))
      .rows[0].count,
    "0",
  );
  assert.equal(
    (
      await q(
        "select count(*) from all_time_leaderboard where id=$1 and rank>0 and category_rank>0",
        [id],
      )
    ).rows[0].count,
    "1",
  );
  assert.equal(
    (await q("select count(*) from today_leaderboard() where id=$1", [id]))
      .rows[0].count,
    "1",
  );
  console.log(
    "PASS iPaymu pending/paid/top-up, concurrent duplicate settlement, ledger, rankings, one listing and no ownership/profile changes",
  );
}
