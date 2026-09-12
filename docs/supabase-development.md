# Supabase Cloud development

The repository uses `http://localhost:3317`, `PAYMENT_PROVIDER=mock`, and
`DEMO_MODE=false`. Cloud credentials belong only in the Git-ignored `.env.local`.
No Midtrans credentials are needed for this development flow.

Core guest checkout requires no OTP, Auth email template, custom SMTP, or Resend. Auth remains for admin and optional verified ownership. See [guest checkout](guest-checkout.md).

## Manual account setup

1. Create a dedicated development project, for example `palingatas-dev`, in the
   [Supabase Dashboard](https://supabase.com/dashboard). Save the database password.
2. From **Connect** and **Settings > API Keys**, fill the existing entries in `.env.local`:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
   DATABASE_URL=postgresql://postgres.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require
   ```

   `SUPABASE_SERVICE_ROLE_KEY` is the application's existing server-only variable;
   it accepts a new secret key or the legacy `service_role` key. Copy the actual
   **Session pooler** URI from **Connect**, use port **5432**, and replace its password
   placeholder with the database password (URL-encode special characters). This
   connection is separate from the API keys. Use all credentials from the same project.

The following Auth steps are **optional for admin/claim login**, not prerequisites for checkout:

3. In **Authentication > URL Configuration**, set **Site URL** to
   `http://localhost:3317` and add `http://localhost:3317/auth/callback` to redirect URLs.
4. In the Auth sign-in/provider settings, enable **Email** and new user signups.
   Set email OTP length to **6**. In Auth email templates, copy
   `supabase/templates/otp.html` into **Magic Link / OTP** and **Confirm signup**.
   It contains `{{ .Token }}` for the application's code-entry form.
5. For the first email login, use your Supabase organization member email. The
   default mail service only sends to organization members and currently limits
   sends to 2/hour. Other recipient addresses need **custom SMTP** in Supabase Auth.
   The app's `RESEND_API_KEY` handles app notifications; it does not configure Auth SMTP.

Sources: [API keys](https://supabase.com/docs/guides/getting-started/api-keys),
[database connections](https://supabase.com/docs/guides/database/connecting-to-postgres),
[email templates](https://supabase.com/docs/guides/auth/auth-email-templates),
[Auth SMTP](https://supabase.com/docs/guides/auth/auth-smtp).

## Repository automation

After the credentials are filled, the assistant runs:

```powershell
npm run supabase:migrate
npm run dev:cloud
```

`supabase:migrate` validates the development settings and checks that the database
URI matches the API project. It runs the official CLI's `db push --dry-run`, then
`db push`, then read-only validation. CLI migration history skips already-applied
files. It applies all repository migrations in filename order, including categories and
the logo bucket. It does not run database resets, demo seeds, or create admin users.
The database password is passed to the CLI in its environment, not shell arguments.

`npm run supabase:plan` previews pending migrations. `npm run supabase:verify`
checks PostgreSQL SSL, migration history, application tables/RLS, signup profile
trigger, public categories/leaderboard queries, server key access to Auth, email
signup settings, and Storage bucket configuration. It sends no email and writes
no test data. A successful check does not prove actual OTP delivery or upload.

The checked-in `supabase/config.toml` also provides local CLI configuration. Its
Auth settings and templates do **not** automatically update a Cloud project when
running `db push`; the dashboard steps above are required.

The existing `test:db` runner is for a disposable PostgreSQL test database, and
`E2E_CONNECTED=true` is restricted to a disposable local Supabase stack.
The guest browser test may explicitly select development Cloud with
`E2E_GUEST_CLOUD=true`; it retains the mock ledger and suspends its uniquely named
fixture afterward. Keep `E2E_CONNECTED=false` and `ALLOW_DEMO_SEED=false` normally.

## Acceptance after migration

For optional admin/ownership login, open `/auth/login`, request a code using your team-member email, and enter it in
the application. Successful login must reach `/dashboard` and create a matching
`public.profiles` row. Inbox access/code entry is manual. The assistant can then
check the database profile and application responses without exposing credentials.

Cloud connection was verified again on 2026-09-12. All six repository migrations are
applied and recorded, and the read-only database/Auth/Storage checks pass. The
local `.env.local` uses `sslmode=verify-full` with the official Supabase CA in
`.local-qa/supabase-ca.crt`. That certificate was downloaded over HTTPS from the
[same source used by the Supabase dashboard](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt).
The URI's leftover password template brackets were corrected after a successful
read-only authentication check. No password or API key is recorded here.

The CLI wrapper supplies both `SUPABASE_DB_PASSWORD` and `PGPASSWORD` for CLI/driver
compatibility. TLS verification inspects the actual client socket because
`pg_stat_ssl` through the Session pooler describes the separate database-side hop.

The Cloud guest browser flow passed real logo upload, pending checkout, mock
settlement, automatic activation, Overall/category/Today ranking, success polling,
return to the mountain, and guest top-up without Auth. An anonymous
browser visiting `/dashboard` redirects to `/auth/login`. Actual email delivery,
OTP entry, and Cloud dashboard URL/template acceptance remain manual checks.
Mock development settings intentionally cannot be used for a production build/start.
