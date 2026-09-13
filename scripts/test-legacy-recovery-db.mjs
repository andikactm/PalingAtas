import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
export async function testLegacyRecoveryDatabase(q, category) {
  const owner = randomUUID();
  await q("insert into auth.users(id) values($1)", [owner]);
  const email = "legacy@gmail.com";
  const fixture = async (status = "submitted", owned = true) => {
    const id = randomUUID(),
      domain = `${id}.example.test`;
    await q(
      "insert into brands(id,slug,name,website_url,normalized_domain,tagline,description,category_id,status,created_by,created_at) values($1,$2,'Legacy listing',$3,$4,'Original legacy tagline','Original auth-first submission description',$5,$6,$7,now()-interval '3 days')",
      [
        id,
        `legacy-${id}`,
        `https://${domain}`,
        domain,
        category,
        status,
        owned ? owner : null,
      ],
    );
    await q("insert into brand_private(brand_id,contact_email) values($1,$2)", [
      id,
      email,
    ]);
    if (owned)
      await q(
        "insert into brand_members(brand_id,user_id,role) values($1,$2,'owner')",
        [id, owner],
      );
    return { id, domain, session: randomBytes(32).toString("hex") };
  };
  const recover = async (b, contact = email) =>
    (
      await q(
        "select recover_guest_checkout($1,$2,$3,10000,'mock','mock',$4,$5,$6) result",
        [
          b.domain,
          b.session,
          contact,
          `pa-${randomUUID()}`,
          randomUUID(),
          randomUUID(),
        ],
      )
    ).rows[0].result;
  const snapshot = async (b) =>
    (
      await q(
        "select name,website_url,tagline,description,logo_path,category_id,created_by,verification_status from brands where id=$1",
        [b.id],
      )
    ).rows[0];
  // Exact observed shape: legacy submitted, zero spend, one existing owner,
  // no payment and no financial adjustments. The old recovery returned 409.
  const submitted = await fixture();
  const original = await snapshot(submitted);
  assert.equal(
    (await recover(submitted, "wrong@gmail.com")).action,
    "email_required",
  );
  assert.equal(
    (await q("select status from brands where id=$1", [submitted.id])).rows[0]
      .status,
    "submitted",
  );
  assert.equal(
    (await q("select count(*) from payments where brand_id=$1", [submitted.id]))
      .rows[0].count,
    "0",
  );
  const p = await recover(submitted);
  assert.equal(p.action, "created");
  assert.equal(p.brand_id, submitted.id);
  assert.equal(
    (
      await q("select status,total_spend from brands where id=$1", [
        submitted.id,
      ])
    ).rows[0].status,
    "pending_payment",
  );
  assert.deepEqual(await snapshot(submitted), original);
  assert.equal(
    (
      await q("select user_id from brand_members where brand_id=$1", [
        submitted.id,
      ])
    ).rows[0].user_id,
    owner,
  );
  assert.equal(
    (
      await q("select count(*) from brand_members where brand_id=$1", [
        submitted.id,
      ])
    ).rows[0].count,
    "1",
  );
  assert.equal(
    (
      await q("select count(*) from brands where normalized_domain=$1", [
        submitted.domain,
      ])
    ).rows[0].count,
    "1",
  );
  const audit = (
    await q(
      "select metadata from admin_audit_logs where entity_id=$1 and action='legacy_checkout_recovered'",
      [submitted.id],
    )
  ).rows;
  assert.deepEqual(
    audit.map((x) => x.metadata),
    [{ previous_status: "submitted", new_status: "pending_payment" }],
  );
  assert.equal((await recover(submitted)).reference, p.reference);
  await q("select settle_payment($1,$2,10000,'paid',$3)", [
    p.order,
    `tx-${p.order}`,
    `event-${p.order}`,
  ]);
  assert.equal((await recover(submitted)).action, "active");
  assert.equal(
    (
      await q("select count(*) from all_time_leaderboard where id=$1", [
        submitted.id,
      ])
    ).rows[0].count,
    "1",
  );
  console.log(
    "PASS exact legacy submitted/owned/no-payment case recovers after contact match; one brand, owner/profile intact, audited transition and normal activation",
  );
  // Approved Auth-first orders may have NULL payer_email/session/request_key.
  for (const status of [
    "pending",
    "expired",
    "failed",
    "denied",
    "cancelled",
  ]) {
    const b = await fixture("approved");
    const order = `legacy-${randomUUID()}`;
    await q(
      "insert into payments(brand_id,user_id,provider,provider_order_id,amount,purpose,status,checkout_url) values($1,$2,'mock',$3,25000,'initial',$4,'/legacy-checkout')",
      [b.id, owner, order, status],
    );
    const before = (
      await q("select * from payments where provider_order_id=$1", [order])
    ).rows[0];
    const result = await recover(b);
    assert.equal(result.action, status === "pending" ? "resume" : "created");
    if (status === "pending")
      assert.equal(result.reference, before.public_reference);
    assert.equal(result.brand_id, b.id);
    assert.deepEqual(
      (await q("select * from payments where provider_order_id=$1", [order]))
        .rows[0],
      before,
    );
  }
  for (const status of ["submitted", "approved", "draft"]) {
    const b = await fixture(status, false);
    const results = await Promise.all([recover(b), recover(b)]);
    assert.equal(new Set(results.map((x) => x.reference)).size, 1);
    assert.equal(results.filter((x) => x.action === "created").length, 1);
    assert.equal(
      (await q("select count(*) from brand_members where brand_id=$1", [b.id]))
        .rows[0].count,
      "0",
    );
  }
  console.log(
    "PASS legacy approved pending/terminal orders keep financial rows; ownerless legacy submissions and concurrent recovery are safe",
  );
  for (const status of ["suspended", "rejected", "draft"]) {
    const b = await fixture(status);
    assert.equal((await recover(b)).action, "unavailable");
    assert.equal(
      (await q("select status from brands where id=$1", [b.id])).rows[0].status,
      status,
    );
    assert.equal(
      (await q("select count(*) from payments where brand_id=$1", [b.id]))
        .rows[0].count,
      "0",
    );
  }
  for (const evidence of ["published", "adjusted", "paid_event"]) {
    const b = await fixture("approved");
    if (evidence === "published")
      await q("update brands set published_at=now() where id=$1", [b.id]);
    if (evidence === "adjusted")
      await q(
        "insert into spend_adjustments(brand_id,amount,reason) values($1,10000,'Legacy ledger safety fixture')",
        [b.id],
      );
    if (evidence === "paid_event") {
      const order = `history-${randomUUID()}`;
      await q(
        "insert into payments(brand_id,user_id,provider,provider_order_id,amount,purpose,status) values($1,$2,'mock',$3,10000,'initial','failed')",
        [b.id, owner, order],
      );
      await q(
        "insert into payment_events(payment_id,event_key,status) select id,$2,'paid' from payments where provider_order_id=$1",
        [order, `paid-${randomUUID()}`],
      );
    }
    assert.equal((await recover(b)).action, "unavailable");
    assert.equal(
      (await q("select status from brands where id=$1", [b.id])).rows[0].status,
      "approved",
    );
  }
  await q(`do $$ begin
    if has_function_privilege('anon','public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid)','execute') or has_function_privilege('authenticated','public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid)','execute') then raise exception 'RPC_EXPOSED'; end if;
  end $$`);
  console.log(
    "PASS suspended/rejected, owned draft, prior publication and financial history remain blocked; RPC stays service-only",
  );
}
