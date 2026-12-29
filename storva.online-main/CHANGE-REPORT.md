# Change report: strict TypeScript fixes

Base: STORVA-loginloop-fix.zip. Nothing was pushed or deployed, and no database was contacted.

## Results (local)
| Check | Before | After |
|---|---|---|
| TypeScript errors | 140 | 0 |
| Tests passed / failed / skipped | 235 / 15 / 35 | 235 / 15 / 35 |
| Production build | passed | passed |

Test counts are from a copy inside a Git repository; without one, 2 more tests fail.
No `any`, `ts-ignore`, `ts-expect-error` or non-null `!` was added. Existing ones were left as they were.

## Modified files
- vite.config.ts, src/lib/product-form-rules.ts, src/lib/src/lib/product-form-rules.ts, src/lib/orders.functions.ts, src/routes/_authenticated/onboarding.tsx: bracket access.
- src/integrations/supabase/types.ts: HAND-EDITED. Added the profile columns that drizzle/migrations/0024 defines and the file lacked. Regenerate from the real Supabase project.
- src/lib/orders.functions.ts: shipping_address typed as Json.
- src/lib/order-alert-email.ts: order_number may be null (as in the database types). A null number would print as "null" in the e-mail, as it could before.
- src/lib/billing.functions.ts: explicit PlanId type.
- src/lib/analytics.functions.ts: real Supabase client type replaces an `any`; row types added.
- src/lib/theme-rules.ts: `blueprint: ""` where premium features are stripped (the value was already dropped there).
- src/lib/upload-rules.ts: optional fields accept undefined.
- src/routes/_authenticated/onboarding.tsx: Field error type; fallback confetti colour.
- src/routes/shop.$slug.tsx: corrected cart type guard.
- src/components/settings-workspace.tsx: removed a lookup of `usage.plan_name`, which was never set.
- src/components/store-shell.tsx: VISIBLE CHANGE. It read `storeName`, which never existed, so it now reads `store_name` and shows the saved store name.
- src/test/photo-templates-upi.test.ts: used fonts the app has removed; now uses Lora and Rubik.

## Five tables missing from the generated types
platform_admin_security, subscription_coupons and subscription_coupon_redemptions (migration 0022) are used by the code through untyped clients. product_categories and store_settings (migration 0017) are not queried directly. All five are defined in the SQL, cause no TypeScript error and were not added. Whether they exist in your live database was not checked.

## Coupon redemption and Template Gallery
Both exist: settings-workspace.tsx, store-shell.tsx, routes/billing.tsx and template-gallery-modal.tsx. An earlier audit wrongly suggested they might be missing. Not tried in a browser.
The two earlier Angular ZIPs do not contain these texts.

## 15 tests still failing
14 compare exact wording or layout in source files and need a product decision: update the test or the screen. 1 rejects the storva.online values in .env.example.
