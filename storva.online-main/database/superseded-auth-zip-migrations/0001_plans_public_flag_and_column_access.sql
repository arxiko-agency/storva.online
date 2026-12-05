ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true;

DROP POLICY IF EXISTS "plans readable" ON public.plans;
CREATE POLICY "public plans readable" ON public.plans FOR SELECT TO anon, authenticated USING (is_public);

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.plans FROM anon, authenticated;
GRANT SELECT (id, name, price_monthly, price_yearly, product_limit, order_limit, storage_mb, ai_limit, trial_days, features, sort, is_public) ON public.plans TO anon, authenticated;
GRANT ALL ON public.plans TO service_role;