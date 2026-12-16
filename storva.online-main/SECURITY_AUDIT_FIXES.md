# STORVA audit: fixes applied in this zip

Apply `drizzle/migrations/0024_audit_fixes.sql` to the database FIRST, then deploy.

| # | Finding | Change |
|---|---------|--------|
| 1 | No webhook | `src/routes/api/public/razorpay-webhook.ts`: HMAC check on raw body, event-id dedupe (`webhook_events`), re-fetches payment and compares amount/currency, handles payment/refund/subscription events, auto-refunds late payments on cancelled orders. Also `/api/public/health` (render health check). |
| 2 | Renewals never extended plans | Webhook handles `subscription.charged/activated/halted/cancelled/completed`. |
| 3 | Anyone could edit AI credit config | `isAdminEmail` fails closed; `saveAiCreditConfig` also requires `checkPlatformAdmin`. |
| 4 | Double refund | `refundOrder` reserves the idempotency key (unique index) before calling Razorpay, never records a failed refund after money moved, counts pending refunds. |
| 5 | Paid-but-cancelled, no refund | `payment.failed` no longer cancels the order; `failStorefrontPayment` ignores in-flight/inconclusive payments; late payments auto-refund. |
| 6 | GST-exclusive undercharge | `place_order` (migration 0024) adds tax to the total. |
| 7 | UTR in `razorpay_payment_id` | `markOrderUpiPaid` no longer writes it (UTR stays in the audit log). |
| 9 | Stock held forever | Cron `POST /api/public/hooks/expire-pending` (Bearer `LOVABLE_CRON_SECRET`, run every ~15 min). |
| 10 | Customer overwrite via checkout | `place_order` keeps existing customer details and no longer clears `erased_at`. |
| 11 | PIN secret fallback | Token secret fails closed. |
| infra | env | `render.yaml` adds ADMIN_EMAILS, SUPER_ADMIN_TOKEN_SECRET, RAZORPAY_*. |

## Set up after deploy
1. Set `ADMIN_EMAILS` (required now) and the Razorpay keys.
2. In Razorpay Dashboard add webhook `https://<app>/api/public/razorpay-webhook` with your `RAZORPAY_WEBHOOK_SECRET`.
3. Schedule the expire-pending cron.

## NOT changed (needs your decision)
Items 8, 12-17 and the low-severity list from the audit (cancelCustomerOrder races, `.or` filter, RLS/grants verification, coupons, headers/CSP, plaintext bank numbers, platform-wide Razorpay settlement model). Verify live grants on `orders` before anything else.
Build passes (`npm run build`); pre-existing TypeScript errors in untouched files remain. Payment flows were not tested against Razorpay: test in test mode first.
