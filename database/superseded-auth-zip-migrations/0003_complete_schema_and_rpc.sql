-- ==============================================================================
-- STORVA Migration 0003: Complete Production Schema, Tables, RLS, and RPCs
-- ==============================================================================

-- 1. Create missing tables if they do not exist
CREATE TABLE IF NOT EXISTS public.store_commerce_settings (
  owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  legal_name text DEFAULT ''::text NOT NULL,
  gstin text,
  business_address text DEFAULT ''::text NOT NULL,
  business_state text DEFAULT ''::text NOT NULL,
  gst_enabled boolean DEFAULT false NOT NULL,
  prices_include_gst boolean DEFAULT true NOT NULL,
  default_gst_rate numeric(5,2) DEFAULT 18 NOT NULL,
  invoice_prefix text DEFAULT 'INV'::text NOT NULL,
  shipping_flat_rate numeric(10,2) DEFAULT 0 NOT NULL,
  free_shipping_above numeric(10,2),
  cod_enabled boolean DEFAULT true NOT NULL,
  cod_fee numeric(10,2) DEFAULT 0 NOT NULL,
  cod_max_order numeric(10,2),
  regions jsonb DEFAULT '[]'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.store_themes (
  owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  draft jsonb DEFAULT '{}'::jsonb NOT NULL,
  published jsonb,
  published_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.theme_versions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  config jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  read_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel text NOT NULL,
  kind text NOT NULL,
  recipient text,
  subject text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  attempts integer DEFAULT 0 NOT NULL,
  next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
  last_error text,
  sent_at timestamp with time zone,
  dedupe_key text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  new_order_in_app boolean DEFAULT true NOT NULL,
  low_stock_in_app boolean DEFAULT true NOT NULL,
  low_stock_email boolean DEFAULT false NOT NULL,
  low_stock_threshold integer DEFAULT 5 NOT NULL,
  daily_summary_email boolean DEFAULT false NOT NULL,
  customer_email_updates boolean DEFAULT true NOT NULL,
  customer_whatsapp_updates boolean DEFAULT false NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.store_events (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  visitor text NOT NULL,
  event text NOT NULL,
  source text DEFAULT 'direct'::text NOT NULL,
  path text DEFAULT '/'::text NOT NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.analytics_salts (
  day date PRIMARY KEY,
  salt text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  bucket text NOT NULL,
  subject text NOT NULL,
  window_start timestamp with time zone NOT NULL,
  hits integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  details jsonb DEFAULT '{}'::jsonb NOT NULL,
  actor text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.invoice_counters (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  financial_year text NOT NULL,
  current_number integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT uq_invoice_counter_owner_fy UNIQUE(owner_id, financial_year)
);

-- 2. Add missing columns to existing tables
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipping_fee numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS cod_fee numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS tax_total numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS taxable_total numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS cgst numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS sgst numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS igst numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS gst_applied boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS prices_include_gst boolean DEFAULT true NOT NULL,
  ADD COLUMN IF NOT EXISTS invoice_number text,
  ADD COLUMN IF NOT EXISTS invoiced_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS courier text,
  ADD COLUMN IF NOT EXISTS tracking_number text,
  ADD COLUMN IF NOT EXISTS tracking_url text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS shipped_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS delivered_at timestamp with time zone;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS hsn_code text,
  ADD COLUMN IF NOT EXISTS gst_rate numeric(5,2),
  ADD COLUMN IF NOT EXISTS taxable_value numeric(12,2) DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS tax_amount numeric(12,2) DEFAULT 0 NOT NULL;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS cod_blocked boolean DEFAULT false NOT NULL;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS hsn_code text,
  ADD COLUMN IF NOT EXISTS gst_rate numeric(5,2),
  ADD COLUMN IF NOT EXISTS compare_at_price numeric(12,2),
  ADD COLUMN IF NOT EXISTS image_size integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text,
  ADD COLUMN IF NOT EXISTS seo_keywords text[] DEFAULT '{}'::text[] NOT NULL;

ALTER TABLE public.whatsapp_connections
  ADD COLUMN IF NOT EXISTS catalog_synced_at timestamp with time zone;

-- 3. Enable RLS on all newly created tables
ALTER TABLE public.store_commerce_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.theme_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_salts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;

-- 4. Create RLS Policies
DROP POLICY IF EXISTS "own commerce settings" ON public.store_commerce_settings;
CREATE POLICY "own commerce settings" ON public.store_commerce_settings FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own store themes" ON public.store_themes;
CREATE POLICY "own store themes" ON public.store_themes FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own theme versions" ON public.theme_versions;
CREATE POLICY "own theme versions" ON public.theme_versions FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own notifications" ON public.notifications;
CREATE POLICY "own notifications" ON public.notifications FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own outbox" ON public.notification_outbox;
CREATE POLICY "own outbox" ON public.notification_outbox FOR SELECT TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own notification preferences" ON public.notification_preferences;
CREATE POLICY "own notification preferences" ON public.notification_preferences FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own store events" ON public.store_events;
CREATE POLICY "own store events" ON public.store_events FOR SELECT TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own audit log" ON public.audit_log;
CREATE POLICY "own audit log" ON public.audit_log FOR SELECT TO authenticated USING (auth.uid() = owner_id);

DROP POLICY IF EXISTS "own invoice counters" ON public.invoice_counters;
CREATE POLICY "own invoice counters" ON public.invoice_counters FOR ALL TO authenticated USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- 5. Helper Function: financial_year
CREATE OR REPLACE FUNCTION public.financial_year(_at timestamp with time zone DEFAULT now())
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_date date;
  v_year int;
  v_month int;
  v_next_year_suffix text;
  v_prev_year_suffix text;
BEGIN
  v_date := (_at AT TIME ZONE 'Asia/Kolkata')::date;
  v_year := extract(year FROM v_date)::int;
  v_month := extract(month FROM v_date)::int;
  IF v_month >= 4 THEN
    v_next_year_suffix := lpad(((v_year + 1) % 100)::text, 2, '0');
    RETURN v_year::text || '-' || v_next_year_suffix;
  ELSE
    v_prev_year_suffix := lpad((v_year % 100)::text, 2, '0');
    RETURN (v_year - 1)::text || '-' || v_prev_year_suffix;
  END IF;
END;
$$;

-- 6. Function: assign_invoice_number
CREATE OR REPLACE FUNCTION public.assign_invoice_number(_order_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_prefix text := 'INV';
  v_fy text;
  v_num int;
  v_inv_no text;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.invoice_number IS NOT NULL THEN RETURN v_order.invoice_number; END IF;

  SELECT coalesce(invoice_prefix, 'INV') INTO v_prefix
  FROM public.store_commerce_settings WHERE owner_id = v_order.owner_id;
  IF v_prefix IS NULL OR v_prefix = '' THEN v_prefix := 'INV'; END IF;

  v_fy := public.financial_year(now());

  INSERT INTO public.invoice_counters (owner_id, financial_year, current_number, updated_at)
  VALUES (v_order.owner_id, v_fy, 1, now())
  ON CONFLICT (owner_id, financial_year)
  DO UPDATE SET current_number = public.invoice_counters.current_number + 1, updated_at = now()
  RETURNING current_number INTO v_num;

  v_inv_no := v_prefix || '/' || v_fy || '/' || lpad(v_num::text, 5, '0');

  UPDATE public.orders
  SET invoice_number = v_inv_no, invoiced_at = now(), updated_at = now()
  WHERE id = v_order.id;

  RETURN v_inv_no;
END;
$$;

-- 7. Updated Function: place_order
CREATE OR REPLACE FUNCTION public.place_order(
  _slug text,
  _checkout_key uuid,
  _customer jsonb,
  _items jsonb,
  _notes text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_profile public.profiles;
  v_settings public.store_commerce_settings;
  v_existing public.orders;
  v_name text;
  v_phone text;
  v_email text;
  v_addr jsonb;
  v_line1 text;
  v_line2 text;
  v_city text;
  v_state text;
  v_pin text;
  v_notes text;
  v_customer_record public.customers;
  v_item jsonb;
  v_product public.products;
  v_qty int;
  v_subtotal numeric(12,2) := 0;
  v_taxable_total numeric(12,2) := 0;
  v_tax_total numeric(12,2) := 0;
  v_cgst numeric(12,2) := 0;
  v_sgst numeric(12,2) := 0;
  v_igst numeric(12,2) := 0;
  v_shipping_fee numeric(12,2) := 0;
  v_cod_fee numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_units int := 0;
  v_order_id uuid;
  v_number int;
  v_customer uuid;
  v_is_intrastate boolean;
  v_region jsonb;
  v_region_found boolean := false;
  v_region_deliver boolean := true;
  v_region_cod boolean := true;
  v_region_rate numeric(10,2);
  v_item_gst_rate numeric(5,2);
  v_item_price numeric(12,2);
  v_item_taxable numeric(12,2);
  v_item_tax numeric(12,2);
  v_default_gst numeric(5,2) := 18;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE store_slug = lower(btrim(coalesce(_slug, '')));
  IF v_profile.id IS NULL THEN RAISE EXCEPTION 'STORE_NOT_FOUND: This store does not exist.'; END IF;
  v_owner := v_profile.id;

  IF _checkout_key IS NULL THEN RAISE EXCEPTION 'INVALID: Missing checkout reference.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_owner::text));

  -- Idempotency check
  SELECT * INTO v_existing FROM public.orders WHERE owner_id = v_owner AND checkout_key = _checkout_key;
  IF FOUND THEN
    RETURN jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number, 'total', v_existing.total, 'owner_id', v_owner, 'duplicate', true);
  END IF;

  v_name := btrim(coalesce(_customer->>'name', ''));
  v_phone := regexp_replace(coalesce(_customer->>'phone', ''), '\D', '', 'g');
  IF char_length(v_phone) = 12 AND left(v_phone, 2) = '91' THEN v_phone := substr(v_phone, 3); END IF;
  v_email := nullif(lower(btrim(coalesce(_customer->>'email', ''))), '');
  v_line1 := btrim(coalesce(_customer->>'line1', ''));
  v_line2 := btrim(coalesce(_customer->>'line2', ''));
  v_city := btrim(coalesce(_customer->>'city', ''));
  v_state := btrim(coalesce(_customer->>'state', ''));
  v_pin := btrim(coalesce(_customer->>'pincode', ''));
  v_notes := btrim(coalesce(_notes, ''));

  IF char_length(v_name) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'INVALID: Enter your full name.'; END IF;
  IF v_phone !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'INVALID: Enter a valid 10-digit mobile number.'; END IF;
  IF v_email IS NOT NULL AND (char_length(v_email) > 254 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN RAISE EXCEPTION 'INVALID: Enter a valid email address.'; END IF;
  IF char_length(v_line1) NOT BETWEEN 5 AND 200 OR char_length(v_line2) > 200 THEN RAISE EXCEPTION 'INVALID: Enter your delivery address.'; END IF;
  IF char_length(v_city) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'INVALID: Enter your city.'; END IF;
  IF char_length(v_state) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'INVALID: Enter your state.'; END IF;
  IF v_pin !~ '^[1-9][0-9]{5}$' THEN RAISE EXCEPTION 'INVALID: Enter a valid 6-digit PIN code.'; END IF;
  IF char_length(v_notes) > 500 THEN RAISE EXCEPTION 'INVALID: Order notes can be at most 500 characters.'; END IF;
  IF jsonb_typeof(_items) IS DISTINCT FROM 'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'INVALID: Your cart is empty.'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_items) x WHERE coalesce(x->>'product_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR coalesce(x->>'quantity', '') !~ '^[0-9]{1,2}$' OR (x->>'quantity')::int < 1) THEN
    RAISE EXCEPTION 'INVALID: Your cart contains an invalid item.';
  END IF;
  IF (SELECT count(DISTINCT x->>'product_id') FROM jsonb_array_elements(_items) x) <> jsonb_array_length(_items) THEN RAISE EXCEPTION 'INVALID: Your cart contains a duplicate item.'; END IF;

  -- Load commerce settings
  SELECT * INTO v_settings FROM public.store_commerce_settings WHERE owner_id = v_owner;
  IF FOUND THEN
    v_default_gst := v_settings.default_gst_rate;
    -- Check regional restrictions
    IF v_settings.regions IS NOT NULL AND jsonb_array_length(v_settings.regions) > 0 THEN
      FOR v_region IN SELECT * FROM jsonb_array_elements(v_settings.regions) LOOP
        IF lower(btrim(coalesce(v_region->>'state', ''))) = lower(v_state) THEN
          v_region_found := true;
          IF v_region ? 'deliver' AND (v_region->>'deliver')::boolean = false THEN
            v_region_deliver := false;
          END IF;
          IF v_region ? 'cod' AND (v_region->>'cod')::boolean = false THEN
            v_region_cod := false;
          END IF;
          IF v_region ? 'rate' AND v_region->>'rate' IS NOT NULL THEN
            v_region_rate := (v_region->>'rate')::numeric;
          END IF;
        END IF;
      END LOOP;
    END IF;

    IF NOT v_region_deliver THEN
      RAISE EXCEPTION 'UNSERVICEABLE: We do not deliver to % right now.', v_state;
    END IF;

    -- COD checks
    IF NOT v_settings.cod_enabled OR NOT v_region_cod THEN
      RAISE EXCEPTION 'COD_UNAVAILABLE: Cash on delivery is unavailable for your delivery area.';
    END IF;

    -- Calculate base shipping fee
    IF v_region_rate IS NOT NULL THEN
      v_shipping_fee := v_region_rate;
    ELSE
      v_shipping_fee := v_settings.shipping_flat_rate;
    END IF;
    v_cod_fee := v_settings.cod_fee;
  END IF;

  -- Check customer cod_blocked
  SELECT * INTO v_customer_record FROM public.customers WHERE owner_id = v_owner AND phone = v_phone;
  IF FOUND AND v_customer_record.cod_blocked THEN
    RAISE EXCEPTION 'COD_UNAVAILABLE: Cash on delivery is not available for this account.';
  END IF;

  v_addr := jsonb_build_object('line1', v_line1, 'line2', v_line2, 'city', v_city, 'state', v_state, 'pincode', v_pin);

  INSERT INTO public.customers (owner_id, name, email, phone, address)
  VALUES (v_owner, v_name, v_email, v_phone, v_addr)
  ON CONFLICT (owner_id, phone) DO UPDATE SET name = excluded.name, email = coalesce(excluded.email, public.customers.email), address = excluded.address, erased_at = NULL, updated_at = now()
  RETURNING id INTO v_customer;

  SELECT coalesce(max(order_number), 0) + 1 INTO v_number FROM public.orders WHERE owner_id = v_owner;

  INSERT INTO public.orders (
    owner_id, customer_name, customer_email, customer_phone, shipping_address, notes,
    order_number, customer_id, checkout_key, source, quantity, subtotal, total
  )
  VALUES (
    v_owner, v_name, v_email, v_phone, v_addr, v_notes,
    v_number, v_customer, _checkout_key, 'storefront', 0, 0, 0
  )
  RETURNING id INTO v_order_id;

  -- Intrastate vs Interstate check for GST
  v_is_intrastate := (v_settings.business_state IS NOT NULL AND lower(btrim(v_settings.business_state)) = lower(v_state));

  FOR v_item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'product_id')::uuid AND owner_id = v_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'UNAVAILABLE: A product in your cart is no longer available.'; END IF;
    IF v_product.stock < v_qty THEN
      RAISE EXCEPTION 'OUT_OF_STOCK: Only % left of "%".', greatest(v_product.stock, 0), v_product.title;
    END IF;

    UPDATE public.products SET stock = stock - v_qty WHERE id = v_product.id;

    v_item_price := v_product.price;
    v_item_gst_rate := coalesce(v_product.gst_rate, v_default_gst);

    -- Calculate item taxable value & tax
    IF v_settings.gst_enabled THEN
      IF v_settings.prices_include_gst THEN
        -- Price includes tax: taxable = price / (1 + rate/100)
        v_item_taxable := round((v_item_price * v_qty) / (1.0 + (v_item_gst_rate / 100.0)), 2);
        v_item_tax := (v_item_price * v_qty) - v_item_taxable;
      ELSE
        v_item_taxable := v_item_price * v_qty;
        v_item_tax := round(v_item_taxable * (v_item_gst_rate / 100.0), 2);
      END IF;
    ELSE
      v_item_taxable := v_item_price * v_qty;
      v_item_tax := 0;
    END IF;

    INSERT INTO public.order_items (
      order_id, owner_id, product_id, title, unit_price, quantity, line_total,
      hsn_code, gst_rate, taxable_value, tax_amount
    )
    VALUES (
      v_order_id, v_owner, v_product.id, v_product.title, v_product.price, v_qty, v_product.price * v_qty,
      v_product.hsn_code, v_item_gst_rate, v_item_taxable, v_item_tax
    );

    v_subtotal := v_subtotal + (v_product.price * v_qty);
    v_taxable_total := v_taxable_total + v_item_taxable;
    v_tax_total := v_tax_total + v_item_tax;
    v_units := v_units + v_qty;
  END LOOP;

  -- Free shipping threshold check
  IF v_settings.free_shipping_above IS NOT NULL AND v_subtotal >= v_settings.free_shipping_above THEN
    v_shipping_fee := 0;
  END IF;

  -- Calculate CGST/SGST vs IGST
  IF v_settings.gst_enabled THEN
    IF v_is_intrastate THEN
      v_cgst := round(v_tax_total / 2.0, 2);
      v_sgst := v_tax_total - v_cgst;
      v_igst := 0;
    ELSE
      v_cgst := 0;
      v_sgst := 0;
      v_igst := v_tax_total;
    END IF;
  END IF;

  -- Total computation
  IF v_settings.gst_enabled AND NOT v_settings.prices_include_gst THEN
    v_total := v_subtotal + v_tax_total + v_shipping_fee + v_cod_fee;
  ELSE
    v_total := v_subtotal + v_shipping_fee + v_cod_fee;
  END IF;

  UPDATE public.orders SET
    subtotal = v_subtotal,
    taxable_total = v_taxable_total,
    tax_total = v_tax_total,
    cgst = v_cgst,
    sgst = v_sgst,
    igst = v_igst,
    gst_applied = v_settings.gst_enabled,
    prices_include_gst = coalesce(v_settings.prices_include_gst, true),
    shipping_fee = v_shipping_fee,
    cod_fee = v_cod_fee,
    total = v_total,
    quantity = v_units
  WHERE id = v_order_id;

  UPDATE public.customers SET
    order_count = order_count + 1,
    total_spent = total_spent + v_total,
    first_order_at = coalesce(first_order_at, now()),
    last_order_at = now()
  WHERE id = v_customer;

  -- Queue in-app notification and outbox notification
  INSERT INTO public.notifications (owner_id, kind, title, body, link)
  VALUES (
    v_owner,
    'new_order',
    'New order #' || v_number || ' from ' || v_name,
    'Received order #' || v_number || ' for ₹' || v_total::text || ' (Cash on delivery).',
    '/orders'
  );

  INSERT INTO public.notification_outbox (
    owner_id, channel, kind, recipient, subject, body, payload, dedupe_key
  )
  VALUES (
    v_owner,
    'email',
    'new_order',
    NULL,
    'New order #' || v_number || ' — ₹' || v_total::text || ' from ' || v_name,
    'Order #' || v_number || ' received.',
    jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'store', v_profile.store_name),
    'order-alert-' || v_order_id::text
  );

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_total, 'owner_id', v_owner, 'duplicate', false);
END;
$$;

-- 8. Updated Function: set_order_status
CREATE OR REPLACE FUNCTION public.set_order_status(_order_id uuid, _status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  o public.orders;
  v_inv text;
  v_allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED: Sign in to perform this action.';
  END IF;

  SELECT * INTO o FROM public.orders WHERE id = _order_id AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;
  IF o.status = _status THEN RETURN; END IF;

  -- Enforce status transition state machine
  IF _status = 'cancelled' THEN
    IF o.status IN ('delivered', 'cancelled') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Cannot cancel an order that is already %.', o.status;
    END IF;
    v_allowed := true;
  ELSIF o.status = 'pending' AND _status = 'confirmed' THEN
    v_allowed := true;
  ELSIF o.status = 'confirmed' AND _status = 'packed' THEN
    v_allowed := true;
  ELSIF o.status = 'packed' AND _status = 'shipped' THEN
    v_allowed := true;
  ELSIF o.status = 'shipped' AND _status = 'delivered' THEN
    v_allowed := true;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Cannot transition order from % to %.', o.status, _status;
  END IF;

  -- Status update actions
  IF _status = 'confirmed' THEN
    v_inv := public.assign_invoice_number(o.id);
    UPDATE public.orders SET confirmed_at = now() WHERE id = o.id;
  ELSIF _status = 'shipped' THEN
    UPDATE public.orders SET shipped_at = now() WHERE id = o.id;
  ELSIF _status = 'delivered' THEN
    UPDATE public.orders SET
      delivered_at = now(),
      payment_status = CASE WHEN payment_method = 'cod' THEN 'paid' ELSE payment_status END
    WHERE id = o.id;
  ELSIF _status = 'cancelled' THEN
    UPDATE public.orders SET cancelled_at = now() WHERE id = o.id;
    IF NOT o.stock_restored THEN
      UPDATE public.products p SET stock = p.stock + i.quantity
      FROM public.order_items i
      WHERE i.order_id = o.id AND i.product_id = p.id AND p.owner_id = o.owner_id;

      UPDATE public.orders SET stock_restored = true WHERE id = o.id;

      IF o.customer_id IS NOT NULL THEN
        UPDATE public.customers
        SET order_count = greatest(order_count - 1, 0),
            total_spent = greatest(total_spent - o.total, 0),
            updated_at = now()
        WHERE id = o.customer_id AND owner_id = o.owner_id;
      END IF;
    END IF;
  END IF;

  UPDATE public.orders SET status = _status, updated_at = now() WHERE id = o.id;

  -- Queue customer status update in notification_outbox if customer has email
  IF o.customer_email IS NOT NULL AND o.customer_email <> '' THEN
    INSERT INTO public.notification_outbox (
      owner_id, channel, kind, recipient, subject, body, payload, dedupe_key
    )
    VALUES (
      o.owner_id,
      'email',
      'order_status',
      o.customer_email,
      'Order #' || o.order_number || ' update: ' || _status,
      'Your order #' || o.order_number || ' status is now ' || _status || '.',
      jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', _status),
      'status-' || o.id::text || '-' || _status
    )
    ON CONFLICT DO NOTHING;
  END IF;

  -- Log action in audit_log
  INSERT INTO public.audit_log (owner_id, action, entity, entity_id, details, actor)
  VALUES (
    o.owner_id,
    'order.' || _status,
    'order',
    o.id::text,
    jsonb_build_object('order_number', o.order_number, 'from_status', o.status, 'to_status', _status),
    auth.uid()::text
  );
END;
$$;

-- 9. Function: update_order_shipping
CREATE OR REPLACE FUNCTION public.update_order_shipping(
  _order_id uuid,
  _courier text,
  _tracking_number text,
  _tracking_url text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  o public.orders;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order_id AND owner_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Order not found.'; END IF;

  UPDATE public.orders SET
    courier = _courier,
    tracking_number = _tracking_number,
    tracking_url = _tracking_url,
    status = CASE WHEN status IN ('pending', 'confirmed', 'packed') THEN 'shipped' ELSE status END,
    shipped_at = coalesce(shipped_at, now()),
    updated_at = now()
  WHERE id = o.id;

  INSERT INTO public.audit_log (owner_id, action, entity, entity_id, details, actor)
  VALUES (
    o.owner_id,
    'order.shipped',
    'order',
    o.id::text,
    jsonb_build_object('courier', _courier, 'tracking_number', _tracking_number),
    auth.uid()::text
  );
END;
$$;

-- 10. Function: track_store_event
CREATE OR REPLACE FUNCTION public.track_store_event(
  _slug text,
  _fingerprint text,
  _event text,
  _source text DEFAULT 'direct'::text,
  _path text DEFAULT '/'::text,
  _product uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_today date;
  v_salt text;
  v_visitor text;
BEGIN
  SELECT id INTO v_owner FROM public.profiles WHERE store_slug = lower(btrim(_slug));
  IF v_owner IS NULL THEN RETURN; END IF;

  v_today := (now() AT TIME ZONE 'Asia/Kolkata')::date;

  SELECT salt INTO v_salt FROM public.analytics_salts WHERE day = v_today;
  IF v_salt IS NULL THEN
    v_salt := md5(random()::text || clock_timestamp()::text);
    INSERT INTO public.analytics_salts (day, salt)
    VALUES (v_today, v_salt)
    ON CONFLICT (day) DO NOTHING;
    SELECT salt INTO v_salt FROM public.analytics_salts WHERE day = v_today;
  END IF;

  v_visitor := md5(coalesce(_fingerprint, '') || ':' || v_salt);

  INSERT INTO public.store_events (owner_id, visitor, event, source, path, product_id)
  VALUES (v_owner, v_visitor, _event, coalesce(_source, 'direct'), coalesce(_path, '/'), _product);
END;
$$;

-- 11. Function: hit_rate_limit
CREATE OR REPLACE FUNCTION public.hit_rate_limit(_bucket text, _subject text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamp with time zone := now();
  v_window_start timestamp with time zone;
  v_hits int;
  v_max_hits int := 10;
  v_window_minutes int := 10;
BEGIN
  IF _bucket = 'track' THEN
    v_max_hits := 120;
    v_window_minutes := 1;
  ELSE
    v_max_hits := 10;
    v_window_minutes := 10;
  END IF;

  v_window_start := v_now - (v_window_minutes || ' minutes')::interval;

  DELETE FROM public.rate_limits
  WHERE bucket = _bucket AND subject = _subject AND window_start < v_window_start;

  SELECT hits INTO v_hits FROM public.rate_limits
  WHERE bucket = _bucket AND subject = _subject AND window_start >= v_window_start
  FOR UPDATE;

  IF FOUND THEN
    IF v_hits >= v_max_hits THEN
      RETURN false;
    ELSE
      UPDATE public.rate_limits SET hits = hits + 1 WHERE bucket = _bucket AND subject = _subject;
      RETURN true;
    END IF;
  ELSE
    INSERT INTO public.rate_limits (bucket, subject, window_start, hits)
    VALUES (_bucket, _subject, v_now, 1);
    RETURN true;
  END IF;
END;
$$;

-- 12. Function: analytics_report
CREATE OR REPLACE FUNCTION public.analytics_report(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_days int;
  v_daily jsonb;
  v_totals jsonb;
  v_funnel jsonb;
  v_sources jsonb;
  v_status jsonb;
  v_top_products jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  v_days := (_to - _from);
  IF v_days < 0 OR v_days > 366 THEN
    RAISE EXCEPTION 'INVALID: Date range cannot exceed 366 days.';
  END IF;

  -- Daily breakdown
  SELECT coalesce(jsonb_agg(d ORDER BY d->>'day'), '[]'::jsonb) INTO v_daily
  FROM (
    SELECT jsonb_build_object(
      'day', to_char(d.day, 'YYYY-MM-DD'),
      'visitors', count(DISTINCT e.visitor),
      'orders', count(DISTINCT o.id),
      'revenue', coalesce(sum(CASE WHEN o.status <> 'cancelled' THEN o.total ELSE 0 END), 0)
    ) AS d
    FROM generate_series(_from::timestamp, _to::timestamp, '1 day'::interval) d(day)
    LEFT JOIN public.store_events e ON e.owner_id = v_uid AND (e.created_at AT TIME ZONE 'Asia/Kolkata')::date = d.day::date
    LEFT JOIN public.orders o ON o.owner_id = v_uid AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date = d.day::date
    GROUP BY d.day
  ) sub;

  -- Totals
  SELECT jsonb_build_object(
    'visitors', (SELECT count(DISTINCT visitor) FROM public.store_events WHERE owner_id = v_uid AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to),
    'orders', (SELECT count(*) FROM public.orders WHERE owner_id = v_uid AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to),
    'cancelled', (SELECT count(*) FROM public.orders WHERE owner_id = v_uid AND status = 'cancelled' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to),
    'revenue', coalesce((SELECT sum(total) FROM public.orders WHERE owner_id = v_uid AND status <> 'cancelled' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'tax', coalesce((SELECT sum(tax_total) FROM public.orders WHERE owner_id = v_uid AND status <> 'cancelled' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'shipping', coalesce((SELECT sum(shipping_fee) FROM public.orders WHERE owner_id = v_uid AND status <> 'cancelled' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'delivered_revenue', coalesce((SELECT sum(total) FROM public.orders WHERE owner_id = v_uid AND status = 'delivered' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'customers', (SELECT count(DISTINCT customer_id) FROM public.orders WHERE owner_id = v_uid AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to),
    'repeat_customers', (SELECT count(*) FROM (SELECT customer_id FROM public.orders WHERE owner_id = v_uid GROUP BY customer_id HAVING count(*) > 1) rc)
  ) INTO v_totals;

  -- Funnel
  SELECT jsonb_build_object(
    'view', coalesce((SELECT count(DISTINCT visitor) FROM public.store_events WHERE owner_id = v_uid AND event = 'view' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'add_to_cart', coalesce((SELECT count(DISTINCT visitor) FROM public.store_events WHERE owner_id = v_uid AND event = 'add_to_cart' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'checkout_start', coalesce((SELECT count(DISTINCT visitor) FROM public.store_events WHERE owner_id = v_uid AND event = 'checkout_start' AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0),
    'order', coalesce((SELECT count(DISTINCT o.id) FROM public.orders o WHERE o.owner_id = v_uid AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to), 0)
  ) INTO v_funnel;

  -- Traffic sources
  SELECT coalesce(jsonb_agg(jsonb_build_object('source', source, 'visitors', cnt) ORDER BY cnt DESC), '[]'::jsonb) INTO v_sources
  FROM (
    SELECT source, count(DISTINCT visitor) as cnt
    FROM public.store_events
    WHERE owner_id = v_uid AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
    GROUP BY source
  ) s;

  -- Order status counts
  SELECT coalesce(jsonb_object_agg(status, count), '{}'::jsonb) INTO v_status
  FROM (
    SELECT status, count(*) as count
    FROM public.orders
    WHERE owner_id = v_uid AND (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
    GROUP BY status
  ) st;

  -- Top products
  SELECT coalesce(jsonb_agg(jsonb_build_object('title', title, 'units', units, 'revenue', rev) ORDER BY units DESC), '[]'::jsonb) INTO v_top_products
  FROM (
    SELECT i.title, sum(i.quantity) as units, sum(i.line_total) as rev
    FROM public.order_items i
    JOIN public.orders o ON o.id = i.order_id
    WHERE o.owner_id = v_uid AND o.status <> 'cancelled' AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
    GROUP BY i.title
    LIMIT 10
  ) tp;

  RETURN jsonb_build_object(
    'daily', v_daily,
    'totals', v_totals,
    'funnel', v_funnel,
    'sources', v_sources,
    'status', v_status,
    'top_products', v_top_products
  );
END;
$$;

-- 13. Function: gst_report
CREATE OR REPLACE FUNCTION public.gst_report(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_invoices jsonb;
  v_hsn jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'invoice_number', o.invoice_number,
    'invoiced_at', o.invoiced_at,
    'order_number', o.order_number,
    'customer', o.customer_name,
    'place_of_supply', o.shipping_address->>'state',
    'taxable', o.taxable_total,
    'cgst', o.cgst,
    'sgst', o.sgst,
    'igst', o.igst,
    'shipping', o.shipping_fee,
    'cod_fee', o.cod_fee,
    'total', o.total,
    'status', o.status
  ) ORDER BY o.invoice_number), '[]'::jsonb) INTO v_invoices
  FROM public.orders o
  WHERE o.owner_id = v_uid AND o.invoice_number IS NOT NULL
    AND (coalesce(o.invoiced_at, o.created_at) AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'hsn', coalesce(i.hsn_code, 'OTHERS'),
    'rate', coalesce(i.gst_rate, 0),
    'quantity', sum(i.quantity),
    'taxable', sum(i.taxable_value),
    'tax', sum(i.tax_amount)
  ) ORDER BY coalesce(i.hsn_code, 'OTHERS')), '[]'::jsonb) INTO v_hsn
  FROM public.order_items i
  JOIN public.orders o ON o.id = i.order_id
  WHERE o.owner_id = v_uid AND o.status <> 'cancelled'
    AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN _from AND _to
  GROUP BY coalesce(i.hsn_code, 'OTHERS'), coalesce(i.gst_rate, 0);

  RETURN jsonb_build_object(
    'invoices', v_invoices,
    'hsn', v_hsn
  );
END;
$$;

-- 14. Outbox Queue Functions
CREATE OR REPLACE FUNCTION public.prepare_outbox()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  -- Re-queue stuck sends (claimed more than 10 minutes ago with no completion)
  UPDATE public.notification_outbox
  SET status = 'pending', attempts = attempts + 1, updated_at = now()
  WHERE status = 'sending' AND updated_at < now() - interval '10 minutes';

  SELECT count(*) INTO v_count
  FROM public.notification_outbox
  WHERE status = 'pending' AND next_attempt_at <= now() AND attempts < 5;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_outbox(_limit integer DEFAULT 20)
RETURNS SETOF public.notification_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT id FROM public.notification_outbox
    WHERE status = 'pending' AND next_attempt_at <= now() AND attempts < 5
    ORDER BY created_at ASC
    LIMIT _limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.notification_outbox o
  SET status = 'sending', updated_at = now()
  FROM due
  WHERE o.id = due.id
  RETURNING o.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_outbox(_id uuid, _outcome text, _error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempts int;
  v_delay interval;
BEGIN
  SELECT attempts INTO v_attempts FROM public.notification_outbox WHERE id = _id;
  IF NOT FOUND THEN RETURN; END IF;

  IF _outcome = 'sent' THEN
    UPDATE public.notification_outbox
    SET status = 'sent', sent_at = now(), last_error = NULL
    WHERE id = _id;
  ELSIF _outcome = 'skipped' THEN
    UPDATE public.notification_outbox
    SET status = 'skipped', last_error = _error
    WHERE id = _id;
  ELSE
    -- Retry or fail
    v_attempts := v_attempts + 1;
    IF v_attempts >= 5 THEN
      UPDATE public.notification_outbox
      SET status = 'failed', attempts = v_attempts, last_error = _error
      WHERE id = _id;
    ELSE
      -- Exponential backoff: 2^attempts minutes
      v_delay := ((2 ^ v_attempts) || ' minutes')::interval;
      UPDATE public.notification_outbox
      SET status = 'pending', attempts = v_attempts, next_attempt_at = now() + v_delay, last_error = _error
      WHERE id = _id;
    END IF;
  END IF;
END;
$$;

-- 15. Updated Function: storefront(_slug text)
CREATE OR REPLACE FUNCTION public.storefront(_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'store_name', p.store_name,
    'slug', p.store_slug,
    'theme', (SELECT t.published FROM public.store_themes t WHERE t.owner_id = p.id),
    'commerce', (
      SELECT jsonb_build_object(
        'legal_name', c.legal_name,
        'gstin', c.gstin,
        'business_address', c.business_address,
        'business_state', c.business_state,
        'gst_enabled', c.gst_enabled,
        'prices_include_gst', c.prices_include_gst,
        'default_gst_rate', c.default_gst_rate,
        'shipping_flat_rate', c.shipping_flat_rate,
        'free_shipping_above', c.free_shipping_above,
        'cod_enabled', c.cod_enabled,
        'cod_fee', c.cod_fee,
        'cod_max_order', c.cod_max_order,
        'regions', c.regions
      )
      FROM public.store_commerce_settings c WHERE c.owner_id = p.id
    ),
    'products', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', x.id,
          'title', x.title,
          'description', x.description,
          'price', x.price,
          'compare_at_price', x.compare_at_price,
          'category', x.category,
          'image_path', x.image_path,
          'gst_rate', x.gst_rate,
          'available', least(greatest(x.stock, 0), 99)
        )
        ORDER BY x.title
      )
      FROM public.products x
      WHERE x.owner_id = p.id AND x.stock > 0
    ), '[]'::jsonb)
  )
  FROM public.profiles p WHERE p.store_slug = lower(btrim(_slug));
$function$;

-- 16. Low Stock Alert Trigger on Products
CREATE OR REPLACE FUNCTION public.check_product_low_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thresh int := 5;
  v_prefs public.notification_preferences;
BEGIN
  IF NEW.stock <= 5 AND (OLD.stock IS NULL OR OLD.stock > NEW.stock) THEN
    SELECT * INTO v_prefs FROM public.notification_preferences WHERE owner_id = NEW.owner_id;
    IF FOUND THEN
      v_thresh := v_prefs.low_stock_threshold;
    END IF;

    IF NEW.stock <= v_thresh THEN
      INSERT INTO public.notifications (owner_id, kind, title, body, link)
      VALUES (
        NEW.owner_id,
        'low_stock',
        'Low stock: ' || NEW.title || ' (' || NEW.stock || ' left)',
        'The stock for "' || NEW.title || '" has dropped to ' || NEW.stock || ' units.',
        '/products'
      );

      IF FOUND AND v_prefs.low_stock_email THEN
        INSERT INTO public.notification_outbox (
          owner_id, channel, kind, recipient, subject, body, payload, dedupe_key
        )
        VALUES (
          NEW.owner_id,
          'email',
          'low_stock',
          NULL,
          'Low stock alert: ' || NEW.title,
          'The stock for "' || NEW.title || '" has dropped to ' || NEW.stock || ' units.',
          jsonb_build_object('product_id', NEW.id, 'title', NEW.title, 'stock', NEW.stock),
          'low-stock-' || NEW.id::text || '-' || NEW.stock::text
        )
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_low_stock ON public.products;
CREATE TRIGGER trg_check_low_stock
AFTER UPDATE OF stock ON public.products
FOR EACH ROW EXECUTE FUNCTION public.check_product_low_stock();

-- 17. Trim Theme Versions Trigger
CREATE OR REPLACE FUNCTION public.trim_theme_versions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.theme_versions
  WHERE owner_id = NEW.owner_id
    AND id NOT IN (
      SELECT id FROM public.theme_versions
      WHERE owner_id = NEW.owner_id
      ORDER BY created_at DESC
      LIMIT 30
    );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_trim_theme_versions ON public.theme_versions;
CREATE TRIGGER trg_trim_theme_versions
AFTER INSERT ON public.theme_versions
FOR EACH ROW EXECUTE FUNCTION public.trim_theme_versions();

-- 18. Grants
GRANT EXECUTE ON FUNCTION public.financial_year(timestamp with time zone) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.assign_invoice_number(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_order(text, uuid, jsonb, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_order_status(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_order_shipping(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.analytics_report(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gst_report(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.track_store_event(text, text, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.prepare_outbox() TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_outbox(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_outbox(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.storefront(text) TO anon, authenticated, service_role;
