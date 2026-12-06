# STORVA payments: how money moves, and what to set up

## How the money moves today (what the code does)
- There is ONE set of Razorpay keys for the whole platform (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
- Merchant plan payments (Growth ₹249, Premium ₹899) are Razorpay subscriptions created with those keys.
- Shopper payments in a merchant's store (UPI / online) are Razorpay orders created with the SAME keys.
- So every online payment lands in the Razorpay account that owns the keys. Razorpay then settles it to the bank
  account linked to that Razorpay account, on that account's settlement schedule.
- COD orders never touch Razorpay; the merchant collects cash.
- Merchants can save their payout bank details (Settings), but STORVA does not send money to merchants automatically:
  there is no payout or split transfer in the code. Until that exists, paying merchants their share is a manual step
  (use the order list and the Razorpay dashboard to reconcile).

## Setup (the red "Missing" badges on Billing)
1. Razorpay Dashboard > Settings > API Keys > generate Test keys first. Live keys need completed KYC and activation.
2. Razorpay Dashboard > Settings > Webhooks > add `https://storva.online/api/public/razorpay-webhook`
   - Active events: `subscription.*`, `payment.failed`, `payment.captured`, `order.paid`, `refund.created`,
     `refund.processed`, `refund.failed`
   - Set a webhook secret of your own.
3. Vercel > Project > Settings > Environment Variables (Production):
   - `RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
   - `RAZORPAY_WEBHOOK_SECRET` (the same secret as step 2)
4. Redeploy. The three badges on the Billing page should turn green.
5. Test with a Razorpay test payment before switching to Live keys.

## Subdomains (storename.storva.online)
`DNS_PROBE_FINISHED_NXDOMAIN` means no DNS record exists for the subdomain yet. See CHANGES-2026-12-05.md and the
Vercel wildcard domain steps: add `storva.online` and `*.storva.online` to the project, then either use Vercel
nameservers, or at your DNS provider add `NS _acme-challenge -> ns1.vercel-dns.com. and ns2.vercel-dns.com.` plus
`CNAME * -> cname.vercel-dns-0.com.`
