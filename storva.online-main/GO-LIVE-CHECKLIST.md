# STORVA go-live checklist

1. `npm install` then `npm run build` (must finish with no errors).

2. Database setup — **never run destructive migrations against production without a verified backup and approval**:

   ### A. Genuinely New Database (Fresh Supabase Project)
   Run `database/schema.legacy.sql` **first**, then run all 26 migrations in `drizzle/migrations/` in exact order:
   1. `database/schema.legacy.sql` *(required base schema for a fresh database)*
   2. `0000_add_missing_commerce_columns.sql`
   3. `0001_create_missing_storva_tables.sql`
   4. `0002_add_checkout_place_order.sql`
   5. `0003_add_order_status_and_shipping.sql`
   6. `0004_add_tracking_reports_rate_limits.sql`
   7. `0005_add_outbox_queue_routines.sql`
   8. `0006_storefront_returns_theme_and_commerce.sql`
   9. `0007_add_store_alert_and_audit_triggers.sql`
   10. `0008_run_profile_setup_on_signup.sql`
   11. `0009_add_place_of_supply_catalog_time_and_photo_rules.sql`
   12. `0010_fix_outbox_finish_and_pricing_ai_tool.sql`
   13. `0011_keep_delivery_retry_time_when_retiring.sql`
   14. `0012_restrict_private_plan_and_usage_helpers.sql`
   15. `0013_seed_plans_and_single_signup_trigger.sql`
   16. `0014_verified_mobile_number.sql`
   17. `0015_realtime_notifications.sql`
   18. `0016_new_order_alert_never_blocks_checkout.sql`
   19. `0017_categories_store_settings_integrity.sql`
   20. `0018_payments_revenue_analytics.sql`
   21. `0019_ai_website_designer.sql`
   22. `0020_premium_ai_designer_and_domains.sql`
   23. `0021_bank_account_and_international_paypal.sql`
   24. `0022_analytics_admin_pin_coupons.sql`
   25. `0023_fix_place_order_checkout.sql`
   26. `0024_add_missing_profile_columns.sql`
   27. `0025_restrict_whatsapp_queue_functions.sql`

   ### B. Existing Database (Incremental Upgrade)
   - Take a full database backup first.
   - Do **not** re-run `database/schema.legacy.sql` on an existing database.
   - Apply only the unapplied migrations from `0000` to `0025` in exact ascending order.

3. Render env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, `BREVO_API_KEY`, `MAIL_FROM`, `ADMIN_EMAILS`, `ADMIN_PANEL_PIN`, `SUPER_ADMIN_TOKEN_SECRET` (+ `RAZORPAY_*` if taking payments).

4. Before public launch, populate `SUPPORT_CONTACT_CONFIG` in `src/routes/contact.tsx` with your verified business email, phone number, and address.

5. Confirm `supabase/config.toml` points to the project you deploy.

6. Keep `internationalPaymentsEnabled` and `paypalEnabled` disabled (`false`) until live gateway integrations are implemented and verified.

7. After deploy open `/api/public/health` — it must return status `"ok"`.
