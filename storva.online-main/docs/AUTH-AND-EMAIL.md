# Email, sign-in, mobile verification and environment variables

Nothing here contains secret values. Fill the blanks yourself in your host's environment settings (Render > Environment).

## 1. Order e-mail alerts
**Recipient:** the merchant's verified sign-in e-mail (`auth.users.email`, must have `email_confirmed_at`).
**Sender:** one platform address you control (`MAIL_FROM`). STORVA cannot send *from* each merchant's own Gmail: that would need
per-merchant Google OAuth, which is not implemented.

| Provider | Required variables | Notes |
|---|---|---|
| Brevo (recommended) | `BREVO_API_KEY`, `MAIL_FROM` | Create key at Brevo > SMTP & API > API keys. Verify one sender address (Senders & IP). No domain needed. Free plan ~300 mails/day. |
| Resend | `RESEND_API_KEY`, `MAIL_FROM` | `MAIL_FROM` must use a domain verified in Resend. |
| Lovable Gmail connector | `GOOGLE_MAIL_API_KEY`, `LOVABLE_API_KEY` | Only exists on Lovable-hosted projects (connector gateway `connector-gateway.lovable.dev`). One connected Gmail account sends everything. Not available on Render. |

Also set `APP_URL` (e.g. `https://storva.onrender.com`) so the "View order" link is correct behind a proxy.
Missing today (not in the ZIP, by design): all of the above. Until one provider is set, orders still appear in the dashboard and the bell;
email rows show **Not sent** in Notifications > Delivery log with a Retry button, so nothing is lost once you configure it.
`GET /api/public/health` shows `"email": true` when a provider is configured.

## 2. Sign-in
| Method | Works on | Switch |
|---|---|---|
| Google via Lovable broker | Lovable-hosted domains only | default (`VITE_GOOGLE_OAUTH_MODE` unset/`lovable`) |
| Google via your Supabase | any host | `VITE_GOOGLE_OAUTH_MODE=supabase` + Google provider enabled in Supabase |
| Email + password, sign-up, forgot password | any host | `VITE_EMAIL_LOGIN=true` |
Switches are build-time: change them, then redeploy.

**Supabase > Authentication settings (your own project):**
1. URL Configuration: Site URL = `APP_URL`; Redirect URLs: `APP_URL/login` and `APP_URL/reset-password`.
2. Providers: Email enabled, *Confirm email* ON. (Google: add your Google OAuth client id/secret, and in Google Cloud add the callback
   `https://<project-ref>.supabase.co/auth/v1/callback`.)
3. SMTP: Supabase's built-in sender is heavily rate-limited. Set custom SMTP (Brevo: host `smtp-relay.brevo.com`, port 587, the SMTP login and
   SMTP key from Brevo > SMTP & API) so confirmation and reset e-mails reach people.
Flow: sign in -> session stored by supabase-js (persists in the browser) -> `/login` sends you to the page you wanted (safe same-site paths only,
default `/dashboard`) -> sign-up trigger `handle_new_user` creates `profiles` + free `subscriptions` -> logout in the sidebar (Settings has "sign out everywhere").
Password reset: "Forgot password?" -> e-mailed link -> `/reset-password` -> new password.

## 3. Mobile number verification (SMS OTP) — optional, never WhatsApp
Off by default. Turn on with `VITE_REQUIRE_MOBILE_VERIFICATION=true` (build-time) **only after** an SMS provider works, otherwise nobody can finish verifying.
Uses Supabase's phone-change flow (`updateUser({phone})` then `verifyOtp`), plain SMS. A personal number is fine; one number per account.
Missing configuration to activate it: Supabase > Authentication > Providers > Phone = enabled, plus an SMS provider (Twilio, Twilio Verify, MessageBird, Vonage or TextLocal)
with its account SID / auth token / sender. India: SMS to +91 needs a DLT-registered sender ID and template; without it carriers block the code.
When the flag is on the rule is enforced in the page guard, the app shell and every server function (and in the database for the profile columns).
Until then the account is still protected by a confirmed e-mail address; this is a documented switch, not a hidden bypass.

## 4. Environment variables: what the code reads vs what you must set
| Variable | Needed for | When | Required? |
|---|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | browser client | **build** | Yes |
| `VITE_SUPABASE_PROJECT_ID` | (listed in the example, not read by the code) | – | No |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | server functions, storefront, health | runtime | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | checkout, outbox, webhooks | runtime | Yes (never `VITE_`) |
| `APP_URL` | links in e-mails | runtime | Strongly recommended |
| `BREVO_API_KEY` + `MAIL_FROM` (or Resend) | order e-mails | runtime | For e-mail |
| `LOVABLE_CRON_SECRET` | hourly retry job auth (you invent it) | runtime | For retries |
| `VITE_EMAIL_LOGIN`, `VITE_GOOGLE_OAUTH_MODE` | sign-in methods | build | Yes, one sign-in method must work |
| `VITE_REQUIRE_MOBILE_VERIFICATION` | OTP gate | build | No |
| `LOVABLE_API_KEY` | AI Studio (Lovable AI gateway) | runtime | No (AI page unavailable without it) |
| `RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET` | paid plans | runtime | No |
| `SHIPROCKET_*` | courier booking | runtime | No |
| `WHATSAPP_API_KEY` | optional WhatsApp | runtime | **No** |
| `LOVABLE_DB_MIGRATION_URL`, `MONGODB_URI` | drizzle-kit / old Mongo import script only | local | No |
