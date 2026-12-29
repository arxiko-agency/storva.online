# STORVA merged package (2026-11-25)

Base = `project-source.zip` (newest: auth-errors/auth-guard, migrations 0000–0012 incl. private-helper security fix, Growth plan, current `supabase/config.toml` + generated `types.ts`).
Added from `STORVA-auth-security-fixed.zip`: `legacy/` (Express/Mongo app, archive), `docs/`, `database/` (legacy schema + migrations), `e2e/`, `scripts/` (Mongo→Supabase migration), `assets-originals/`, `SETUP.md`, `.npmrc`, `test:e2e` script, `.env.*` ignore rule.

Deliberately NOT used from the auth-security zip (old/conflicting), archived instead:
- `drizzle/migrations/0000–0003` -> `database/superseded-auth-zip-migrations/` (used plan id `starter`; app + live DB use `growth`; numbering collides with 0000–0012)
- its `plans.ts`/tests (`starter`), older login/reset-password (raw error.message), `package-lock.json`, stale status docs -> `legacy/auth-security-zip-docs/`

Open items (need your decision/environment):
1. Run `bun install && bun run build && bun run test` — not possible offline here.
2. Plans seed: added `drizzle/migrations/0013_seed_plans_and_single_signup_trigger.sql` (Free/Growth/Pro, DO NOTHING on conflict, drops the duplicate sign-up trigger, creates the private product-images bucket). Written and reviewed only; NOT executed against any database. Fresh-database order: `database/schema.legacy.sql` -> `drizzle/migrations` 0000-0013. Note AGENTS.md says Lovable manages `drizzle/`; confirm Lovable accepts this file.
3. `supabase/config.toml` points to project `bapvgqojvmvdjflwtqxo` (project-source). The other zip used `tucfelnmskawknuquqpd`. Keep the one you actually deploy.
4. `scripts/migrate-mongo-to-supabase.mjs` needs `npm i --no-save mongodb` (dependency removed from package.json).

## Audit fixes (2026-11-28)
- Email alerts now work off Lovable: Brevo / Resend (`src/lib/gmail.server.ts`), Gmail connector kept as fallback.
- Mobile OTP gate made opt-in (`VITE_REQUIRE_MOBILE_VERIFICATION=true`); it locked all merchants out without an SMS provider.
- Migration 0015 adds `notifications` (and `orders`) to the Realtime publication so the bell/orders update live.
- Added `npm start`, `render.yaml`, `docs/DEPLOY.md`; health check reports the new email providers.
- NOT verified: no network here, so `npm install`, build, tests and a live deploy were not run.
- Order alert email now has: order no., customer, phone, items+qty, total, payment method, delivery address and a direct `/orders?order=<id>` link (opens the order panel). `APP_URL` env sets the public address behind proxies.
- Migration 0016: failure-safe new-order trigger. Delivery log: Retry button for failed/not-sent rows; fixed 'queued' label.
- Login: added optional email+password / forgot-password (`VITE_EMAIL_LOGIN`) and native Supabase Google (`VITE_GOOGLE_OAUTH_MODE=supabase`); the Lovable-only Google broker cannot work on Render. See docs/AUTH-AND-EMAIL.md.

## Audit pass 2 (2026-11-28, offline sandbox)
Changed (nothing removed, no UI changes):
- `src/lib/order-alert.server.ts`: null-safe `owner?.user?.email_confirmed_at` (a missing user record now records "email not verified" instead of throwing).
- `src/routes/login.tsx`: the Lovable-only Google broker is now loaded only when that button is used (`await import(...)`), so it can never affect the login page loading on Render. Behaviour on Lovable hosts is unchanged.
- `render.yaml` / `.env.example`: `VITE_SUPABASE_PROJECT_ID` is read by no code, so Render no longer asks for it; removed a duplicated `LOVABLE_CRON_SECRET` line.
- `src/test/environment-config.test.ts`: the "placeholders only" rule failed on the documented non-secret switches (`VITE_GOOGLE_OAUTH_MODE`, `VITE_EMAIL_LOGIN`, `MAIL_FROM` example); those three keys are now allow-listed by exact format. Real-secret protection is unchanged.

Executed here: syntax parse of all 190 src files (esbuild, 0 failures); 137 unit tests across 18 files under a minimal vitest-compatible runner (0 failures).
NOT executed (no network / no credentials): npm install, vite build, full tsc type-check, real vitest, the TanStack-dependent tests (mobile-verification, razorpay-webhook, app-routing), backend integration tests, e2e, database migrations, and any deployment.
