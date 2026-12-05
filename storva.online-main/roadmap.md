# Roadmap
- [x] Friendly Google/auth error messages
- [x] Auth tests
- [x] Enable Lovable Cloud + Google/email sign-in
- [x] Finish the STORVA database schema
  - [x] Add missing columns: products (compare_at_price, hsn_code, gst_rate), order_items (hsn_code, gst_rate, taxable_value, tax_amount), orders (shipping/GST/invoice/tracking/timestamps, place_of_supply), customers (cod_blocked), whatsapp_connections (catalog_synced_at)
  - [x] Create missing tables: store_themes, theme_versions, store_commerce_settings, notifications, notification_preferences, notification_outbox, audit_log, store_events, invoice_counters (+ grants + RLS)
  - [x] Create missing functions: place_order, set_order_status, update_order_shipping, track_store_event, analytics_report, gst_report, hit_rate_limit, claim_outbox, finish_outbox, prepare_outbox
  - [x] Triggers: audit log, low-stock alert, new-order alert + queued email, place-of-supply fill, signup profile/subscription
  - [x] storefront() returns published theme + commerce settings
  - [x] Seed plans rows (public: Free ₹0, Growth ₹249, Pro ₹899)
- [x] Typecheck clean (0 errors), 157 tests passing incl. 32 backend integration tests
- [x] Private product-images bucket created with per-owner folder rules
- [x] Product photo upload verified end to end: saved product and loaded photo persist after reload
- [x] Rename the customer-facing ₹249 plan to Growth; verified mobile pricing and 16 plan tests.
- Deferred: broad lint cleanup is outside this readiness check; latest audit reports 3,898 errors and 11 warnings, including 9 non-formatting errors.

## Environment and Google sign-in audit
- [x] Inspect environment, ignore rules, source exports, and deployment configuration without exposing secrets.
- [x] Add placeholder-only environment documentation and safe source-export exclusions.
- [x] Inspect Google OAuth; remove direct local OAuth fallback, preserve error classification, and enable managed providers.
- [x] Run all 163 tests (35 real-database integration tests), verify local browser behavior and readiness, and inspect the automatic successful build.
- [x] Inspect the actual exported source ZIP: 290 entries, no real env files or generated/dependency/repository metadata; placeholder example retained.
- [ ] Complete Google account selection and callback on a hosted site — blocked by the preview's Lovable login and the absence of an interactive Google session.
- [ ] Extend managed .gitignore rules for private env variants — platform refused automated edits; documented a local-only exclusion alternative.
- [x] Review deep security scan results: two private usage/subscription helper functions were publicly executable.
- [x] Restrict both exposed helper functions, reproduce then pass three privacy regression tests, and verify signed-in billing shows 1 / 25 products with no error alerts; mark both findings fixed.
