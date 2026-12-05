# Deploying STORVA outside Lovable (Render + Supabase) — order alerts without WhatsApp

## What happens when a customer orders
1. Storefront calls `placeOrder` -> database function `place_order` creates the order atomically.
2. Database trigger `orders_new_order` writes an **in-app notification** and queues an **email** in `notification_outbox`.
3. The same request immediately tries to send (waits at most 6 s, never fails the order) the queued email (`processOutbox`), to the merchant's verified sign-in address, with
   order lines, customer details and an "Open order in dashboard" link (`<your-domain>/orders`).
4. The dashboard order list and the bell update live (Supabase Realtime; needs migration 0015)
   Migration 0016 makes the trigger failure-safe: a problem creating the notification/email queue row can never cancel the order..
5. Failed emails retry with growing delays (up to 5 tries, hourly job as backup). Each failure and its error text shows in Notifications > Delivery log, with a **Retry** button that re-queues the same row (it can never create a second email) `POST /api/public/jobs/notifications` (see "Retry job").
WhatsApp is never required. It only runs for merchants who connect their own WhatsApp.

## 1. Database (Supabase SQL editor)
Existing database? Run `database/verify-schema.sql` (read-only) first and apply only the migrations marked MISSING. Never reset it.
Dashboard says "Could not find the function public.analytics_report … in the schema cache"? Migration 0004's functions are missing: run `database/hotfix-reapply-0004-analytics.sql` (safe to re-run, deletes nothing), then re-run the verify script.
New database, in this order:
`database/schema.legacy.sql`, then `drizzle/migrations/0000 … 0017` (each `.sql`, in numeric order). Then enable
Realtime is already handled by 0015. Authentication: enable Email provider (confirm email ON).
Sign-in email delivery from Supabase's built-in sender is rate-limited; add custom SMTP in Supabase for production.

## 2. Email provider (pick one)
- **Brevo (easiest):** create account, verify one sender address, create an API key. Set `BREVO_API_KEY` and
  `MAIL_FROM="STORVA Orders <that-verified-address>"`.
- **Resend:** needs a verified domain for `MAIL_FROM`. (Without a domain Resend only delivers to your own address.)

## 3. Cloudflare Workers & Pages (Recommended)
- **Cloudflare Workers (Workers Builds — recommended):**
  - Build command: `npm install && npm run build`
  - Deploy command: `npx wrangler deploy`
  - Output / Static Assets directory (`wrangler.jsonc`): `.output/public` (Worker entry: `.output/server/index.mjs`)
- **Cloudflare Pages:**
  - Build command: `npm install && npm run build:cf-pages` (or `npm run build`, which auto-detects `CF_PAGES=1`)
  - Build output directory: `dist` (contains `_worker.js/index.js`, `_routes.json`, and `assets/`)
- Set all variables from `.env.example` in Cloudflare Dashboard -> Settings -> Variables and Secrets (`VITE_*` variables must be available at build time).

## 4. Render
New -> Blueprint (uses `render.yaml`) or a Web Service: build `npm install --legacy-peer-deps && npm run build`,
start `npm run start`. Set every variable in `.env.example` (VITE_* values must exist **at build time**, so redeploy after
changing them). Check `https://<service>.onrender.com/api/public/health` -> `database: true`, `email: true`.

## 4. Retry job (optional but recommended)
Render free web services sleep. Use cron-job.org (or Render Cron) to POST hourly to
`https://<domain>/api/public/jobs/notifications` with header `Authorization: Bearer <LOVABLE_CRON_SECRET>`.

## Known limits off Lovable
- "Continue with Google" through the default (`lovable`) mode works only on Lovable-hosted domains. Elsewhere set `VITE_EMAIL_LOGIN=true` (email + password) and/or `VITE_GOOGLE_OAUTH_MODE=supabase` (needs the Google provider enabled in your own Supabase). See docs/AUTH-AND-EMAIL.md.
- Mobile OTP is **off by default**. Set `VITE_REQUIRE_MOBILE_VERIFICATION=true` only after an SMS provider works.
- AI Studio needs `LOVABLE_API_KEY` (Lovable gateway); the rest of the app works without it.

## 5. Branded store subdomains (optional)
By default, storefronts run on `https://<your-domain>/shop/<store-slug>`.
To serve storefronts on `https://<store-slug>.<your-domain>`:
1. Add a wildcard DNS CNAME/A record for `*.<your-domain>` pointing to your app host (Vercel/Render).
2. Add the wildcard domain `*.<your-domain>` in your hosting dashboard so TLS certificates are provisioned.
3. Set both `VITE_STOREFRONT_BASE_DOMAIN=<your-domain>` (at build time) and `STOREFRONT_BASE_DOMAIN=<your-domain>` (at runtime), then redeploy.
4. Direct `/shop/<store-slug>` links continue to work as fallback.
