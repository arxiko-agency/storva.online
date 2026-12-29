-- Ensure all four plans (Free, Starter, Pro, Enterprise) exist with limits and features
INSERT INTO public.plans (id, name, price_monthly, price_yearly, product_limit, order_limit, storage_mb, ai_limit, trial_days, features, sort, is_public) VALUES
  ('free',       'Free',       0,       0,        25,   50,    100,   20,   0,  '["basic_ai"]'::jsonb, 0, true),
  ('starter',    'Starter',    24900,   249000,   100,  500,   1024,  200,  14, '["basic_ai","image_ai"]'::jsonb, 1, true),
  ('pro',        'Pro',        89900,   899000,   1000, 5000,  10240, 1000, 14, '["basic_ai","image_ai","marketing_ai"]'::jsonb, 2, true),
  ('enterprise', 'Enterprise', 249900,  2499000,  NULL, NULL,  51200, 5000, 14, '["basic_ai","image_ai","marketing_ai","recommendations"]'::jsonb, 3, true)
ON CONFLICT (id) DO UPDATE SET
  name = excluded.name,
  price_monthly = excluded.price_monthly,
  price_yearly = excluded.price_yearly,
  product_limit = excluded.product_limit,
  order_limit = excluded.order_limit,
  storage_mb = excluded.storage_mb,
  ai_limit = excluded.ai_limit,
  trial_days = excluded.trial_days,
  features = excluded.features,
  sort = excluded.sort,
  is_public = excluded.is_public;
