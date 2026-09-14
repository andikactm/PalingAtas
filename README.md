# PalingAtas

Paid promotional brand leaderboard Indonesia. **Semua brand mulai dari bawah. Siapa pun bisa mendaki.**

Ranking menunjukkan promotional spend, bukan kualitas, popularitas, revenue, market share, rating, atau endorsement editorial. Minimum pembayaran awal, top-up, dan increment di atas target tetap **Rp10.000**.

## Architecture

- Next.js 16 App Router, strict TypeScript, React Server Components; small client islands for checkout, OTP, sharing, and 60-second visible-tab refresh.
- Tailwind CSS 4 plus editable CSS tokens. Manrope through `next/font`. Original SVG mountain with 24 fixed desktop anchors and 9 mobile markers. The full leaderboard uses database pagination, 50 rows/page.
- Supabase PostgreSQL, Auth (`@supabase/ssr`, cookie SSR, server `getUser()`), Storage. Server-only service role. Public queries use the publishable key/RLS.
- Midtrans official Node SDK and hosted Snap checkout. `transaction.notification()` retrieves authenticated status from Midtrans; browser payload amounts/statuses are not authoritative.
- iPaymu API v2 hosted checkout with signed callbacks, using the same ledger and settlement. See [iPaymu Sandbox setup](docs/ipaymu.md).
- `settle_payment` is the financial write boundary. PostgreSQL transaction + advisory lock serialize ranking snapshots across brands. A payment row lock and unique order/transaction IDs prevent double credit. Paid ledger, cached total, activity, history, and notification outbox commit together.
- Resend outbox with claim locking and provider idempotency keys; development logging adapter. No invasive analytics provider is installed.
- Vercel deployment, no filesystem persistence in application runtime. Logo bytes are decoded with Sharp, metadata stripped, resized to 256×256 WebP, stored in Supabase; Next Image produces smaller displayed versions.

## Guest submission and payment

**Isi brand → pilih bid → bayar → langsung mulai mendaki.** Public submission and top-up require no account, login, or OTP. A verified payment activates a pending listing immediately. Paying does not grant editing rights.

See [`docs/guest-checkout.md`](docs/guest-checkout.md) for the implemented lifecycle, security boundaries, optional ownership, and tests.

Existing domains show the original brand summary and **BAYAR & LANJUT MENDAKI**.
Any visitor can contribute without matching an email or using the original
browser. Email is optional receipt metadata. Each visitor creates their own
payment on the same brand; retries reuse that visitor's matching usable order.
Paying never grants profile-edit rights or ownership. The [sandbox archive guide](docs/guest-checkout.md#optional-sandbox-archive)
provides a dry-run-first operator tool that preserves the entire financial history.

## Local setup

For guided **Supabase Cloud development with mock payments**, see
[`docs/supabase-development.md`](docs/supabase-development.md). Migration and
connection checks are automated through `npm run supabase:migrate` and
`npm run supabase:verify`; `npm run dev:cloud` starts port 3317.

Requires Node.js 22+ (tested with Node 24), npm, and a Supabase project/local stack for guest checkout, Auth administration, and Storage.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev -- --port 3317
```

Set `NEXT_PUBLIC_APP_URL=http://localhost:3317` if using that port. Port 3000 may already be occupied; do not stop unrelated services.

For a **read-only visual preview without credentials**, set `DEMO_MODE=true` and run development. Thirty fictional brands are rendered and the development banner is prominent. This does not create fake production payments or bypass authentication. Today remains empty because visual fixtures do not pretend to be today's settlements.

For the **working mock payment flow**, connect Supabase and set `PAYMENT_PROVIDER=mock`, `DEMO_MODE=false`. It uses the real database settlement function and is not an in-memory financial simulation. Production build/start rejects either `PAYMENT_PROVIDER=mock` or `DEMO_MODE=true`.

## Environment variables

See `.env.example`. Never put a real secret in Git or a `NEXT_PUBLIC_` variable.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Canonical origin, redirects, checkout return URL, CSRF origin check |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public/publishable project key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only trusted operations and storage uploads |
| `PAYMENT_PROVIDER` | `midtrans` (default), `ipaymu`, or `mock` (development only) |
| `IPAYMU_ENVIRONMENT` | `sandbox` for staging; `production` for live iPaymu |
| `IPAYMU_VA` | Server-only iPaymu merchant VA |
| `IPAYMU_API_KEY` | Server-only iPaymu API Key matching the selected environment |
| `MIDTRANS_SERVER_KEY` | Server-only Midtrans sandbox/live key |
| `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY` | Reserved for embedded Snap; hosted Snap redirect does not require this key |
| `MIDTRANS_IS_PRODUCTION` | `false` for sandbox, `true` for live |
| `RESEND_API_KEY` | Transactional notification sender |
| `EMAIL_FROM` | Resend-verified sender domain/address |
| `CRON_SECRET` | Strong random bearer token for notification worker |
| `APP_TIMEZONE` | Documented locked value `Asia/Jakarta`; code/SQL intentionally do not permit alternate ranking zones |
| `DEMO_MODE` | Explicit development-only read-only fictional leaderboard |
| `DATABASE_URL` | Migration/test connection, never read by browser |
| `SEED_OWNER_ID` | Existing development Auth user UUID for fixture ownership |
| `ALLOW_DEMO_SEED` | Must be `true` to explicitly seed fictional payments |
| `E2E_CONNECTED` | Enables optional full local-Supabase browser workflow; see tests |

Supabase keys are required for server-side submission, payments, logo uploads, and administration. Guest checkout never requires a Supabase Auth session. Unconfigured public pages show honest empty states. Unconfigured sign-in shows a configuration message. No automatic admin or mock-auth fallback exists.

## Supabase and migrations

Use separate development and production projects. Apply all migrations in filename order through Supabase CLI migrations (`supabase link`, then `supabase db push`), or a trusted database migration pipeline. Local Supabase CLI configuration is included; use `supabase start` / `supabase db reset` for a disposable local stack. Docker is needed for the full local stack.

Committed migrations:

1. `202609060001_core.sql`: schema, indexes, RLS, public ranking queries, submission, moderation, settlement, audited adjustments, click recording, logo bucket.
2. `202609060002_categories.sql`: the 15 locked initial categories.
3. `202609060003_operations.sql`: financial/repeat-payment metrics, outbox claims, audited category editing.
4. `202609060004_hardening.sql`: distributed checkout rate limit (10/user/minute), DB ownership/approval guard, competitor rank history.
5. `202609060005_brand_edits.sql`: reviewed profile revisions, settlement-time initial/top-up classification, verification activity.
6. `202609110001_guest_checkout.sql`: ownerless pending listings, guest orders/rate limits, live estimates, immediate activation, receipt outbox, optional claims, and post-publication moderation.

No arbitrary browser mutation grants exist for spend, payment status, verification, moderation, membership, or role. The public profile does not join owner/contact emails or rejection reasons. Public click events are not readable by clients.

### Optional email OTP for admin / ownership

In Supabase Auth, enable email sign-in and configure the Site URL and permitted callback URL (`<origin>/auth/callback`). The email template must include `{{ .Token }}` to show the OTP expected by the form; use a 6-digit OTP (the form also accepts 8 digits). Configure production SMTP and delivery limits. `/auth/callback` additionally supports the standard PKCE code exchange and always redirects to `/dashboard`, never a caller-provided external URL.

### First admin

First sign in normally. In a trusted SQL console, identify the exact user UUID from Auth and run:

```sql
update public.profiles
set role = 'admin'
where id = '<EXACT_AUTH_USER_UUID>'::uuid;
```

Verify the affected row and visit `/admin`. Never bootstrap using user-editable metadata, query strings, or a browser role update. This privileged one-time action cannot be performed using the publishable key.

## Mock payment walkthrough

1. Apply all migrations and configure Supabase with PAYMENT_PROVIDER=mock and DEMO_MODE=false.
2. Open /submit without logging in. Fill the brand, logo, category, contact email, and bid.
3. Click **BAYAR & MULAI MENDAKI**. The brand and payment remain pending.
4. On /payment/[publicReference], click **DEV: Simulasikan pembayaran berhasil**.
5. Shared settlement activates the brand and adds spend exactly once. See Overall/category ranks, follow **LIHAT POSISI**, and return to the mountain.
6. On the public brand page select **LANJUT MENDAKI**. Any guest can pay another bid; the profile and membership stay unchanged.
7. Admin moderation happens after publication. Suspend/reject preserves the financial ledger.

SMTP and OTP templates are unnecessary for this flow. Optional receipt/claim email is delivered by the separate outbox worker.

### Database demo seeds

Create a development Auth user, set `SEED_OWNER_ID`, `ALLOW_DEMO_SEED=true`, and load `.env.local` into the process:

```powershell
node --env-file=.env.local scripts/seed.mjs
```

The script creates 30 obviously fictional `Demo Pendaki` brands across categories and credits mock fixture orders via settlement. It respects the checkout rate limit, so it takes about three minutes. Never run against a production project. The command refuses `NODE_ENV=production` and refuses without explicit seed opt-in. Category seeds alone contain no paid totals.

## Midtrans sandbox

1. Obtain sandbox Server Key from Midtrans dashboard. Set `PAYMENT_PROVIDER=midtrans`, `MIDTRANS_IS_PRODUCTION=false`, `MIDTRANS_SERVER_KEY=<sandbox key>`.
2. Use an HTTPS preview/staging URL connected to the development Supabase project; set `NEXT_PUBLIC_APP_URL` to the exact origin.
3. Set Midtrans Payment Notification URL to **`https://<host>/api/payments/midtrans/webhook`**. Finish URL is created server-side as `/payment/[publicReference]`.
4. Submit a test brand through public checkout and pay using Midtrans sandbox instruments. Snap is hosted by Midtrans and returned as its checkout URL.
5. Verify `paid` appears only after official SDK status verification. Verify amount and order match; replay notification and confirm total unchanged.
6. If notification is delayed, the initiating guest session can request server reconciliation from the status page. Browser redirect/callback never credits spend.

Only `settlement` or `capture` with accepted fraud status counts as paid. Unknown/authorized/challenge states stay unpaid. Provider failure preserves the created order for reconciliation; do not assume a request timeout means no provider transaction exists.

Official references: [Midtrans webhook guidance](https://docs.midtrans.com/docs/https-notification-webhooks), [official Node SDK](https://github.com/Midtrans/midtrans-nodejs-client), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client).

## Refunds and audited adjustments

There is deliberately no editable total-spend input. Full refund/provider refund notifications create an operational audit alert and require reconciliation; they do not secretly remove spend. A trusted operator can invoke `adjust_spend(admin_uuid, brand_uuid, signed_integer_amount, reason, optional_payment_uuid)` through a controlled server/SQL workflow. Supplying a payment UUID requires a paid matching full-refund amount and sets that payment `refunded` transactionally. Partial refunds use documented signed adjustments after review. No provider refund is initiated automatically by this application.

Reconciliation of the all-time cache: sum original successful payments (`paid` **or** `refunded`, since refunded principal remains in the original ledger) plus all signed adjustments. Do not subtract full refund adjustments twice. Today intentionally sums only currently `paid` payments in the WIB window. Adjustments do not pretend to be today's new promotional payments.

## Resend and notifications

Verify a sending domain, set `RESEND_API_KEY`, `EMAIL_FROM`, and `CRON_SECRET`. `/api/cron/notifications` requires `Authorization: Bearer <CRON_SECRET>`. `vercel.json` schedules it once daily (`0 0 * * *`, 00:00 UTC / 07:00 WIB) for Hobby-compatible staging. Vercel Hobby invocation timing is approximate. Notifications wait for this daily worker run; payment settlement, activation, and ranking remain immediate and independent of email. Vercel runs cron jobs on the project's Production deployment, so the staging project should use sandbox credentials there. For faster delivery later, use a plan supporting more frequent cron or invoke the same authenticated endpoint from an external scheduler. Keep `CRON_SECRET` configured; the handler and outbox remain unchanged.

Approval and lost Overall #1 / Category #1 / Overall Top 10 / Category Top 3 events enter an outbox with 30-minute event dedupe buckets. Worker claims use row locks/leases; Resend calls use outbox IDs as idempotency keys. Failed sends retry up to eight times. Development without a key logs only kind and brand UUID (not email or private contents). Production without Resend retains failed jobs for operator review; it does not claim delivery.

## Tests and validation

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm exec playwright install chromium
npm run test:e2e
```

Browser tests use an isolated port **3317**, a real dev server, explicit fictional data, and widths 375/390/430/768/1280. Tests assert marker overlap, tap size, viewport overflow, popovers, category navigation, brand profile, search, Today empty state, and authentication gates. Output screenshots/traces are ignored by Git.

The guest connected browser test is `tests/e2e/connected.spec.ts`. It verifies real Storage upload, pending payment, mock settlement, public ranking, polling, and top-up without Auth. Use a disposable local Supabase with `E2E_CONNECTED=true`, or explicitly select the development Cloud project with `E2E_GUEST_CLOUD=true`. See `docs/guest-checkout.md` for commands and fixture retention. Run the public demo suite separately.

For PostgreSQL integration, create an **empty disposable database whose name ends `_test`**, then:

```powershell
$env:DATABASE_URL='postgresql://postgres@127.0.0.1:55439/palingatas_test'
npm run test:db
```

The runner creates minimal Supabase-compatible Auth/Storage schemas and roles in that isolated database, then applies the actual migrations and exercises actual SQL. It does not emulate settlement or RLS in JavaScript. Use a new empty database for each run; it intentionally does not drop an existing database. PostgreSQL-only tests do not substitute for live Supabase Auth, Storage, PostgREST, or Midtrans sandbox acceptance tests.

## Vercel deployment

1. Push reviewed source and lockfile to your Git repository, import it into Vercel as a Next.js application.
2. Apply migrations to the intended Supabase project before serving traffic.
3. Configure production environment variables. `DEMO_MODE=false`, `PAYMENT_PROVIDER=midtrans`; choose sandbox/live Midtrans consistently. Never ship mock fixtures to the production DB.
4. Build command `npm run build`; install `npm ci`; no output-directory override. Runtime writes use Supabase, not local disk.
5. Configure Auth redirect/OTP delivery, webhook notification URL, Resend sender, and cron schedule.
6. Run guest staging acceptance and duplicate-webhook tests. Review Terms/Privacy TODOs, operator identity/contact, refund process, tax/privacy/consumer obligations before a paid public launch.

This repository does not contain Vercel/Supabase/Midtrans credentials and does not claim a live deployment or real provider acceptance test without them.

## Security and operational notes

- Integer rupiah only. Guest checkout validates status, current target, amount, session controls, strict fields, and rate limits. Editing and moderation still require verified ownership/admin. The database independently guards creation and settlement.
- A single PostgreSQL advisory lock prioritizes correct rank snapshots over maximum payment throughput. Scale only after measurement.
- Server-generated UTC settlement timestamps break spend ties; WIB Today uses a half-open calendar-day range. Stable UUID ordering resolves equal timestamps.
- No HTML rendering of submitted content. Only http/https stored websites; website redirects never use a supplied query URL. Click recording happens after the redirect response and failure does not block navigation. Click counts are raw, not unique visitors or fraud-audited analytics.
- Image decoding rejects unsupported formats, huge pixel counts, small dimensions, and oversized files. Storage browser writes are not granted.
- `next/font`, SSR initial content, fixed mountain size, bounded queries, small client components, no WebGL, no animation loop. Reduced-motion rules disable transitions.
- Analytics is an opt-in typed browser event hook with no installed tracking provider. No email/IP is put into analytics by default.
- Retain backups/PITR as appropriate, monitor 5xx webhooks and unprocessed outbox/refund alerts, and run ledger reconciliation routinely.

## Deliberate V1 limits / remaining launch actions

No monthly/yearly board, rank reservations, refunds for being overtaken, attacks, social graph, reviews, crypto, rewards, 3D, or complex CMS. Logo/domain/name/category ownership changes are reviewed operationally; self-service revisions cover tagline/description. Financial corrections use audited operations, not a casual admin input. No automated legal moderation or unique-click/fraud analytics.

Supabase Cloud guest submission, Storage upload, mock settlement, ranking and top-up have passed browser acceptance. Real Midtrans sandbox settlement, optional Auth/Resend delivery, Vercel deployment, and final legal review remain external launch actions. Lighthouse 90+ is an aspiration, not an unmeasured claim. See `docs/verification.md` for actual run results and remaining acceptance checks.
