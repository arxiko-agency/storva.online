# Mandatory mobile number verification

Every signed-in account must confirm a mobile number with a one-time code (OTP) before it can open the dashboard or use any
merchant feature. There is no skip button and no bypass flag.

## How it works

1. After sign-in (Google, email or login link) the visitor lands on `/verify-mobile` if the auth server says the account has
   no confirmed number.
2. They pick a country code (default +91) and enter the number. The page calls `supabase.auth.updateUser({ phone })`:
   **the auth backend generates the code and sends the SMS**.
3. They enter the 6-digit code. The page calls `supabase.auth.verifyOtp({ phone, token, type: 'phone_change' })`: **the auth
   backend checks the code**. Only then does it set `phone` and `phone_confirmed_at` on the account.
4. Resend uses `supabase.auth.resend({ type: 'phone_change' })`, locked for 60 seconds on the page (the backend enforces its own
   limit as well).
5. Migration `0014_verified_mobile_number.sql` copies the confirmed number into `profiles.mobile` / `profiles.mobile_verified_at`
   with a trigger. A second trigger rejects any attempt by the browser to write those two columns.

Later logins skip the page: the number stays confirmed on the account. It is asked for again only if the number is removed.

## Where it is enforced

| Layer | File |
| --- | --- |
| Dashboard route | `src/routes/_authenticated/route.tsx` |
| Every merchant page (app shell) | `src/components/store-shell.tsx` |
| Every merchant server function | `src/integrations/supabase/verified-user-middleware.ts` (checks the signed token's `phone` claim) |
| Database | `profiles` columns written only by the trigger in migration 0014 |

## Required before this goes live

- Apply `drizzle/migrations/0014_verified_mobile_number.sql`.
- In the authentication settings, enable the **Phone** provider and connect an SMS provider (Twilio, Twilio Verify, MessageBird,
  Vonage or TextLocal), or a Send-SMS hook to your own gateway.
- **India:** SMS to Indian numbers must go through a DLT-registered sender ID and template. Without it, codes to +91 numbers
  are blocked by carriers.
- Until the SMS provider works, nobody can finish verification and the dashboard stays closed for everyone. Test with a
  real phone number before deploying to customers.
