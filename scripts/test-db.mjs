import { testGuestDatabase } from "./test-guest-db.mjs";
import { testIpaymuDatabase } from "./test-ipaymu-db.mjs";
import { testRecoveryDatabase } from "./test-recovery-db.mjs";
import { testLegacyRecoveryDatabase } from "./test-legacy-recovery-db.mjs";
import pg from "pg";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    "DATABASE_URL required. Use a disposable database with a name ending _test.",
  );
  process.exit(1);
}
const parsed = new URL(url);
if (!parsed.pathname.endsWith("_test"))
  throw new Error("Refusing non-test database. Name must end _test.");
const pool = new pg.Pool({ connectionString: url, max: 5 });
const q = (sql, args) => pool.query(sql, args);
try {
  await q(`create schema if not exists auth; create schema if not exists storage;
 do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if; end $$;
 create table if not exists auth.users(id uuid primary key);
 create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table if not exists storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 grant usage on schema public,auth to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;`);
  const migrations = (await readdir("supabase/migrations")).sort();
  for (const file of migrations)
    await q(await readFile(`supabase/migrations/${file}`, "utf8"));
  const user = "20000000-0000-4000-8000-000000000001",
    other = "20000000-0000-4000-8000-000000000002";
  await q("insert into auth.users values($1),($2)", [user, other]);
  const categories = (
    await q("select id from categories order by display_order")
  ).rows;
  async function submit(name, owner = user, cat = categories[0].id) {
    return (
      await q("select submit_brand($1,$2) id", [
        owner,
        JSON.stringify({
          slug: name,
          name,
          website_url: `https://${name}.example.com`,
          normalized_domain: `${name}.example.com`,
          tagline: "Test brand",
          description: "Development integration fixture",
          category_id: cat,
        }),
      ])
    ).rows[0].id;
  }
  const a = await submit("Alpha"),
    b = await submit("Beta", other),
    c = await submit("Gamma", user, categories[1].id);
  await q("update profiles set role='admin' where id=$1", [user]);
  for (const id of [a, b, c])
    await q("select moderate_brand($1,$2,'approve','Integration approval')", [
      user,
      id,
    ]);
  async function order(id, amount, owner = user) {
    const order = `test-${crypto.randomUUID()}`;
    await q(
      "insert into payments(brand_id,user_id,provider,provider_order_id,purpose,amount) values($1,$2,'mock',$3,'topup',$4)",
      [id, owner, order, amount],
    );
    return order;
  }
  async function settle(order, amount, status = "paid") {
    return q("select settle_payment($1,$2,$3,$4,$5)", [
      order,
      `txn-${order}`,
      amount,
      status,
      `${order}:${status}`,
    ]);
  }
  const o1 = await order(a, 500000);
  await settle(o1, 500000);
  await settle(o1, 500000);
  assert.equal(
    (await q("select total_spend from brands where id=$1", [a])).rows[0]
      .total_spend,
    "500000",
  );
  console.log("PASS duplicate successful webhook applies once");
  const o2 = await order(b, 250000, other);
  await settle(o2, 250000);
  const o3 = await order(b, 300000, other);
  await settle(o3, 300000);
  assert.equal(
    (await q("select id from all_time_leaderboard order by rank limit 1"))
      .rows[0].id,
    b,
  );
  console.log("PASS cumulative top-up changes rank");
  const failure = await order(c, 10000);
  await settle(failure, 10000, "failed");
  const expiry = await order(c, 10000);
  await settle(expiry, 10000, "expired");
  assert.equal(
    (await q("select total_spend from brands where id=$1", [c])).rows[0]
      .total_spend,
    "0",
  );
  console.log("PASS failed and expired do not count");
  const o4 = await order(a, 10000),
    o5 = await order(a, 10000);
  await Promise.all([settle(o4, 10000), settle(o5, 10000)]);
  assert.equal(
    (await q("select total_spend from brands where id=$1", [a])).rows[0]
      .total_spend,
    "520000",
  );
  console.log("PASS concurrent settlement preserves totals");
  const equal = await order(a, 30000);
  await settle(equal, 30000);
  assert.equal(
    (await q("select id from all_time_leaderboard order by rank limit 1"))
      .rows[0].id,
    b,
  );
  console.log("PASS earlier reached total wins tie");
  const today = (await q("select * from today_leaderboard() order by rank"))
    .rows;
  assert.equal(today[0].id, b);
  console.log("PASS Today tie follows settlement time");
  await q("select moderate_brand($1,$2,'suspend','Integration suspension')", [
    user,
    b,
  ]);
  assert.equal(
    (await q("select id from all_time_leaderboard where id=$1", [b])).rowCount,
    0,
  );
  console.log("PASS suspended brand excluded");
  assert.equal(
    (
      await q("select * from all_time_leaderboard where category_id=$1", [
        categories[1].id,
      ])
    ).rowCount,
    0,
  );
  console.log("PASS category excludes unrelated brands");
  await assert.rejects(() => order(a, 9999));
  const min = await order(c, 10000);
  await settle(min, 10000);
  console.log("PASS minimum 9999 rejected / 10000 accepted");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ]);
    assert.equal(
      (await client.query("select * from brand_private where brand_id=$1", [a]))
        .rowCount,
      0,
    );
    await assert.rejects(() =>
      client.query("update brands set total_spend=10000000 where id=$1", [a]),
    );
    await client.query("rollback");
    console.log(
      "PASS unauthorized spend mutation and private brand access denied",
    );
    await client.query("begin");
    await client.query("set local role authenticated");
    await assert.rejects(() =>
      client.query("select settle_payment('fake','fake',10000,'paid','fake')"),
    );
    await client.query("rollback");
    console.log("PASS client cannot invoke settlement");
    await client.query("begin");
    await client.query("set local role authenticated");
    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ]);
    await assert.rejects(() =>
      client.query("update profiles set role='admin' where id=$1", [other]),
    );
    await client.query("rollback");
    console.log("PASS admin escalation denied");
  } finally {
    client.release();
  }
  await q("select record_click($1,$2)", [a, "https://palingatas.example"]);
  assert.equal(
    (await q("select total_clicks from brands where id=$1", [a])).rows[0]
      .total_clicks,
    "1",
  );
  console.log("PASS click aggregate records approved brand");
  const start = (
    await q(
      "select (date_trunc('day',now() at time zone 'Asia/Jakarta') at time zone 'Asia/Jakarta') start",
    )
  ).rows[0].start;
  for (const delta of [-1, 0, 86400000]) {
    const o = await order(c, 10000);
    await settle(o, 10000);
    await q("update payments set paid_at=$1 where provider_order_id=$2", [
      new Date(start.getTime() + delta),
      o,
    ]);
  }
  assert.equal(
    (await q("select spend from today_leaderboard() where id=$1", [c])).rows[0]
      .spend,
    "20000",
  );
  console.log(
    "PASS actual SQL Today excludes 23:59:59.999 previous day and next midnight",
  );
  const submitted = await submit("Unapproved", other);
  await assert.rejects(
    () => order(submitted, 10000, other),
    /BRAND_NOT_APPROVED/,
  );
  console.log("PASS database forbids checkout before approval");
  await assert.rejects(() =>
    q("select request_brand_edit($1,$2,$3,$4)", [
      other,
      a,
      "Bad change",
      "Unauthorized description",
    ]),
  );
  await q("select request_brand_edit($1,$2,$3,$4)", [
    user,
    a,
    "Reviewed tagline",
    "A reviewed description",
  ]);
  assert.equal(
    (await q("select tagline from brands where id=$1", [a])).rows[0].tagline,
    "Test brand",
  );
  const revision = (
    await q("select id from brand_revisions where brand_id=$1", [a])
  ).rows[0].id;
  await q("select review_brand_edit($1,$2,true,$3)", [
    user,
    revision,
    "Valid ownership review",
  ]);
  assert.equal(
    (await q("select tagline from brands where id=$1", [a])).rows[0].tagline,
    "Reviewed tagline",
  );
  console.log("PASS ownership and review required for public profile changes");
  assert.equal(
    (
      await q(
        "select count(*) from payments where brand_id=$1 and purpose='initial' and status='paid'",
        [a],
      )
    ).rows[0].count,
    "1",
  );
  assert.ok(
    (await q("select count(*) from rank_history where brand_id=$1", [a]))
      .rows[0].count > 0,
  );
  const metrics = (await q("select business_metrics() data")).rows[0].data;
  assert.ok(metrics.repeat_brands > 0);
  console.log("PASS initial purpose, rank history, repeat-payment metrics");
  await testGuestDatabase(q, user, other, categories[0].id);
  await testRecoveryDatabase(q, categories[0].id);
  await testLegacyRecoveryDatabase(q, categories[0].id);
  await testIpaymuDatabase(q, categories[0].id);
  console.log("Database integration suite passed.");
} finally {
  await pool.end();
}
