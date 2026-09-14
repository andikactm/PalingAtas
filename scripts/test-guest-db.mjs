import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
export async function testGuestDatabase(q, admin, other, category) {
  const session = "a".repeat(64),
    email = "umkm@gmail.com";
  const create = async ({
    brand = null,
    amount = 10000,
    request = randomUUID(),
    name = `Guest ${randomUUID()}`,
    domain = `${randomUUID()}.example.com`,
    sessionHash = session,
    data = {},
  } = {}) => {
    const id = randomUUID();
    return (
      await q("select create_guest_checkout($1,$2,$3,$4,$5,$6,$7,$8) result", [
        {
          id,
          slug: `guest-${id}`,
          name,
          tagline: "Guest test brand",
          description: "Guest checkout integration fixture",
          website_url: `https://${domain}`,
          normalized_domain: domain,
          category_id: category,
          provider: "mock",
          ...data,
        },
        brand,
        amount,
        `pa-${randomUUID()}`,
        randomUUID(),
        sessionHash,
        request,
        email,
      ])
    ).rows[0].result;
  };
  const settle = async (
    p,
    amount = 10000,
    status = "paid",
    event = `${p.order}:${status}`,
  ) =>
    q("select settle_payment($1,$2,$3,$4,$5)", [
      p.order,
      `mock-${p.order}`,
      amount,
      status,
      event,
    ]);
  await assert.rejects(() => create({ amount: 9999 }), /INVALID_AMOUNT/);
  const domain = "unique-guest.example.com";
  const first = await create({
    domain,
    data: {
      total_spend: 999999,
      status: "active",
      verification_status: "verified",
    },
  });
  let b = (await q("select * from brands where id=$1", [first.brand_id]))
    .rows[0];
  assert.equal(b.status, "pending_payment");
  assert.equal(b.total_spend, "0");
  assert.equal(b.verification_status, "unverified");
  assert.equal(b.created_by, null);
  assert.equal(
    (await q("select count(*) from brand_members where brand_id=$1", [b.id]))
      .rows[0].count,
    "0",
  );
  assert.equal(
    (await q("select count(*) from all_time_leaderboard where id=$1", [b.id]))
      .rows[0].count,
    "0",
  );
  await assert.rejects(() => create({ domain }), /duplicate key/);
  const guestContribution = await create({
    brand: b.id,
    sessionHash: "b".repeat(64),
  });
  assert.equal(guestContribution.brand_id, b.id);
  assert.notEqual(guestContribution.reference, first.reference);
  console.log(
    "PASS guest Rp9.999 rejected, Rp10.000 pending/unverified/ownerless, duplicate domain protected",
  );
  await settle(first);
  await settle(first);
  await settle(first, 10000, "paid", `${first.order}:another-webhook`);
  b = (await q("select * from brands where id=$1", [b.id])).rows[0];
  assert.equal(b.status, "active");
  assert.equal(b.total_spend, "10000");
  assert.ok(
    (
      await q(
        "select rank,category_rank from all_time_leaderboard where id=$1",
        [b.id],
      )
    ).rows[0].category_rank > 0,
  );
  assert.equal(
    (await q("select spend from today_leaderboard() where id=$1", [b.id]))
      .rows[0].spend,
    "10000",
  );
  const topup = await create({
    brand: b.id,
    sessionHash: "b".repeat(64),
    amount: 50000,
    data: {
      name: "Hijacked",
      website_url: "https://attacker.example",
      logo_path: "bad",
      category_id: randomUUID(),
    },
  });
  await settle(topup, 50000);
  const after = (await q("select * from brands where id=$1", [b.id])).rows[0];
  assert.equal(after.total_spend, "60000");
  for (const key of [
    "name",
    "website_url",
    "tagline",
    "description",
    "logo_path",
    "category_id",
    "verification_status",
  ])
    assert.equal(after[key], b[key]);
  assert.equal(
    (await q("select count(*) from brand_members where brand_id=$1", [b.id]))
      .rows[0].count,
    "0",
  );
  assert.equal(
    (
      await q(
        "select count(*) from notification_outbox where brand_id=$1 and kind='payment_receipt'",
        [b.id],
      )
    ).rows[0].count,
    "2",
  );
  console.log(
    "PASS guest settlement idempotency, immediate Overall/category/Today ranks, independent top-up and receipt outbox",
  );
  for (const status of ["failed", "expired"]) {
    const p = await create();
    await settle(p, 10000, status);
    assert.equal(
      (await q("select status from brands where id=$1", [p.brand_id])).rows[0]
        .status,
      "pending_payment",
    );
    assert.equal(
      (
        await q("select count(*) from all_time_leaderboard where id=$1", [
          p.brand_id,
        ])
      ).rows[0].count,
      "0",
    );
  }
  const estimate = (
    await q("select estimate_placement($1,10000,$2) result", [category, b.id])
  ).rows[0].result;
  assert.ok(estimate.overall > 0);
  assert.equal(estimate.total, 70000);
  const key = randomUUID();
  const [one, two] = await Promise.all([
    create({ request: key }),
    create({ request: key }),
  ]);
  assert.equal(one.reference, two.reference);
  console.log(
    "PASS failure/expiry stays inactive, server estimates, concurrent request retry creates one order",
  );
  await q("select moderate_brand($1,$2,'suspend','Integration moderation')", [
    admin,
    b.id,
  ]);
  assert.equal(
    (await q("select count(*) from all_time_leaderboard where id=$1", [b.id]))
      .rows[0].count,
    "0",
  );
  await assert.rejects(() => create({ brand: b.id }), /BRAND_UNAVAILABLE/);
  assert.equal(
    (
      await q(
        "select sum(amount) total from payments where brand_id=$1 and status='paid'",
        [b.id],
      )
    ).rows[0].total,
    "60000",
  );
  const rejected = await create();
  await q("select moderate_brand($1,$2,'reject','Fraudulent listing test')", [
    admin,
    rejected.brand_id,
  ]);
  await settle(rejected);
  assert.equal(
    (
      await q("select status,total_spend from brands where id=$1", [
        rejected.brand_id,
      ])
    ).rows[0].status,
    "rejected",
  );
  console.log(
    "PASS post-publication moderation hides listing and preserves paid ledger, late payment cannot undo rejection",
  );
  const hash = createHash("sha256").update(randomUUID()).digest("hex");
  await q(
    "insert into brand_claim_tokens(brand_id,email,token_hash,expires_at) values($1,$2,$3,now()+interval '1 hour')",
    [b.id, email, hash],
  );
  await assert.rejects(
    () =>
      q("select redeem_brand_claim($1,$2,'wrong@example.com')", [hash, other]),
    /INVALID_CLAIM/,
  );
  await q("select redeem_brand_claim($1,$2,$3)", [hash, other, email]);
  await assert.rejects(
    () => q("select redeem_brand_claim($1,$2,$3)", [hash, other, email]),
    /INVALID_CLAIM/,
  );
  const claim = (
    await q("select id from brand_claim_requests where brand_id=$1", [b.id])
  ).rows[0].id;
  assert.equal(
    (await q("select count(*) from brand_members where brand_id=$1", [b.id]))
      .rows[0].count,
    "0",
  );
  await assert.rejects(
    () =>
      q("select review_brand_claim($1,$2,true,'Invalid self approval')", [
        other,
        claim,
      ]),
    /FORBIDDEN/,
  );
  await q(
    "select review_brand_claim($1,$2,true,'Ownership evidence verified')",
    [admin, claim],
  );
  assert.equal(
    (
      await q(
        "select count(*) from brand_members where brand_id=$1 and user_id=$2",
        [b.id, other],
      )
    ).rows[0].count,
    "1",
  );
  const rateKey = randomUUID();
  assert.equal(
    (await q("select guest_rate_limit($1,1,60) ok", [rateKey])).rows[0].ok,
    true,
  );
  assert.equal(
    (await q("select guest_rate_limit($1,1,60) ok", [rateKey])).rows[0].ok,
    false,
  );
  console.log(
    "PASS claim single-use/email binding/admin approval and distributed rate limit",
  );
  // Use one transaction so SET LOCAL always applies to these permission checks.
  await q(`do $$ begin
    if has_table_privilege('anon','public.brand_private','select') or has_table_privilege('anon','public.payments','select') or has_table_privilege('anon','public.brand_claim_tokens','select') then raise exception 'PRIVATE_DATA_EXPOSED'; end if;
    if has_table_privilege('anon','public.brands','insert') or has_table_privilege('anon','public.brands','update') then raise exception 'PUBLIC_MUTATION_EXPOSED'; end if;
    if has_function_privilege('anon','public.create_guest_checkout(jsonb,uuid,bigint,text,uuid,text,uuid,text)','execute') or has_function_privilege('anon','public.settle_payment(text,text,bigint,text,text)','execute') then raise exception 'PUBLIC_RPC_EXPOSED'; end if;
  end $$`);
  console.log(
    "PASS no public contacts, claim tokens, payment records, or financial mutation privileges",
  );
  await q(`do $$ begin
    set local role anon;
    begin
      insert into public.brands(name) values('Forbidden anonymous insert');
      raise exception 'ANON_INSERT_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      update public.brands set total_spend=999999;
      raise exception 'ANON_SPEND_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      update public.brands set verification_status='verified';
      raise exception 'ANON_VERIFICATION_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      update public.brands set name='Unauthorized profile edit';
      raise exception 'ANON_EDIT_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      update public.payments set status='paid';
      raise exception 'ANON_SETTLEMENT_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      update public.profiles set role='admin';
      raise exception 'ANON_ADMIN_ALLOWED';
    exception when insufficient_privilege then null; end;
    begin
      insert into public.brand_members(brand_id,user_id,role) values(null,null,'owner');
      raise exception 'ANON_OWNERSHIP_ALLOWED';
    exception when insufficient_privilege then null; end;
    reset role;
  end $$`);
  console.log(
    "PASS actual anonymous insert, spend, paid status, verification, ownership, admin and profile mutations denied",
  );
}
