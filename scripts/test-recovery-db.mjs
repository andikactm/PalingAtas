import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
export async function testRecoveryDatabase(q, category) {
  const email = "recovery@gmail.com";
  const fixture = async () => {
    const id = randomUUID(),
      domain = `${id}.example.com`,
      session = randomBytes(32).toString("hex");
    const data = {
      id,
      slug: `recovery-${id}`,
      name: "Original recovery brand",
      tagline: "Original tagline",
      description: "Pending recovery database fixture",
      website_url: `https://${domain}`,
      normalized_domain: domain,
      category_id: category,
      provider: "mock",
    };
    const p = (
      await q(
        "select create_guest_checkout($1,null,10000,$2,$3,$4,$5,$6) result",
        [
          data,
          `pa-${randomUUID()}`,
          randomUUID(),
          session,
          randomUUID(),
          email,
        ],
      )
    ).rows[0].result;
    return { ...p, domain, session };
  };
  const recover = async (
    f,
    {
      session = f.session,
      contact = email,
      key = randomUUID(),
      provider = "mock",
      environment = "mock",
    } = {},
  ) =>
    (
      await q(
        "select recover_guest_checkout($1,$2,$3,25000,$4,$5,$6,$7,$8) result",
        [
          f.domain,
          session,
          contact,
          provider,
          environment,
          `pa-${randomUUID()}`,
          randomUUID(),
          key,
        ],
      )
    ).rows[0].result;
  const count = async (table, brand) =>
    Number(
      (await q(`select count(*) from ${table} where brand_id=$1`, [brand]))
        .rows[0].count,
    );
  const f = await fixture();
  await q(
    "update payments set status='pending',checkout_url=$1 where public_reference=$2",
    [`/payment/${f.reference}`, f.reference],
  );
  const stranger = randomBytes(32).toString("hex");
  const original = (await q("select * from brands where id=$1", [f.brand_id]))
    .rows[0];
  const originalPayment = (
    await q("select * from payments where public_reference=$1", [f.reference])
  ).rows[0];
  const resumed = await recover(f, { session: stranger, contact: null });
  assert.equal(resumed.action, "created");
  assert.notEqual(resumed.reference, f.reference);
  assert.equal(resumed.amount, 25000);
  assert.equal(await count("payments", f.brand_id), 2);
  assert.equal(
    (await recover(f, { session: stranger, contact: null })).reference,
    resumed.reference,
  );
  assert.equal(
    (
      await q(
        "select count(*) from guest_payment_access where session_hash=$1",
        [stranger],
      )
    ).rows[0].count,
    "0",
  );
  assert.deepEqual(
    (await q("select * from brands where id=$1", [f.brand_id])).rows[0],
    original,
  );
  assert.deepEqual(
    (await q("select * from payments where public_reference=$1", [f.reference]))
      .rows[0],
    originalPayment,
  );
  assert.equal(
    (
      await q("select contact_email from brand_private where brand_id=$1", [
        f.brand_id,
      ])
    ).rows[0].contact_email,
    email,
  );
  assert.equal(await count("brand_members", f.brand_id), 0);
  console.log(
    "PASS different browser/no email contributes to pending brand; same-payer retry reuses order; profile and original checkout remain private",
  );
  for (const status of ["expired", "failed", "denied", "cancelled"]) {
    const old = await fixture();
    await q("update payments set status=$1 where public_reference=$2", [
      status,
      old.reference,
    ]);
    const key = randomUUID();
    const fresh = await recover(old, { key });
    assert.equal(fresh.action, "created");
    assert.equal(fresh.brand_id, old.brand_id);
    assert.notEqual(fresh.reference, old.reference);
    assert.equal(await count("payments", old.brand_id), 2);
    assert.equal((await recover(old, { key })).reference, fresh.reference);
    await q("update payments set status='expired' where public_reference=$1", [
      fresh.reference,
    ]);
    assert.equal((await recover(old, { key })).reference, fresh.reference);
    assert.equal(await count("payments", old.brand_id), 2);
    assert.equal(
      (
        await q("select status from payments where public_reference=$1", [
          old.reference,
        ])
      ).rows[0].status,
      status,
    );
  }
  console.log(
    "PASS expired/failed/denied/cancelled orders replaced on same brand; old ledger and request idempotency preserved",
  );
  const stale = await fixture();
  await q(
    "update payments set created_at=now()-interval '1 hour' where public_reference=$1",
    [stale.reference],
  );
  const concurrent = await Promise.all([
    recover(stale),
    recover(stale),
    recover(stale),
  ]);
  assert.equal(concurrent.filter((x) => x.action === "created").length, 1);
  assert.equal(new Set(concurrent.map((x) => x.reference)).size, 1);
  assert.equal(await count("payments", stale.brand_id), 2);
  assert.equal(
    (
      await q("select count(*) from brands where normalized_domain=$1", [
        stale.domain,
      ])
    ).rows[0].count,
    "1",
  );
  // A no-payment fixture, not deletion of an existing financial record.
  const orphanId = randomUUID(),
    orphanDomain = `${orphanId}.example.com`;
  await q(
    "insert into brands(id,slug,name,website_url,normalized_domain,tagline,description,category_id,status) values($1,$2,'Orphan','https://orphan.example',$3,'Orphan tagline','Stale pending fixture',$4,'pending_payment')",
    [orphanId, `orphan-${orphanId}`, orphanDomain, category],
  );
  await q("insert into brand_private(brand_id,contact_email) values($1,$2)", [
    orphanId,
    email,
  ]);
  assert.equal(
    (await recover({ domain: orphanDomain, session: stranger })).brand_id,
    orphanId,
  );
  assert.equal(await count("payments", orphanId), 1);
  console.log(
    "PASS stale initialization and missing payment recover gracefully; concurrent requests create one order and no duplicate brand",
  );
  const token = await fixture();
  await q(
    "update payments set provider='midtrans',provider_environment='sandbox',updated_at=now()-interval '1 hour' where public_reference=$1",
    [token.reference],
  );
  const lease = () =>
    q(
      "update payments set updated_at=now() where provider_order_id=$1 and provider='midtrans' and status in ('created','pending') and updated_at<now()-interval '15 minutes' returning amount,public_reference",
      [token.order],
    );
  const leases = await Promise.all([lease(), lease(), lease()]);
  assert.equal(
    leases.reduce((n, r) => n + r.rowCount, 0),
    1,
  );
  assert.equal(
    leases.flatMap((r) => r.rows)[0].public_reference,
    token.reference,
  );
  assert.equal(leases.flatMap((r) => r.rows)[0].amount, "10000");
  await q("select settle_payment($1,$2,10000,'paid',$3)", [
    token.order,
    `tx-${token.order}`,
    `event-${token.order}`,
  ]);
  await q(
    "update payments set updated_at=now()-interval '1 hour' where public_reference=$1",
    [token.reference],
  );
  assert.equal((await lease()).rowCount, 0);
  console.log(
    "PASS concurrent Snap refresh obtains one lease; paid order cannot be refreshed",
  );
  await q("select settle_payment($1,$2,10000,'paid',$3)", [
    f.order,
    `tx-${f.order}`,
    `event-${f.order}`,
  ]);
  const active = await recover(f, {
    session: randomBytes(32).toString("hex"),
    contact: "other@gmail.com",
  });
  assert.equal(active.action, "created");
  assert.notEqual(active.reference, f.reference);
  assert.equal(await count("payments", f.brand_id), 3);
  assert.equal(
    (await q("select total_spend from brands where id=$1", [f.brand_id]))
      .rows[0].total_spend,
    "10000",
  );
  console.log(
    "PASS active domain accepts a new contribution with different email/session; paid ledger untouched",
  );
  const archive = (b) =>
    q(
      "select archive_unpaid_sandbox($1,'Unpaid sandbox integration cleanup')",
      [b],
    );
  await assert.rejects(() => archive(f.brand_id), /UNSAFE_TO_ARCHIVE/);
  const cleanup = await fixture();
  await assert.rejects(() => archive(cleanup.brand_id), /UNSAFE_TO_ARCHIVE/);
  await q("update brands set created_at=now()-interval '2 days' where id=$1", [
    cleanup.brand_id,
  ]);
  await q(
    "update payments set status='expired',provider_environment=null where brand_id=$1",
    [cleanup.brand_id],
  );
  await assert.rejects(() => archive(cleanup.brand_id), /UNSAFE_TO_ARCHIVE/);
  await q("update payments set provider_environment='live' where brand_id=$1", [
    cleanup.brand_id,
  ]);
  await assert.rejects(() => archive(cleanup.brand_id), /UNSAFE_TO_ARCHIVE/);
  await q(
    "update payments set provider_environment='sandbox',status='pending',checkout_url='https://checkout.example' where brand_id=$1",
    [cleanup.brand_id],
  );
  await assert.rejects(() => archive(cleanup.brand_id), /UNSAFE_TO_ARCHIVE/);
  await q("update payments set status='expired' where brand_id=$1", [
    cleanup.brand_id,
  ]);
  await archive(cleanup.brand_id);
  assert.equal(await count("payments", cleanup.brand_id), 1);
  assert.equal(
    (
      await q("select status,normalized_domain from brands where id=$1", [
        cleanup.brand_id,
      ])
    ).rows[0].status,
    "rejected",
  );
  assert.equal(
    (
      await q(
        "select count(*) from admin_audit_logs where entity_id=$1 and action='archive_unpaid_sandbox'",
        [cleanup.brand_id],
      )
    ).rows[0].count,
    "1",
  );
  assert.equal((await recover(cleanup)).action, "unavailable");
  console.log(
    "PASS audited sandbox archive refuses paid, live, unknown, recent and usable submissions; all records retained",
  );
  await q(`do $$ begin
    if has_table_privilege('anon','public.guest_payment_access','select') or has_table_privilege('authenticated','public.guest_payment_access','insert') then raise exception 'PAYMENT_ACCESS_EXPOSED'; end if;
    if has_function_privilege('anon','public.recover_guest_checkout(text,text,text,bigint,text,text,text,uuid,uuid)','execute') or has_function_privilege('authenticated','public.archive_unpaid_sandbox(uuid,text)','execute') then raise exception 'RECOVERY_RPC_EXPOSED'; end if;
    set local role anon;
    begin
      update public.guest_payment_access set expires_at=now()+interval '100 years';
      raise exception 'ACCESS_MUTATION_ALLOWED';
    exception when insufficient_privilege then null; end;
    reset role;
  end $$`);
  console.log(
    "PASS recovery/access/archive restricted to trusted server; anonymous access mutation denied",
  );
}
