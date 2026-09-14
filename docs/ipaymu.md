# iPaymu hosted payments

PalingAtas supports `mock`, `midtrans`, and `ipaymu`. Provider selection affects
new orders; each payment retains its original provider and ledger history.
Guest checkout and top-up still require no login, OTP, or matching email.

## Sandbox setup on Vercel

Create a separate account at [iPaymu Sandbox](https://sandbox.ipaymu.com/).
Get the merchant VA and API Key from **Integration → API Key**. Sandbox and live
credentials are different; see [official onboarding](https://docs.ipaymu.com/en/docs/getting-started).
Neither credential belongs in a public variable, repository, client bundle or log.

Set these variables in the Vercel environment that serves the staging domain
(usually **Production** for the `master` deployment, even though payments use
Sandbox):

| Variable | Value |
| --- | --- |
| `PAYMENT_PROVIDER` | `ipaymu` |
| `IPAYMU_ENVIRONMENT` | `sandbox` |
| `IPAYMU_VA` | Your Sandbox merchant VA, stored privately |
| `IPAYMU_API_KEY` | Your Sandbox API Key, stored privately |
| `NEXT_PUBLIC_APP_URL` | `https://paling-atas.vercel.app` |

Keep existing Supabase variables configured and `DEMO_MODE=false`. Apply all
migrations with `npm run supabase:migrate`, then deploy the updated application.
Changing environment variables requires a new Vercel deployment.

The application supplies this `notifyUrl` with every order:

```text
https://paling-atas.vercel.app/api/payments/ipaymu/callback
```

If the dashboard asks for a callback URL, use that same URL. Under
[Sandbox integration settings](https://sandbox.ipaymu.com/integration/setting),
both `application/x-www-form-urlencoded` and `application/json` callbacks are
supported. The endpoint requires iPaymu's signature headers. Ensure deployment
protection does not intercept callbacks before they reach this public route.

`returnUrl` and `cancelUrl` are both generated per payment:
`https://paling-atas.vercel.app/payment/<publicReference>`.
There is no fixed success URL that marks payments paid. Query parameters from a
redirect never change the database payment state.

## Staging acceptance test

1. Wait for the new Vercel deployment to be Ready. Open `/submit` in incognito.
2. Submit a unique test domain, logo and category with Rp10.000; email may be
   empty. Click **BAYAR & MULAI MENDAKI**.
3. Confirm navigation to `https://sandbox.ipaymu.com/payment/...`. Choose a
   payment method on the hosted page and complete its Sandbox test instructions.
   Use only Sandbox simulation; do not make a real transfer for this test.
4. Return to `/payment/<publicReference>`. It stays pending until a signed
   callback succeeds, then shows paid status, spend and rank automatically.
5. Open the same brand from another browser, choose Rp10.000 and click
   **BAYAR & LANJUT MENDAKI**. Confirm the same listing reaches Rp20.000 after
   the second verified payment, without profile or ownership changes.
6. Redeliver the successful Sandbox callback through available provider tooling;
   spend must stay Rp20.000. Check admin payment history for one paid credit per
   order. An expired or abandoned checkout must not add spend.

If the provider rejects creation, the form displays a safe error and preserves
the local uncredited order. Its status page remains available on retry. An
abandoned initialization with no saved URL can create a fresh order after the
existing 15-minute recovery interval. Existing hosted URLs are never expired
merely because the browser returned or a request timed out.

## Implementation and trust boundary

- `src/lib/payments/providers/ipaymu.ts` implements API v2 hosted
  `POST /api/v2/payment`, configuration, signing, defensive response validation
  and callback verification. It contains no database or ranking logic.
- Outgoing signatures use SHA-256 of the exact serialized body and HMAC-SHA256
  with the API Key. Incoming signatures instead use the merchant VA. See
  [API signing](https://docs.ipaymu.com/en/docs/signature) and
  [callback normalization](https://docs.ipaymu.com/en/docs/callback).
- Callback normalization converts the four documented integer fields and
  `is_escrow`, supplies `additional_info=[]`, preserves other fields as strings,
  sorts keys and escapes slashes. PHP Unicode escaping is also supported.
  Signature comparison is timing-safe. Required external ID/timestamp headers
  are not used as authentication by themselves; the documented HMAC covers the
  normalized payload. Delayed valid callbacks are handled idempotently.
- The local order exists before the API request. `referenceId` is its unique
  `provider_order_id`; generic private `provider_metadata.session_id` stores the
  hosted session. No credentials or complete callback bodies are stored there.
- The callback checks provider, environment, order, session and exact product
  subtotal. `feeDirection=MERCHANT` keeps promotional spend equal to the chosen
  amount; provider fees reduce merchant proceeds, not credited spend. `paid_off`
  is never used as promotional spend.
- Documented callback pairs are `1/berhasil` (also `success`) → paid,
  `0/pending` → pending, `-2/expired` → expired. Undocumented or contradictory
  states fail closed instead of guessing success. Pending/expired only update
  uncredited order state, never invoke spend settlement or overwrite paid state.
- Only verified paid callbacks call existing `settle_payment`. Its locks, unique
  transaction/event constraints, ledger, activation, history, activity and outbox
  remain unchanged. Duplicate valid callbacks return 200. Invalid signatures
  return 401; processing failures return 503 for retry without private details.
- V1 iPaymu status checks read the local DB and await signed callbacks; they do
  not call Midtrans or assume success from a browser redirect. There is no
  iPaymu status-API reconciliation tool in this revision. For a missed callback,
  inspect the provider dashboard and arrange signed callback redelivery.

Migration `202609140002_ipaymu_provider.sql` extends the provider allowlist,
adds private generic metadata, and updates the recovery RPC's provider
validation. It does not rewrite settlement, paid history or anonymous RLS.

## Switching providers and production

Set `PAYMENT_PROVIDER=midtrans` to select the existing adapter, retaining the
Midtrans variables and notification endpoint. Both callback routes remain
available for outstanding orders from their own provider. New iPaymu checkouts
and iPaymu status checks never call Midtrans. Keep the old credentials available
while their provider still has outstanding notifications.

Local development stays `PAYMENT_PROVIDER=mock`. Mock uses the same settlement
RPC and is forbidden in a production runtime. Tests stub iPaymu HTTP requests
and signed callback fixtures; CI does not contact real payment APIs.

For live iPaymu, use `IPAYMU_ENVIRONMENT=production` and separate live credentials;
the adapter then uses `https://my.ipaymu.com`. Drain Sandbox orders before changing
that environment: the callback verifies the configured environment against each
order. iPaymu requires registered live domains and a static outbound server IP;
arrange compatible hosting/egress before going live. See the official
[IP/domain requirements](https://docs.ipaymu.com/en/docs/ip-domain-validation).
Sandbox acceptance does not establish live merchant/channel approval.
