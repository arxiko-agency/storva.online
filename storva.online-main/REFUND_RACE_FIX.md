# STORVA: refund race condition fix

This is the FULL project: your `storva-audit-fixes.zip`, plus `storva-fixes-items-7-8` (merged; its notes are in `ITEMS_7_8_CHANGES.md`), plus this refund fix. Nothing else to unzip on top.

## Deploy order matters
1. Apply `drizzle/migrations/0025_refund_reservation.sql`, then `0026_refund_finalize_release.sql`, FIRST.
2. Then deploy the app code. The new code reads `created` from the RPC result; against the old RPC that field is missing and every refund would be treated as a duplicate and never sent to Razorpay.
(Old code + new migration is safe.)

## Reservation lifecycle (0025 + 0026)
| Step | Call | Idempotent behaviour |
|---|---|---|
| Reserve (before Razorpay) | `record_order_refund(_status='pending', key)` | Same key again -> `created:false`, nothing changes, caller must not call Razorpay |
| Razorpay succeeded | `finalize_order_refund(order, key, status, razorpay_refund_id)` | Replay -> `replay:true`, no change. Different refund id on a linked row -> refused. Unknown key -> `NOT_FOUND` |
| Razorpay failed | `release_order_refund_reservation(order, key, error)` | Marks `failed` (amount counts again). Replay -> `already_released`. Never touches a row that has a refund id or is `processed` -> `already_finalized` |

All three take the same per-order lock. `record_order_refund`'s own behaviour is unchanged from 0025.

## What changed
| File | Change |
|---|---|
| `0026_refund_finalize_release.sql` | NEW. `finalize_order_refund` and `release_order_refund_reservation` (service_role only). |
| `types.ts` | The two new RPCs added to the generated types. |
| `0025_refund_reservation.sql` | `record_order_refund` (same signature) now: (1) under the existing `select ... for update` on the order, inserts a `pending` row for any new dashboard/auto refund *before* the caller touches Razorpay; (2) rejects the reservation with `REFUND_LIMIT` if pending + processed + new amount > order total. Returns `created`, `refund_status`, `pending_amount`, `remaining_refundable` in addition to the old fields. |
| `src/lib/refund-flow.server.ts` | NEW. `issueGatewayRefund()`: reserve -> Razorpay (only if this call created the reservation) -> `finalize_order_refund`, or `release_order_refund_reservation` on gateway failure. |
| `orders.functions.ts` | `refundOrder` (UPI path) and merchant-cancel auto refund use the helper. COD refunds go through the RPC limit too. |
| `store.functions.ts` | Customer self-cancel and late-payment auto refund use the helper. |
| `razorpay-webhook.ts` | Late-payment auto refund uses the helper. |

## Behaviour to know about
- A retry with the same idempotency key never reaches Razorpay again (`duplicate: true`).
- A `failed` row is not re-opened by a retry with the same key; start a new attempt (new key). A failed row stops counting against the total.
- Rows from the gateway (webhook, reconcile; `source = 'gateway'`) are always recorded, never rejected: that money already moved. If one matches an unfinished reservation (same order, payment and amount) it adopts that row instead of creating a second one.
- `orders.refunded_amount` is still processed-only. Pending is reported separately.

## Tested
- Real Postgres 16 with the real `order_refunds` DDL from 0018: 8 concurrent reservations of 400 on a 1000 order -> exactly 2 win; 6 concurrent same-key reservations -> 1 created; pending counts toward the limit; finalize, webhook adoption, gateway-over-limit, failed-then-retry, missing key and zero amount all behave as above.
- The helper run in Node against that database with a counting fake Razorpay: 10 concurrent refunds -> Razorpay called exactly 2 times; same key x10 -> exactly once; gateway error -> row `failed` and amount freed.
- 0026 on the same database: finalize (success, replays, different refund id refused, unknown key, missing id), release (pending -> failed, replays, finalized/processed rows never released, unknown key no-op, webhook-linked row not released, failed row reopened by gateway proof), and 10x finalize racing 10x release on one reservation -> one consistent row.
- `tsc`: no new errors versus the original tree under the same `node_modules` (all errors pre-existing). Vitest: same 41 pass; `app-routing.test.tsx` already fails on the original tree (missing generated `routeTree.gen`).
- Not run: the real Supabase API (the test called the function over a direct connection) and real Razorpay.

## Known gaps (not changed)
1. **Stuck reservation.** If the server dies after reserving but before Razorpay is called, that `pending` row with no `razorpay_refund_id` holds the amount until cleared. Find them: `select * from order_refunds where status='pending' and razorpay_refund_id is null and created_at < now() - interval '15 minutes';` After confirming in Razorpay that nothing was issued, set them to `failed`. An automatic sweep would be a good follow-up.
2. **Ambiguous gateway error.** If Razorpay creates the refund but the HTTP call times out, the row is marked `failed` and the amount is freed, so a manual retry could double-refund (this was true before too). The webhook will still record the real refund, so the ledger stays correct.
