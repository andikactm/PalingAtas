import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const mode = process.argv[2];
const secrets = [
  process.env.DATABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
].filter(Boolean);
function redact(value) {
  return secrets.reduce(
    (text, secret) => text.split(secret).join("[redacted]"),
    String(value),
  );
}
function ensure(condition, message) {
  if (!condition) throw new Error(message);
}
function configuration() {
  ensure(
    ["plan", "migrate", "verify"].includes(mode),
    "Choose plan, migrate, or verify.",
  );
  ensure(
    process.env.NODE_ENV !== "production",
    "Cloud development commands cannot run in production.",
  );
  ensure(
    process.env.PAYMENT_PROVIDER === "mock" &&
      process.env.DEMO_MODE === "false",
    "Set PAYMENT_PROVIDER=mock and DEMO_MODE=false in .env.local.",
  );
  const required = [
    "NEXT_PUBLIC_APP_URL",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DATABASE_URL",
  ];
  const missing = required.filter((key) => !process.env[key]?.trim());
  ensure(!missing.length, `Fill .env.local first: ${missing.join(", ")}`);
  const api = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const db = new URL(process.env.DATABASE_URL);
  const app = new URL(process.env.NEXT_PUBLIC_APP_URL);
  ensure(
    app.origin === "http://localhost:3317",
    "Development origin must be http://localhost:3317.",
  );
  ensure(
    api.protocol === "https:" && /^[a-z0-9]+\.supabase\.co$/.test(api.hostname),
    "Use your Supabase Cloud project URL.",
  );
  ensure(
    ["postgres:", "postgresql:"].includes(db.protocol),
    "DATABASE_URL must be a PostgreSQL URI.",
  );
  const ref = api.hostname.split(".")[0];
  const direct =
    db.hostname === `db.${ref}.supabase.co` && db.username === "postgres";
  const session =
    db.hostname.endsWith(".pooler.supabase.com") &&
    decodeURIComponent(db.username) === `postgres.${ref}`;
  ensure(
    (direct || session) &&
      (!db.port || db.port === "5432") &&
      db.pathname === "/postgres",
    "DATABASE_URL must target the same project using Direct or Session pooler on port 5432.",
  );
  ensure(
    Boolean(db.password) &&
      !/^\[?(?:YOUR[-_ ]?PASSWORD|ENCODED_PASSWORD|PASSWORD)\]?$/i.test(
        decodeURIComponent(db.password),
      ),
    "Replace the database password placeholder in DATABASE_URL.",
  );
  secrets.push(db.password, decodeURIComponent(db.password));
  // Match the documented Supabase SSL requirement; preserve stronger user settings.
  const sslmode = db.searchParams.get("sslmode");
  ensure(
    !sslmode || ["require", "verify-ca", "verify-full"].includes(sslmode),
    "DATABASE_URL must require SSL.",
  );
  if (!sslmode) db.searchParams.set("sslmode", "verify-full");
  return { api: api.origin, db };
}
async function push(db, dryRun) {
  // Keep the password out of the CLI command line and shell history.
  const target = new URL(db);
  const password = decodeURIComponent(target.password);
  target.password = "";
  const args = [
    require.resolve("supabase/dist/supabase.js"),
    "db",
    "push",
    "--db-url",
    target.href,
    "--skip-vault",
    "--yes",
  ];
  if (dryRun) args.push("--dry-run");
  try {
    const { stdout, stderr } = await run(process.execPath, args, {
      env: {
        ...process.env,
        SUPABASE_DB_PASSWORD: password,
        PGPASSWORD: password,
      },
      windowsHide: true,
      timeout: 180_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    if (stdout) console.log(redact(stdout.trim()));
    if (stderr) console.log(redact(stderr.trim()));
  } catch (error) {
    // execFile's message contains command arguments; only show sanitized output.
    throw new Error(
      redact(
        [error.stdout, error.stderr].filter(Boolean).join("\n") ||
          `Supabase CLI failed (${error.code}).`,
      ),
    );
  }
}
async function verify({ api, db }) {
  const client = new pg.Client({
    connectionString: db.href,
    connectionTimeoutMillis: 15_000,
    query_timeout: 15_000,
  });
  try {
    await client.connect();
    // With Supavisor, pg_stat_ssl describes the pooler-to-database hop.
    // Inspect our actual TLS socket to verify the client-to-pooler connection.
    const socket = client.connection.stream;
    ensure(
      socket.encrypted === true && socket.authorized === true,
      "Database client connection must use verified TLS.",
    );
    await client.query("select 1");
    console.log("PASS PostgreSQL connection over verified TLS");
    const files = (
      await readdir(new URL("../supabase/migrations/", import.meta.url))
    )
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const { rows: history } = await client.query(
      "select version from supabase_migrations.schema_migrations",
    );
    const applied = new Set(history.map((row) => row.version));
    ensure(
      files.every((name) => applied.has(name.split("_")[0])),
      "Some repository migrations have not been applied.",
    );
    console.log(`PASS ${files.length} repository migrations recorded`);
    const { rows: tables } = await client.query(
      "select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'",
    );
    for (const table of [
      "profiles",
      "categories",
      "brands",
      "brand_private",
      "brand_members",
      "payments",
      "payment_events",
      "spend_adjustments",
      "rank_history",
      "activity_events",
      "click_events",
      "admin_audit_logs",
      "notification_outbox",
      "guest_rate_limits",
      "brand_claim_tokens",
      "brand_claim_requests",
      "guest_payment_access",
    ]) {
      ensure(
        tables.some((row) => row.relname === table && row.relrowsecurity),
        `Missing table or RLS: ${table}`,
      );
    }
    const { rowCount: triggers } = await client.query(
      "select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_signup' and tgenabled <> 'D'",
    );
    ensure(
      triggers === 1,
      "Auth profile creation trigger is missing or disabled.",
    );
    console.log("PASS application tables, RLS, and Auth profile trigger");
  } finally {
    await client.end();
  }
  const options = {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }),
    },
  };
  const publicDb = createClient(
    api,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    options,
  );
  const adminDb = createClient(
    api,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    options,
  );
  const cats = await publicDb
    .from("categories")
    .select("id")
    .eq("is_active", true);
  ensure(
    !cats.error && cats.data?.length === 15,
    "Public Data API must return the 15 initial categories.",
  );
  for (const result of [
    await publicDb.from("all_time_leaderboard").select("id").limit(1),
    await publicDb.rpc("today_leaderboard").limit(1),
  ]) {
    ensure(
      !result.error,
      `Leaderboard API failed (${result.error?.code || "unknown"}).`,
    );
  }
  console.log("PASS publishable key, categories, and leaderboard APIs");
  const users = await adminDb.auth.admin.listUsers({ page: 1, perPage: 1 });
  ensure(
    !users.error,
    `Auth admin connection failed (${users.error?.status || "unknown"}).`,
  );
  const settings = await fetch(`${api}/auth/v1/settings`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(15_000),
  });
  ensure(settings.ok, `Auth settings endpoint failed (${settings.status}).`);
  const auth = await settings.json();
  console.log("PASS server key and Auth API (admin / optional ownership)");
  console.log(
    `Optional email login: ${auth.external?.email === true && auth.disable_signup === false ? "enabled" : "disabled; guest checkout is unaffected"}`,
  );
  const bucket = await adminDb.storage.getBucket("brand-logos");
  ensure(
    !bucket.error &&
      bucket.data?.public === true &&
      Number(bucket.data.file_size_limit) === 2_000_000 &&
      bucket.data.allowed_mime_types?.includes("image/webp"),
    "Storage brand-logos bucket is missing or misconfigured.",
  );
  console.log("PASS Storage brand-logos configuration");
  console.log(
    "Read-only verification complete. Guest checkout does not require email login or SMTP.",
  );
}
try {
  const config = configuration();
  if (mode === "plan") await push(config.db, true);
  if (mode === "migrate") {
    await push(config.db, true);
    await push(config.db, false);
    await verify(config);
  }
  if (mode === "verify") await verify(config);
} catch (error) {
  console.error(redact(error.message));
  process.exitCode = 1;
}
