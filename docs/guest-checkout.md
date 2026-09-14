# Guest checkout

**Isi brand → pilih bid → bayar → langsung mulai mendaki.**

`/submit` is public. The form includes logo, category, optional contact email,
and an integer rupiah amount starting at Rp10.000. It does not create an Auth
user or require an OTP. `/brand/[slug]/bid` lets another guest promote an active
brand without changing its profile or acquiring membership.

## Financial boundary

`POST /api/submissions` validates a bounded multipart request, decodes the logo
with Sharp, and invokes `create_guest_checkout` through the server-only Supabase
client. A transaction creates the `pending_payment` brand, private contact data,
and payment. A request UUID and guest session hash make submission retries reuse
the same order. A normalized domain remains unique, including pending listings;
an existing eligible listing returns its public summary (name, category, rank,
and spend). The form switches to **BAYAR & LANJUT MENDAKI** and sends only payment
fields to `/api/payments`. Replacement profile/logo data is ignored. No duplicate
brand is created, and no original contact is exposed or overwritten.

`POST /api/payments` handles guest contributions. It only accepts brand ID, optional contact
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

With `PAYMENT_PROVIDER=ipaymu`, the same checkout uses iPaymu's hosted page and
signed callback instead. Canonical callback/return URLs use `NEXT_PUBLIC_APP_URL`.
The [iPaymu guide](ipaymu.md) covers Sandbox configuration, verification and
switching back to Midtrans. Both adapters retain the shared financial boundary.

Settlement retains the advisory lock, payment row lock, event/transaction
uniqueness, integer ledger, Today WIB boundaries, and ranking history. Paid
pending brands become active immediately. Suspended/rejected brands stay hidden
even if an already-issued payment settles later; the money still enters the
ledger. Neither approval nor email delivery is required for activation.

The development-only mock endpoint reads the amount from the existing payment
and invokes the same settlement function. A reference alone cannot authorize a
mock payment: the initiating or recovered guest session must have payment
access. Production rejects mock.

## Status, retry, and privacy

The status page polls trusted database state every five seconds while visible
and pending. Its response contains no email, session hash, provider transaction
ID, or claim token. Only an authorized payment session gets that order's
hosted-checkout link and reconciliation control. Any visitor may retry a terminal
failed/expired/cancelled/denied order by creating their own contribution to its
eligible brand. Retry never changes the profile or copies the original payer's
email. A provider timeout leaves the original order available for reconciliation.

`pa_guest` is a random HttpOnly, SameSite=Lax cookie lasting 30 days. It grants
payment-session controls, not brand editing. A new browser receives a fresh cookie
automatically and may immediately create its own payment for the same brand.
No login, OTP, previous email, original browser, or ownership proof is required.
Email is optional receipt metadata and is never compared to the listing contact.

Migration `202609140001_open_brand_contributions.sql` removes the previous
contact/session ownership gate from contribution creation. `recover_guest_checkout`
locks the existing brand row and reuses only the current payer's usable order
matching session, amount, transaction email metadata and provider environment.
Another visitor creates an independent order on the same brand, without access
to a previous payer's checkout. Historical access grants remain private; new
contributions do not create cross-session access grants or brand memberships.

The migration also preserves compatibility for records retained from the
Auth-first lifecycle. Unpaid, never-published `submitted` and `approved`
listings transition to `pending_payment` without contact matching.
A `draft` is eligible only if it has no creator or members. Existing
creators, members, private contacts, profiles and verification remain unchanged.
The transition is audited and commits atomically with payment recovery. Suspended
and rejected listings, owned drafts, prior paid/refunded events, paid timestamps,
spend adjustments and nonzero spend cannot use this compatibility path. Active
listings continue through ordinary guest top-up.

Legacy Auth-first payments may have no `payer_email`. A new contribution stores
only the newly supplied receipt email, or null. Migration application does not
bulk-convert old records or create payments for them. Recover through the
submission form without email; no manual cleanup is necessary for an eligible
legacy submission.

Expired/failed/cancelled/denied payments create a fresh order on the same unpaid
pending brand. A missing payment, or initialization without a saved checkout URL
older than 15 minutes, can also recover. Concurrent matching requests from the
same payer share one new order; repeated request keys retain their original
order. Old payment rows remain intact. Recovered pending Midtrans orders are checked with the authenticated
status API, and terminal/paid responses use the shared settlement function before
recovery is re-evaluated. A timeout or 404 never proves expiry: Midtrans can return
404 before the visitor chooses a payment method ([Midtrans guidance](https://docs.midtrans.com/docs/snap-advanced-feature)).
Orders with an existing checkout URL are not expired solely based on local age.
If the authenticated status API specifically returns 404 for an abandoned Snap
session, a conditional database lease allows a token refresh on the **same order
ID**, at most once per 15 minutes. It retains the amount/reference and changes
only checkout metadata. Network errors do not trigger refresh. Midtrans describes
this token replacement in its [technical FAQ](https://docs.midtrans.com/docs/technical-faq).

## Optional sandbox archive

Migration `202609130001_pending_recovery.sql` also adds a service-only archive RPC
and provider-environment provenance. This is an operator tool, not a public route.
Preview candidates from the configured development project:

```powershell
node --env-file=.env.local scripts/archive-unpaid-sandbox.mjs
```

After reviewing an eligible ID, explicitly archive that one submission:

```powershell
$env:ALLOW_SANDBOX_CLEANUP='true'
node --env-file=.env.local scripts/archive-unpaid-sandbox.mjs --apply --brand <UUID> --reason "Abandoned sandbox test submission"
Remove-Item Env:ALLOW_SANDBOX_CLEANUP
```

The RPC atomically rechecks: pending, ownerless, zero spend, older than one day,
no spend adjustments, no paid/refunded payments, no usable checkout, and only
known mock/sandbox orders. Unknown historical Midtrans environments and live
orders are excluded. It marks the listing rejected and records an audit reason;
it never deletes financial events, payments, brand details or logos. **The domain
remains reserved.** Use ordinary recovery, not archive, when intending to resume
payment for the same domain. No cleanup is performed automatically.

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

When a payer supplies an email, receipt jobs are committed with settlement and delivered separately by the
existing notification worker. Missing Resend/SMTP leaves the receipt deferred;
development logs only its kind and brand ID. Provider failures cannot reverse
settlement. A payment without email settles normally without a receipt job.
Admin/optional ownership still use Supabase Auth.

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
