# Guest checkout

**Isi brand → pilih bid → bayar → langsung mulai mendaki.**

`/submit` is public. The form includes logo, category, required contact email,
and an integer rupiah amount starting at Rp10.000. It does not create an Auth
user or require an OTP. `/brand/[slug]/bid` lets another guest promote an active
brand without changing its profile or acquiring membership.

## Financial boundary

`POST /api/submissions` validates a bounded multipart request, decodes the logo
with Sharp, and invokes `create_guest_checkout` through the server-only Supabase
client. A transaction creates the `pending_payment` brand, private contact data,
and payment. A request UUID and guest session hash make submission retries reuse
the same order. A normalized domain remains unique, including pending listings;
an active duplicate offers a top-up link. Pending duplicates never expose the
original contact or allow overwriting the pending listing.

`POST /api/payments` handles guest top-ups. It only accepts brand ID, contact
email, amount, request key, optional target, and bot fields. It rejects profile,
ownership, verification, payment-status, and spend-total overrides. Target
prices are recalculated server-side; a changed price requires another click.
`estimate_placement` counts the full live database rather than a paginated client
snapshot. Equal spend places the later settlement behind the earlier one.

Snap uses Midtrans's hosted redirect checkout for mobile compatibility. Its
finish URL is `/payment/[publicReference]`. QRIS and other payment methods are
configured in Midtrans. Browser callbacks and redirect query strings do not
settle or activate anything. The existing webhook checks the official SDK's
authenticated status, then invokes the shared `settle_payment` function.

Settlement retains the advisory lock, payment row lock, event/transaction
uniqueness, integer ledger, Today WIB boundaries, and ranking history. Paid
pending brands become active immediately. Suspended/rejected brands stay hidden
even if an already-issued payment settles later; the money still enters the
ledger. Neither approval nor email delivery is required for activation.

The development-only mock endpoint reads the amount from the existing payment
and invokes the same settlement function. A reference alone cannot authorize a
mock payment: the initiating guest cookie must match. Production rejects mock.

## Status, retry, and privacy

The status page polls trusted database state every five seconds while visible
and pending. Its response contains no email, session hash, provider transaction
ID, or claim token. Only the initiating session gets the hosted-checkout link,
reconciliation control, and retry control. Retry is allowed for terminal
failed/expired/cancelled/denied orders and creates a separate order without
changing the brand. A provider timeout leaves the original order available for
reconciliation; it never triggers blind creation of another charge.

`pa_guest` is a random HttpOnly, SameSite=Lax cookie lasting 30 days. It grants
payment-session controls, not brand editing. A lost cookie does not hide public
payment results but requires operator help to recover a still-private pending
checkout. Incomplete pending listings/logos are retained for reconciliation;
automatic expiry cleanup is a future maintenance job, not a financial deletion.

Contact email stays in private `brand_private`/`payments`/outbox tables. No new
anonymous insert/update grants exist. New RPCs are service-role-only. Guest
mutations require an exact Origin, bounded bodies, strict schema validation,
safe URLs, decoded/resized WebP logos, honeypot validation, and database-backed
rate limits per session and hashed network identity. Vercel's trusted IP header
is used on Vercel. On other deployments set `TRUST_PROXY=true` only behind a
proxy that replaces incoming X-Forwarded-For. Without that configuration the
server uses a conservative shared rate-limit bucket.

On Vercel, the Origin must exactly match the HTTPS host routed by Vercel
(`X-Forwarded-Host`, or `Host` if absent). This allows the project's assigned
domain or preview alias without requiring it to equal `NEXT_PUBLIC_APP_URL`.
The forwarded host is trusted only when the server runs on Vercel; other hosts
still use the configured app origin. Missing, foreign and opaque Origins are
rejected. Guest Snap creation and retry use this same validated origin for the
per-payment finish URL, never a redirect URL supplied in form data.
Keep `NEXT_PUBLIC_APP_URL` configured for canonical metadata and background
notification/claim links, which have no incoming request origin.

An optional Turnstile verification hook accepts `bot_token`. The default flow
loads no CAPTCHA script. Enabling `TURNSTILE_SECRET_KEY` also requires wiring a
widget to supply that token; leave it empty until needed.

## Ownership and email

Receipt jobs are committed with settlement and delivered separately by the
existing notification worker. Missing Resend/SMTP leaves the receipt deferred;
development logs only its kind and brand ID. Provider failures cannot reverse
settlement. Admin/optional ownership still use Supabase Auth.

An initial guest receipt can contain an optional claim link. Its unpredictable
256-bit token is HMAC-derived from the random server secret, random job ID, and
expiry window so retries can resend the same token without storing it in clear
text. Only a SHA-256 hash is stored. The link uses a browser fragment to keep the
raw token out of access logs and referrers. Tokens expire within seven days,
are single-purpose and single-use, and require login with the matching confirmed
contact email. Redeeming creates a **pending claim request**, not membership.
An admin must verify ownership and record a reason before granting management.
Payment or confirmation of an arbitrary contact email never proves brand ownership.

Admin brand detail now supports claim review and ownerless submissions.
Post-publication suspend/reject, category changes, ownership verification,
private contacts, logo review, revisions, payment ledger, and audit remain.
The first five migrations are unchanged; migration `202609110001_guest_checkout.sql`
adds the new lifecycle and preserves legacy privileged submission semantics for
existing owner tooling. Public checkout does not use the legacy submission RPC.

## External setup

Core mock development needs Supabase URL, publishable key, server key, and applied
migrations. It works without Supabase email templates, custom SMTP, or Resend.

For real payment acceptance, configure a Midtrans sandbox/live server key and a
matching HTTPS app origin. Register `/api/payments/midtrans/webhook` as the
notification URL and enable QRIS/payment methods in Midtrans. Hosted finish URLs
are generated per order by the server. Real provider settlement requires a
separate sandbox acceptance run; mock tests do not establish it.

For optional receipts/claim email configure `RESEND_API_KEY`, verified
`EMAIL_FROM`, `CRON_SECRET`, and the existing notification cron. Admin/claim login
may require the optional Auth URL/template setup documented in the Supabase guide.

## Validation commands

- `npm test`: ranking, API validation/authorization, webhook trust, submission,
  and receipt isolation tests.
- `npm run test:db`: all migrations plus legacy and guest ledger/RLS/claim tests
  in a new disposable local database ending `_test`.
- `npm run test:e2e`: public demo, mountain, and responsive guest-form tests.
- Set `E2E_CONNECTED=true` for a disposable local Supabase, or explicitly opt in
  with `E2E_GUEST_CLOUD=true` for the development Cloud project, then run
  `node --env-file=.env.local node_modules/@playwright/test/cli.js test connected.spec.ts`.
  The Cloud test creates a uniquely named `Demo Guest` fixture, retains its mock
  ledger, and suspends it at the end. It sends no email and creates no Auth user.
- For production build verification, override `PAYMENT_PROVIDER=midtrans` and
  `DEMO_MODE=false` in the build process; keep local development settings at mock.
