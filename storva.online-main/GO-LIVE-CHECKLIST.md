# STORVA go-live checklist

1. `npm install` then `npm run build` (must finish with no errors).
2. Database: run `drizzle/migrations/0000` to `0016` in order on your Supabase project.
3. Render env vars: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
   SUPABASE_SERVICE_ROLE_KEY, APP_URL, BREVO_API_KEY, MAIL_FROM (+ RAZORPAY_* if taking payments).
4. Confirm `supabase/config.toml` points to the project you deploy.
5. After deploy open `/api/public/health` - it must return status "ok".
