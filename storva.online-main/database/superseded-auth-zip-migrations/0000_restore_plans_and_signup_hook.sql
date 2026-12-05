INSERT INTO public.plans (id, name, price_monthly, price_yearly, product_limit, order_limit, storage_mb, ai_limit, trial_days, features, sort) VALUES
  ('free',   'Free',   0,     0,      25,   100,  500,   20,   0,  '["basic_ai"]'::jsonb, 0),
  ('growth', 'Growth', 24900, 249000, 500,  2000, 5120,  300,  14, '["basic_ai","image_ai","marketing_ai"]'::jsonb, 1),
  ('pro',    'Pro',    89900, 899000, NULL, NULL, 20480, 1500, 14, '["basic_ai","image_ai","marketing_ai","recommendations"]'::jsonb, 2)
ON CONFLICT (id) DO UPDATE SET name = excluded.name, price_monthly = excluded.price_monthly, price_yearly = excluded.price_yearly,
  product_limit = excluded.product_limit, order_limit = excluded.order_limit, storage_mb = excluded.storage_mb, ai_limit = excluded.ai_limit,
  trial_days = excluded.trial_days, features = excluded.features, sort = excluded.sort;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();