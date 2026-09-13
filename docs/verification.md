# Verification record

## Duplicate domain and pending payment recovery — 2026-09-13

Replaced the unconditional pending-domain 409 with server-authorized recovery.
Active domains return their existing listing/top-up. Pending domains return the
original payment reference and continuation CTA. An original guest cookie or
matching private contact email authorizes payment controls only. Terminal orders
and abandoned no-URL initializations use a new order on the same unpaid brand;
no profile, ownership, payment history or ranking rules are overwritten.

- 129 unit/API tests passed, including active/pending recovery, authoritative
  Midtrans reconciliation, 404 token refresh using the same order, stale retry,
  hostile request fields and preservation of existing checkout authorization.
- All seven migrations and full SQL integration passed in a fresh disposable
  local database. Added expired/failed/denied/cancelled and no-payment recovery,
  concurrent order and Snap refresh leases, no duplicate brand, contact-bound
  access, paid-ledger preservation and audited sandbox archive checks. Actual
  anonymous sensitive mutations remain denied.
- Seventh migration applied to development Supabase Cloud. Verified TLS,
  migration history, RLS (including private guest payment access), public API,
  server key, optional Auth and Storage checks passed.
- Public Chromium: 14 passed, including active/pending duplicate continuation on
  375px mobile. Connected Cloud mock Chromium: passed separately, including
  real logo upload, unknown-session denial, recovery from a new browser with
  the original contact email, no profile/membership changes, same payment/amount,
  recovered-session settlement, polling, mountain ranking and guest top-up.
  The uniquely named mock fixture was suspended, with its financial records kept.
- Lint, typecheck and production build passed. Build used process-only Midtrans
  configuration; local development remains mock.
- Sandbox archive dry run succeeded with no eligible candidates and no writes.
  SQL tests verified refusal for paid, live, unknown-environment, recent and
  usable orders. The tool archives one explicitly selected unpaid submission
  with an audit reason; it does not delete records or release its domain.

Midtrans token renewal follows the documented same-order replacement behavior
([technical FAQ](https://docs.midtrans.com/docs/technical-faq)). Real Midtrans
payment/expiry acceptance still requires Sandbox testing; mock and SDK-boundary
tests do not establish real provider settlement. No email or dashboard redirect
configuration changes are required for this refactor.

## Deployed guest Origin rejection — 2026-09-13

Reproduced HTTP 403 with `Akses ditolak.` on both `/api/guest/session` and
`/api/submissions` using the deployed site's own Origin, before creating any
brand/payment. The session endpoint can produce this error only from
`assertOrigin`: it compared the browser Origin exclusively with the configured
canonical app URL. That comparison failed for the deployed domain; it ran before
cookies, rate-limit RPCs, brand inserts, or Midtrans. This was not an Auth gate or
an anonymous database write. No deployed environment values were inspected or
exposed.

The fix compares Origin to Vercel's routed HTTPS host only on Vercel, retaining
the explicit configured-origin check elsewhere. Guest first checkout, top-up and
retry pass that validated origin to Snap's per-payment finish URL. No client
redirect field is accepted. Auth, service-key handling, database migrations,
RLS, financial settlement and anti-abuse limits are unchanged.

- 104 unit/API tests passed. The new integration-style test keeps the real
  guest/session/Origin guards and checkout orchestration, mocks only external
  clients/logo upload, and verifies an unauthenticated first payment reaches
  Midtrans's SDK with the correct finish URL despite a stale canonical URL.
  It verifies modern server-key selection, rejects hostile fields, and never
  creates an Auth client. Other new tests cover foreign/missing/opaque Origins,
  malformed forwarded hosts and spoofed headers outside Vercel.
- All six migrations and the full PostgreSQL integration suite passed in a fresh
  local test database. Actual `anon` statements could not insert a brand, change
  spend/payment status/verification, edit a profile, become owner or become admin.
- Lint, typecheck and production build passed. Build used process-only Midtrans
  mode; local payment configuration remains mock. The initial sandbox build
  could not fetch Google Fonts; the build passed with network access.

Vercel documents [routed request headers](https://vercel.com/docs/headers/request-headers)
and [overwriting of client-supplied X-Forwarded-Host](https://vercel.com/changelog/protection-against-react-router-vulnerability-cve-2025-31137).

## Guest-first checkout — 2026-09-12

This section supersedes earlier auth-first checkout acceptance below.

- Lint and strict typecheck: passed.
- Unit/API tests: 73 passed across five files, including guest field allowlists,
  Rp9.999 rejection, consumer email, duplicate domains/request keys, webhook trust,
  body limits, private-state rejection and email failure isolation.
- PostgreSQL integration: all six migrations passed in the isolated
  `palingatas_guest_2_test` database. The existing ranking/ledger/RLS suite and new
  guest suite passed: pending exclusion, activation without approval, duplicate
  settlement, concurrent requests, failure/expiry, top-up without editing or
  membership, Overall/category/Today ranks, suspended/rejected exclusion,
  receipt outbox, private email, expiring single-use claims and admin review.
- Supabase Cloud development: sixth migration applied; all six versions verified.
  Verified TLS, RLS, public categories/leaderboards, server credentials, optional
  Auth and private Storage bucket checks passed.
- Cloud Chromium acceptance: guest form with actual logo upload → pending brand
  and payment → shared mock settlement → polled paid result → Overall/category/
  Today rank → highlighted mountain arrival → guest top-up. Passed without Auth
  cookies, OTP, SMTP or Resend. Wrong-session settlement was rejected; repeated
  settlement did not double spend. Public status/profile exposed no contact email.
  Only uniquely named test fixtures were suspended; the mock ledger was retained.
- Public Chromium suite: 12 passed. The connected test is skipped by default and
  passed separately with explicit development Cloud opt-in. Mountain/navigation
  checks cover 375/390/430/768/1280px; guest preview covers 375/768/1280px; top-up
  preserves a selected amount and prevents profile editing.
- Production build passed with process-only `PAYMENT_PROVIDER=midtrans` and
  `DEMO_MODE=false`. `.env.local` remains `PAYMENT_PROVIDER=mock`.
- Visual inspection: responsive submission preview and paid result screenshots.
  Fixed the Next.js local image query allowlist for real uploaded logos.

Real Midtrans account settlement, QRIS availability, optional Auth inbox/receipt
delivery and deployment are not established by mock tests. No SMTP configuration
is necessary for core development. External steps and operational limits are in
[guest-checkout.md](guest-checkout.md).

## Supabase Cloud development follow-up — 2026-09-11

- Applied all five repository migrations through the official Supabase CLI;
  verified all five versions in remote migration history.
- PostgreSQL connection passed with a verified TLS client socket and official
  Supabase CA; checked application tables, RLS, and the enabled Auth profile trigger.
- Public API returned 15 initial categories; both leaderboard queries passed.
- Publishable and server keys validated. Auth API access, Email provider, and
  new user signup checks passed. Storage `brand-logos` bucket settings passed.
- Cloud-backed `/` and `/auth/login` returned HTTP 200. Chromium confirmed that
  anonymous `/dashboard` navigation redirects to the OTP login form. Callback
  without a code redirects to login. Demo fixtures are disabled; payments use mock.
- Migration helper syntax and ESLint checks passed after CLI password forwarding,
  error reporting, and Session pooler TLS validation fixes.
- Actual OTP email delivery/login and upload/payment acceptance remain untested.
  Cloud dashboard Site URL, redirect allowlist, and email templates require
  dashboard confirmation; they cannot be inferred from a successful Auth API call.

## Earlier local verification

Verified on Windows, Node.js 24.16.0, Next.js 16.3.4 and isolated PostgreSQL 18, September 2026.

| Check | Actual result |
| --- | --- |
| ESLint | Passed, no errors or warnings |
| Strict TypeScript | Passed; also checked by final production build |
| Unit / API tests | 36 passed across 2 files |
| PostgreSQL integration | Passed against all 5 actual migrations |
| Public browser smoke | 8 passed in Chromium |
| Full local Supabase browser flow | 1 skipped: local Supabase credentials/services not configured |
| Production build | Passed; public content and protected dynamic routes generated successfully |
| Runtime dependency audit | `npm audit --omit=dev`: 0 vulnerabilities |
| Client bundle boundary | No `SUPABASE_SERVICE_ROLE_KEY` or `MIDTRANS_SERVER_KEY` references found in `.next/static` |
| Responsive QA | 375, 390, 430, 768, 1280 px passed |

Database checks covered duplicate successful webhook, cumulative top-up, failed/expired exclusion, simultaneous settlement, earlier-reached ties, Today ties, suspended exclusion, categories, Rp9.999 rejection / Rp10.000 acceptance, denied client spend mutation, denied direct settlement RPC, denied role escalation, private-brand access, click aggregation, real SQL WIB midnight boundaries, approval before order creation, reviewed owner edits, initial/top-up classification, rank history and repeat-payment metrics. Tests use a minimal Auth/Storage schema around the real PostgreSQL implementation; they do not simulate financial writes in JavaScript.

API tests covered unauthenticated checkout, ownership, approval/suspension, cross-origin rejection, minimum amount, changed-target reconfirmation, ignored frontend success, failed official provider verification, trusted verified amount/status, and verified-order matching.

Browser checks covered homepage, category navigation, brand profile, Today empty state, search retaining actual ranks, protected route redirects, anonymous mock rejection, marker count and non-overlap, 44px minimum marker tap height, viewport overflow, popover bounds, mobile navigation, and readable mobile search width. Screenshots were inspected; fixes included mobile search layout, heading wrapping, and hidden skip-link rendering.

The first browser run accidentally reached an unrelated service on port 3000. Those results were discarded. All recorded passing browser results use the isolated PalingAtas test server on port 3317. That unrelated service was not modified.

No Lighthouse score is claimed. No successful external email delivery, live Supabase session/upload, real Midtrans payment, or Vercel deployment is claimed.

The isolated PostgreSQL test server was stopped after verification. Test database files and screenshots remain in Git-ignored local directories; no unrelated service was stopped.

External acceptance requires a Supabase project (Auth/Storage/PostgREST), Midtrans sandbox account, Resend sender and Vercel account. Local PostgreSQL tests exercise real migrations, financial transactions and RLS, but cannot establish delivery or provider-account configuration.

Before paid launch: configure those services, run `connected.spec.ts` against disposable local Supabase, run real sandbox checkout/webhook replay on staging, verify the outbox sender and schedule, reconcile refund operations, complete Terms/Privacy review, and deploy the tested source. The step-by-step setup is in `README.md`.
