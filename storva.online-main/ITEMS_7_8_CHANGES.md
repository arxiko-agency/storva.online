# STORVA: fixes for audit items 7 (data leaks) and 8 (dependencies)

Unzip over the project root so every file lands on the same path. 12 files plus this note.

| File | Action | What it fixes |
|---|---|---|
| `src/lib/redact.ts` | NEW file | Item 7: strips emails and phone numbers from provider error text. |
| `src/lib/safe-error.ts` | NEW file | Item 7: raw database errors are logged on the server and replaced with a generic message. Messages raised on purpose by your own SQL functions (P0001) still reach the user. |
| `src/lib/security-headers.ts` | NEW file | Item 7: baseline security headers (nosniff, frame protection, Referrer-Policy, Permissions-Policy, HSTS). Only active on Render (RENDER=true) or SECURITY_HEADERS=on, so the Lovable preview still works. |
| `src/server.ts` | REPLACE whole file | Item 7: applies the headers to every response, including the error page. |
| `src/lib/gmail.server.ts` | REPLACE whole file | Item 7: provider response body is redacted before it is logged or thrown. |
| `src/lib/whatsapp.server.ts` | REPLACE whole file | Item 7: same redaction for WhatsApp errors (the full body used to be thrown too). |
| `src/lib/razorpay.server.ts` | REPLACE whole file | Item 7: logs only error code, reason, field and a redacted description instead of the whole response. |
| `src/lib/whatsapp.functions.ts` | REPLACE whole file | Item 7: owner_id filter added to messages, templates, products, orders, webhook events, draft and inbound lookups (second layer on top of RLS), plus 8 raw error messages replaced. |
| `src/lib/profile.functions.ts` | REPLACE whole file | Item 7: 2 raw error messages replaced. |
| `src/lib/billing.functions.ts` | REPLACE whole file | Item 7: 1 raw error message replaced. |
| `src/lib/ai.functions.ts` | REPLACE whole file | Item 7: 2 raw error messages replaced. |
| `.gitignore` | NEW file | Item 7: keeps .env, node_modules and build output out of Git. |
| `render.yaml` | REPLACE whole file | Item 8: build uses npm ci (exact lockfile versions). Checked with a dry run against your package-lock.json. |

After adding `.gitignore`, remove tracked build files once: `git rm -r --cached .wrangler .tanstack tsconfig.tsbuildinfo`

## Checked before packaging
- Every changed `.ts` file parses, and `tsc` reports no new errors in them. The one error in `profile.functions.ts` (line 13, `avatar_url`) was already there: the generated `types.ts` has no `avatar_url` column.
- `redactPII` and the header helper were run: headers are applied on Render, skipped elsewhere, and cookies, redirects and 204 responses stay intact.
- `npm ci --legacy-peer-deps --dry-run` passes with your lockfile.
- Not run: the full app, Razorpay payments, WhatsApp or email sends. Test checkout in Razorpay test mode after deploying.

## After deploying
`curl -sI https://YOUR-APP/ | grep -iE "x-frame|nosniff|referrer|permissions|content-security|strict-transport"`

## Not included: needs your decision or testing
1. **Bank account numbers stored in plaintext (High).** Needs an encryption key, a migration and a backfill. Options: Supabase Vault or app-level AES-GCM, or store only last4 plus a payout token.
2. **Merchant phone and address shown publicly on the storefront.** Needs `show_phone` and `show_address` toggles in the settings UI and in the storefront data.
3. **Order lookup rate limit uses a forgeable IP header.** Depends on what sits in front of Render. Test by sending a fake `cf-connecting-ip` header and seeing whether it gets a fresh limit.
4. **Shopper phone numbers in `localStorage`** (`storefront-orders.ts`, `demo-storefront.ts`). Needs a change to the order-tracking flow.
5. **Is migration 0023 applied?** Run: `select pg_get_functiondef('public.storefront(text)'::regprocedure) ilike '%is_active%' as has_active_filter;` If false, hidden products are public. Move the file into `drizzle/migrations`.
6. **RLS check** for the WhatsApp tables: `select tablename, policyname, cmd, qual from pg_policies where tablename like 'whatsapp%';`
7. **Dependency upgrades** (nitro beta to rc, recharts 3, `drizzle-kit`, other majors, `^` ranges). These need a build and UI test, so do them in a separate step.
8. **Full CSP.** Only the frame, object and base rules are enforced. A full policy needs browser testing with Razorpay checkout and Google Fonts.
9. **Two lockfiles** (`package-lock.json` and `bun.lock`). Keep one.
10. **Start script** is still missing for Render (item 5). Not touched here.
