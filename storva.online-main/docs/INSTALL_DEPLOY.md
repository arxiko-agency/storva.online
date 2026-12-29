# Installation and deployment

## Requirements
- Node.js 20+ with npm, or Bun 1.1+ (the lockfile `bun.lock` is the source of truth)
- Python 3.10+ with Playwright, only for the browser journey test
- A Lovable Cloud backend (or a compatible Postgres + Auth + Storage project)

## Install and run locally
```sh
bun install                 # or: npm install  (.npmrc sets legacy-peer-deps, needed by npm 10)
cp .env.example .env        # set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_SUPABASE_PROJECT_ID
bun run dev                 # or: npm run dev  → http://localhost:8080
bun run build               # production build
```
Server-only values (see [ENVIRONMENT.md](ENVIRONMENT.md)) must be available to the server process; in Lovable
Cloud they are managed as secrets automatically.

## Database
Fresh database: run `database/schema.legacy.sql` first, then every file in `drizzle/migrations/` in numeric order
(`0000_add_missing_commerce_columns` … `0016_new_order_alert_never_blocks_checkout`, 17 files; the list in
`drizzle/migrations/meta/_journal.json` matches the files exactly). Do not use the file names mentioned in older notes
(`0000_storva_base_schema`, `0001_modules_7_to_15`, `0002_ai_price_suggestion_tool` do not exist).

Existing database: do NOT re-run anything blindly. Run `database/verify-schema.sql` (read-only) in the SQL editor; apply only
the migrations that show MISSING. No migration drops tables, truncates, or deletes rows.

Then:
1. Create a **private** storage bucket `product-images` (5 MB limit) — migration 0013 creates it if absent.
2. Schedule `POST /api/public/jobs/notifications` hourly (`5 * * * *`) with `Authorization: Bearer <LOVABLE_CRON_SECRET>`.
3. Enable email/password sign-in (email confirmation on). Google sign-in only works on Lovable-hosted domains.
4. Mobile OTP (migration 0014) is optional: enable the Phone provider + SMS gateway, then build with
   `VITE_REQUIRE_MOBILE_VERIFICATION=true`. Leave it unset otherwise.
5. Public pricing: Free ₹0 (25 products), Growth ₹249, Pro ₹899 per month (seeded by 0013).

## Deploy
- **Lovable:** click Publish in the editor. The app deploys to an edge runtime; secrets stay in Lovable Cloud.
- **Self-hosted:** `npm run build` produces a Nitro server in `.output/` (Node preset by default; Vercel is auto-detected). Start it with
  `npm run start`. See `docs/DEPLOY.md` for Render.

After deploying:
1. Open `https://<domain>/api/public/health` and confirm `"database": true`.
2. Register the Razorpay webhook (see ENVIRONMENT.md) and connect Gmail / WhatsApp if needed.
3. Sign up, set your shop link under Products, add a product and place a test order at `/shop/<link>`.

## Google sign-in (what works where)
- **Lovable preview and published domains** (`*.lovable.app`, `*.lovableproject.com`, and custom domains connected in Lovable):
  "Continue with Google" goes through Lovable's managed OAuth broker (`/~oauth/initiate`, served by Lovable hosting) and
  returns to `<origin>/login`, which restores the session and continues to the page the visitor wanted (default `/dashboard`).
  Google credentials are managed by Lovable Cloud — there is no Google client ID or secret in this repository and none is
  needed in `.env`. Inside the editor preview (an iframe) sign-in opens in a popup and the session is shared with the editor.
- **`localhost`, `127.0.0.1`, `*.localhost` and private LAN addresses:** Google sign-in is **not supported**. The
  broker route does not exist on a standalone dev server, and the app deliberately does not fall back to the database
  client's own OAuth (that would bypass the managed broker). The login page shows a note saying so and tapping the Google button
  explains it; use email + password (or the email login link) locally.
- **Any other host** (self-hosted, Render, Cloudflare/Vercel without Lovable): the Lovable broker is **not available**; set `VITE_EMAIL_LOGIN=true` and/or `VITE_GOOGLE_OAUTH_MODE=supabase` (docs/AUTH-AND-EMAIL.md). Older text below that says Google is the only option is superseded. The app only skips the broker on
  the local hosts above, so on other non-Lovable domains the Google button would reach a 404 at `/~oauth/initiate`.
  Use Lovable hosting for Google sign-in, or use email sign-in.
- Return path is always lowercase `/login` (see `LOGIN_PATH` in `src/lib/auth-redirect.ts`). `/login` is never used as a post-login
  destination, so `?redirect=/login` falls back to `/dashboard` instead of looping.

