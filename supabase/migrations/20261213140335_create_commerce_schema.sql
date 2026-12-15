/*
# Core commerce schema for Abhishree Enterprises

1. Purpose
   Creates the relational backbone of the e-commerce platform: categories,
   products, images, variants, customer profiles, addresses, wishlists,
   cart items, coupons, reviews, testimonials, FAQs, orders, order items
   and payments.

2. New Tables
   - categories            : product categories (slug, name, description, image)
   - products              : catalog items with pricing, stock, customizable flag
   - product_images        : per-product photo gallery rows
   - product_variants      : size/colour/material options with price deltas
   - profiles              : 1:1 with auth.users; holds full_name, phone, is_admin
   - addresses             : saved customer addresses
   - wishlist_items        : user wishlists
   - cart_items            : server-side carts incl. customization JSON
   - coupons               : percent/fixed discount codes
   - reviews               : product reviews (approved flag)
   - testimonials          : homepage testimonials (approved flag)
   - faqs                  : FAQ entries
   - orders                : order header with status, totals, address, payment
   - order_items           : line items snapshot incl. customization
   - payments              : payment records (Razorpay), server-managed

3. Security
   - RLS enabled on every table.
   - Explicit REVOKE ALL from PUBLIC, anon, authenticated before least-privilege GRANTs.
   - Public catalog readable by anon + authenticated (active items only; admins see all).
   - is_admin helper (SECURITY DEFINER, stable search_path) defined after profiles.
   - profiles: column-level UPDATE grant (full_name, phone) + trigger blocking is_admin changes.
   - cart_items: trigger computes authoritative unit_price from catalog tables.
   - orders / order_items: created exclusively via server-side create_order() RPC;
     no client INSERT/DELETE; UPDATE restricted to status/tracking_number and guarded by trigger.
   - unpaid Razorpay orders reserve stock for 15 minutes (reservation_expires_at) and restore
     stock atomically at most once (stock_released_at lock) on expiry or cancellation.
   - reviews: self-approval blocked by RLS + trigger; admin moderation policy added.
   - payments: no client writes; service role manages writes via confirm_razorpay_payment();
     owners & admins can read.
   - ALTER DEFAULT PRIVILEGES restricts future tables, sequences and functions in public.
*/

-- ============ catalog tables ============

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  description text,
  image_url text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  tagline text,
  description text,
  specifications text,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  base_price numeric(10,2) NOT NULL CHECK (base_price >= 0),
  mrp numeric(10,2) CHECK (mrp IS NULL OR mrp >= 0),
  customizable boolean NOT NULL DEFAULT false,
  featured boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  stock int NOT NULL DEFAULT 0 CHECK (stock >= 0),
  rating numeric(2,1),
  review_count int NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url text NOT NULL,
  alt_text text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name text NOT NULL,
  option_type text NOT NULL DEFAULT 'size',
  price_delta numeric(10,2) NOT NULL DEFAULT 0,
  stock int NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_active_featured ON products(active, featured);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants(product_id);

-- ============ customer tables ============

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  phone text,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  phone text NOT NULL CHECK (regexp_replace(phone, '[[:space:]-]+', '', 'g') ~ '^[6-9][0-9]{9}$'),
  line1 text NOT NULL CHECK (char_length(trim(line1)) BETWEEN 1 AND 250),
  line2 text CHECK (line2 IS NULL OR char_length(line2) <= 250),
  city text NOT NULL CHECK (char_length(trim(city)) BETWEEN 1 AND 100),
  state text NOT NULL CHECK (char_length(trim(state)) BETWEEN 1 AND 100),
  pincode text NOT NULL CHECK (pincode ~ '^[0-9]{6}$'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_addresses_user ON addresses(user_id);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);

CREATE TABLE IF NOT EXISTS cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  quantity int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100),
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  customization jsonb CHECK (customization IS NULL OR pg_column_size(customization) <= 16384),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);

-- ============ marketing / content ============

CREATE TABLE IF NOT EXISTS coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  discount_type text NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value numeric(10,2) NOT NULL CHECK (discount_value >= 0),
  min_order_value numeric(10,2) NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  max_uses int CHECK (max_uses IS NULL OR max_uses > 0),
  used_count int NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  first_order_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coupons_percent_max CHECK (discount_type <> 'percent' OR discount_value <= 100)
);

ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS max_uses int;
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS used_count int NOT NULL DEFAULT 0;
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS first_order_only boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user ON reviews(user_id);

CREATE TABLE IF NOT EXISTS testimonials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name text NOT NULL,
  location text,
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  content text NOT NULL,
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  answer text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ orders ============

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text UNIQUE NOT NULL,
  -- Nullable so ON DELETE SET NULL succeeds when a user account is deleted
  user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN (
    'Pending',
    'Confirmed',
    'Processing',
    'Customization in Progress',
    'Ready to Ship',
    'Shipped',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Refund Initiated',
    'Refunded'
  )),
  subtotal numeric(10,2) NOT NULL CHECK (subtotal >= 0),
  discount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  shipping_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  tax numeric(10,2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
  total numeric(10,2) NOT NULL CHECK (total >= 0),
  coupon_code text,
  shipping_address jsonb NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('razorpay','cod')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','expired','refunded')),
  payment_reference text,
  tracking_number text,
  reservation_expires_at timestamptz,
  stock_released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.orders ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS reservation_expires_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS stock_released_at timestamptz;
DO $$
BEGIN
  ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
  ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('pending','paid','failed','expired','refunded'));
END $$;

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  variant_name text,
  unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity int NOT NULL CHECK (quantity > 0),
  customization jsonb,
  customization_image_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  gateway text NOT NULL DEFAULT 'razorpay',
  gateway_order_id text,
  gateway_payment_id text,
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed','expired','refunded')),
  signature_verified boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
  ALTER TABLE public.payments ADD CONSTRAINT payments_status_check
    CHECK (status IN ('created','paid','failed','expired','refunded'));
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_desc ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_unpaid_reservation
  ON public.orders(reservation_expires_at)
  WHERE payment_method = 'razorpay' AND stock_released_at IS NULL AND status = 'Pending';
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON public.order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_product ON public.wishlist_items(product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_product_approved
  ON public.reviews(product_id, created_at DESC) WHERE approved = true;
CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_code_upper
  ON public.coupons(upper(code));
CREATE UNIQUE INDEX IF NOT EXISTS idx_addresses_one_default_per_user
  ON public.addresses(user_id) WHERE is_default = true;
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_gateway_order_unique
  ON payments(gateway_order_id) WHERE gateway_order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_gateway_payment_unique
  ON payments(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;

-- ============ helper functions & triggers ============

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.is_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, is_admin)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    false
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- SECURITY INVOKER so current_user reflects the calling role (authenticated/anon vs postgres/service_role)
CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify is_admin privilege';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify immutable profile columns';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_columns ON public.profiles;
CREATE TRIGGER profiles_protect_columns
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_columns();

CREATE OR REPLACE FUNCTION public.enforce_single_default_address()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_default = true THEN
    UPDATE public.addresses
    SET is_default = false
    WHERE user_id = NEW.user_id
      AND is_default = true
      AND id IS DISTINCT FROM NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS addresses_single_default ON public.addresses;
CREATE TRIGGER addresses_single_default
BEFORE INSERT OR UPDATE OF is_default ON public.addresses
FOR EACH ROW
WHEN (NEW.is_default = true)
EXECUTE FUNCTION public.enforce_single_default_address();

CREATE OR REPLACE FUNCTION public.sync_cart_item_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_base_price numeric(10,2);
  v_active boolean;
  v_product_stock int;
  v_variant_stock int;
  v_price_delta numeric(10,2) := 0;
  v_img_path text;
BEGIN
  IF TG_OP = 'UPDATE' AND current_user IN ('anon', 'authenticated') THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot reassign cart item ownership';
    END IF;
  END IF;

  IF NEW.quantity < 1 OR NEW.quantity > 100 THEN
    RAISE EXCEPTION 'Quantity must be between 1 and 100';
  END IF;

  IF NEW.customization IS NOT NULL THEN
    IF pg_column_size(NEW.customization) > 16384 THEN
      RAISE EXCEPTION 'Customization payload exceeds maximum size';
    END IF;
    IF NEW.customization ? 'imagePaths' AND jsonb_typeof(NEW.customization->'imagePaths') = 'array' THEN
      IF jsonb_array_length(NEW.customization->'imagePaths') > 5 THEN
        RAISE EXCEPTION 'Maximum 5 design images allowed per customized item';
      END IF;
      FOR v_img_path IN
        SELECT jsonb_array_elements_text(NEW.customization->'imagePaths')
      LOOP
        IF v_img_path NOT LIKE (NEW.user_id::text || '/%')
           OR position('..' in v_img_path) > 0
           OR v_img_path LIKE '%\%' THEN
          RAISE EXCEPTION 'Unauthorized design image path';
        END IF;
      END LOOP;
    END IF;
  END IF;

  SELECT base_price, active, stock
    INTO v_base_price, v_active, v_product_stock
  FROM public.products
  WHERE id = NEW.product_id;

  IF NOT FOUND OR NOT v_active THEN
    RAISE EXCEPTION 'Product is unavailable';
  END IF;

  IF NEW.variant_id IS NOT NULL THEN
    SELECT price_delta, stock
      INTO v_price_delta, v_variant_stock
    FROM public.product_variants
    WHERE id = NEW.variant_id AND product_id = NEW.product_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid product variant';
    END IF;

    IF NEW.quantity > v_variant_stock THEN
      RAISE EXCEPTION 'Requested quantity exceeds available stock';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = NEW.product_id) THEN
      RAISE EXCEPTION 'Please select a product option before adding to cart';
    END IF;
    IF NEW.quantity > v_product_stock THEN
      RAISE EXCEPTION 'Requested quantity exceeds available stock';
    END IF;
  END IF;

  NEW.unit_price := GREATEST(0, v_base_price + COALESCE(v_price_delta, 0));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cart_items_sync_price ON public.cart_items;
CREATE TRIGGER cart_items_sync_price
BEFORE INSERT OR UPDATE ON public.cart_items
FOR EACH ROW EXECUTE FUNCTION public.sync_cart_item_price();

CREATE OR REPLACE FUNCTION public.recompute_product_rating(p_product_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_product_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.products p
  SET rating = sub.avg_rating,
      review_count = sub.cnt
  FROM (
    SELECT AVG(rating)::numeric(2,1) AS avg_rating, COUNT(*)::int AS cnt
    FROM public.reviews
    WHERE product_id = p_product_id AND approved = true
  ) sub
  WHERE p.id = p_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_product_rating()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.recompute_product_rating(NEW.product_id);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_product_rating(OLD.product_id);
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.recompute_product_rating(NEW.product_id);
    IF OLD.product_id IS DISTINCT FROM NEW.product_id THEN
      PERFORM public.recompute_product_rating(OLD.product_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS reviews_rating_sync ON reviews;
CREATE TRIGGER reviews_rating_sync
AFTER INSERT OR UPDATE OR DELETE ON reviews
FOR EACH ROW EXECUTE FUNCTION public.refresh_product_rating();

CREATE OR REPLACE FUNCTION public.protect_review_moderation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NOT public.is_admin() THEN
    IF NEW.approved = true THEN
      RAISE EXCEPTION 'Only administrators can approve reviews';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
        RAISE EXCEPTION 'Cannot reassign review ownership or product';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reviews_protect_moderation ON public.reviews;
CREATE TRIGGER reviews_protect_moderation
BEFORE INSERT OR UPDATE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.protect_review_moderation();

CREATE OR REPLACE FUNCTION public.order_status_rank(p_status text)
RETURNS int
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_status
    WHEN 'Pending' THEN 1
    WHEN 'Confirmed' THEN 2
    WHEN 'Processing' THEN 3
    WHEN 'Customization in Progress' THEN 4
    WHEN 'Ready to Ship' THEN 5
    WHEN 'Shipped' THEN 6
    WHEN 'Out for Delivery' THEN 7
    WHEN 'Delivered' THEN 8
    ELSE 0
  END;
$$;

-- SECURITY INVOKER so current_user reflects client role vs service_role / postgres
CREATE OR REPLACE FUNCTION public.guard_order_updates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_old_rank int;
  v_new_rank int;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.order_number IS DISTINCT FROM OLD.order_number
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.discount IS DISTINCT FROM OLD.discount
       OR NEW.shipping_fee IS DISTINCT FROM OLD.shipping_fee
       OR NEW.tax IS DISTINCT FROM OLD.tax
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.coupon_code IS DISTINCT FROM OLD.coupon_code
       OR NEW.shipping_address IS DISTINCT FROM OLD.shipping_address
       OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
       OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.reservation_expires_at IS DISTINCT FROM OLD.reservation_expires_at
       OR NEW.stock_released_at IS DISTINCT FROM OLD.stock_released_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify immutable order or payment fields';
    END IF;

    IF NOT public.is_admin() THEN
      IF NEW.tracking_number IS DISTINCT FROM OLD.tracking_number THEN
        RAISE EXCEPTION 'Unauthorized: cannot modify tracking number';
      END IF;
      IF NOT (OLD.status = 'Pending' AND OLD.payment_status <> 'paid' AND NEW.status = 'Cancelled') THEN
        RAISE EXCEPTION 'Unauthorized order status change';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'Refunded' THEN
        RAISE EXCEPTION 'Cannot change status of a refunded order';
      END IF;
      IF OLD.stock_released_at IS NOT NULL
         AND NEW.status NOT IN ('Cancelled', 'Refund Initiated', 'Refunded') THEN
        RAISE EXCEPTION 'Cannot reactivate order after reserved inventory has been released';
      END IF;
      IF NEW.payment_method = 'razorpay'
         AND NEW.payment_status <> 'paid'
         AND NEW.status <> 'Cancelled' THEN
        RAISE EXCEPTION 'Cannot advance unpaid Razorpay order beyond Pending';
      END IF;
      IF NEW.status IN ('Refund Initiated', 'Refunded')
         AND OLD.payment_status NOT IN ('paid', 'refunded') THEN
        RAISE EXCEPTION 'Cannot initiate or mark refund for an unpaid order';
      END IF;
      IF OLD.status = 'Cancelled' AND NEW.status NOT IN ('Refund Initiated', 'Refunded') THEN
        RAISE EXCEPTION 'Cannot reopen a cancelled order';
      END IF;
      IF OLD.status = 'Refund Initiated' AND NEW.status NOT IN ('Refunded', 'Delivered') THEN
        RAISE EXCEPTION 'Invalid transition from Refund Initiated';
      END IF;

      v_old_rank := public.order_status_rank(OLD.status);
      v_new_rank := public.order_status_rank(NEW.status);

      IF v_old_rank > 0 AND v_new_rank > 0 AND v_new_rank < v_old_rank THEN
        RAISE EXCEPTION 'Cannot move order backward from % to %', OLD.status, NEW.status;
      END IF;
      IF OLD.status = 'Delivered' AND NEW.status = 'Cancelled' THEN
        RAISE EXCEPTION 'Delivered orders cannot be marked Cancelled; initiate a refund instead';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_guard_updates ON public.orders;
CREATE TRIGGER orders_guard_updates
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.guard_order_updates();

-- Atomically restores stock at most once for an unpaid order (never restores paid orders).
CREATE OR REPLACE FUNCTION public.restore_order_stock_once(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_coupon_code text;
BEGIN
  UPDATE public.orders
  SET stock_released_at = now(),
      reservation_expires_at = NULL
  WHERE id = p_order_id
    AND stock_released_at IS NULL
    AND payment_status <> 'paid'
  RETURNING coupon_code INTO v_coupon_code;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_coupon_code IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = GREATEST(0, used_count - 1)
    WHERE upper(code) = upper(v_coupon_code);
  END IF;

  FOR v_item IN
    SELECT product_id, variant_id, quantity
    FROM public.order_items
    WHERE order_id = p_order_id
  LOOP
    IF v_item.variant_id IS NOT NULL THEN
      UPDATE public.product_variants
      SET stock = stock + v_item.quantity
      WHERE id = v_item.variant_id;
    ELSIF v_item.product_id IS NOT NULL THEN
      UPDATE public.products
      SET stock = stock + v_item.quantity
      WHERE id = v_item.product_id;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

-- Admin-only RPC to reconcile Cash on Delivery payment status (pending / paid / refunded).
CREATE OR REPLACE FUNCTION public.admin_update_cod_payment_status(
  p_order_id uuid,
  p_payment_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  IF p_payment_status NOT IN ('pending', 'paid', 'refunded') THEN
    RAISE EXCEPTION 'Invalid COD payment status';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.payment_method <> 'cod' THEN
    RAISE EXCEPTION 'Only Cash on Delivery payment status can be updated manually';
  END IF;

  IF v_order.status = 'Cancelled' AND p_payment_status = 'paid' THEN
    RAISE EXCEPTION 'Cannot mark a cancelled order as paid';
  END IF;

  IF p_payment_status = 'refunded' AND v_order.payment_status NOT IN ('paid', 'refunded') THEN
    RAISE EXCEPTION 'Cannot mark an uncollected COD order as refunded';
  END IF;

  UPDATE public.orders
  SET payment_status = p_payment_status
  WHERE id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_order_stock_on_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status NOT IN ('Cancelled', 'Refund Initiated', 'Refunded')
     AND NEW.status = 'Cancelled'
     AND NEW.payment_status <> 'paid'
     AND NEW.stock_released_at IS NULL THEN
    PERFORM public.restore_order_stock_once(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS orders_restore_stock_on_cancel ON public.orders;
CREATE TRIGGER orders_restore_stock_on_cancel
AFTER UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.restore_order_stock_on_cancel();

-- Expires unpaid Razorpay order reservations past reservation_expires_at and releases stock once.
CREATE OR REPLACE FUNCTION public.release_expired_razorpay_reservations()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_released_count int := 0;
BEGIN
  FOR v_order IN
    SELECT id
    FROM public.orders
    WHERE payment_method = 'razorpay'
      AND payment_status IN ('pending', 'failed')
      AND status = 'Pending'
      AND stock_released_at IS NULL
      AND reservation_expires_at IS NOT NULL
      AND reservation_expires_at <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.orders
    SET status = 'Cancelled',
        payment_status = CASE WHEN payment_status = 'pending' THEN 'expired' ELSE payment_status END,
        reservation_expires_at = NULL
    WHERE id = v_order.id
      AND payment_status IN ('pending', 'failed')
      AND status = 'Pending'
      AND stock_released_at IS NULL;

    IF FOUND THEN
      PERFORM public.restore_order_stock_once(v_order.id);
      UPDATE public.payments
      SET status = CASE WHEN status = 'created' THEN 'expired' ELSE status END
      WHERE order_id = v_order.id AND status = 'created';
      v_released_count := v_released_count + 1;
    END IF;
  END LOOP;

  RETURN v_released_count;
END;
$$;

-- Server-side idempotent Razorpay payment confirmation RPC (service_role only).
CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment(
  p_order_id uuid,
  p_gateway_order_id text,
  p_gateway_payment_id text,
  p_amount numeric,
  p_currency text
)
RETURNS TABLE (verified boolean, already_paid boolean, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_existing_payment public.payments%ROWTYPE;
  v_item record;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, 'Order not found'::text;
    RETURN;
  END IF;

  IF v_order.payment_method <> 'razorpay' THEN
    RETURN QUERY SELECT false, false, 'Order does not use Razorpay'::text;
    RETURN;
  END IF;

  IF upper(COALESCE(p_currency, '')) <> 'INR' THEN
    RETURN QUERY SELECT false, false, 'Currency mismatch'::text;
    RETURN;
  END IF;

  IF round(v_order.total * 100) <> round(p_amount * 100) THEN
    RETURN QUERY SELECT false, false, 'Payment amount mismatch'::text;
    RETURN;
  END IF;

  SELECT * INTO v_existing_payment
  FROM public.payments
  WHERE gateway_payment_id = p_gateway_payment_id;

  IF FOUND THEN
    IF v_existing_payment.order_id <> v_order.id THEN
      RETURN QUERY SELECT false, false, 'Payment ID already belongs to another order'::text;
      RETURN;
    END IF;
    IF v_order.payment_status = 'paid' THEN
      RETURN QUERY SELECT true, true, 'Payment already verified'::text;
      RETURN;
    END IF;
  END IF;

  IF v_order.payment_status = 'paid' THEN
    IF EXISTS (
      SELECT 1 FROM public.payments
      WHERE order_id = v_order.id
        AND gateway_order_id = p_gateway_order_id
        AND gateway_payment_id = p_gateway_payment_id
        AND status = 'paid'
    ) THEN
      RETURN QUERY SELECT true, true, 'Payment already verified'::text;
      RETURN;
    ELSE
      RETURN QUERY SELECT false, true, 'Order already paid with a different payment'::text;
      RETURN;
    END IF;
  END IF;

  IF v_order.payment_reference IS NOT NULL AND v_order.payment_reference <> p_gateway_order_id THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.payments
      WHERE order_id = v_order.id AND gateway_order_id = p_gateway_order_id
    ) THEN
      RETURN QUERY SELECT false, false, 'Gateway order mismatch'::text;
      RETURN;
    END IF;
  END IF;

  -- If reservation expired/cancelled before a late capture, re-reserve stock atomically
  IF v_order.stock_released_at IS NOT NULL THEN
    FOR v_item IN
      SELECT product_id, variant_id, quantity
      FROM public.order_items
      WHERE order_id = v_order.id
    LOOP
      IF v_item.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
        SET stock = stock - v_item.quantity
        WHERE id = v_item.variant_id AND stock >= v_item.quantity;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Cannot confirm late payment: insufficient variant stock';
        END IF;
      ELSIF v_item.product_id IS NOT NULL THEN
        UPDATE public.products
        SET stock = stock - v_item.quantity
        WHERE id = v_item.product_id AND stock >= v_item.quantity;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Cannot confirm late payment: insufficient product stock';
        END IF;
      END IF;
    END LOOP;

    IF v_order.coupon_code IS NOT NULL THEN
      UPDATE public.coupons
      SET used_count = used_count + 1
      WHERE upper(code) = upper(v_order.coupon_code);
    END IF;
  END IF;

  UPDATE public.payments
  SET status = 'paid',
      signature_verified = true,
      gateway_payment_id = p_gateway_payment_id
  WHERE order_id = v_order.id
    AND gateway_order_id = p_gateway_order_id;

  IF NOT FOUND THEN
    INSERT INTO public.payments (
      order_id,
      gateway,
      gateway_order_id,
      gateway_payment_id,
      amount,
      currency,
      status,
      signature_verified
    ) VALUES (
      v_order.id,
      'razorpay',
      p_gateway_order_id,
      p_gateway_payment_id,
      v_order.total,
      'INR',
      'paid',
      true
    );
  END IF;

  UPDATE public.orders
  SET payment_status = 'paid',
      payment_reference = COALESCE(payment_reference, p_gateway_order_id),
      status = CASE WHEN status = 'Cancelled' THEN 'Pending' ELSE status END,
      reservation_expires_at = NULL,
      stock_released_at = NULL
  WHERE id = v_order.id;

  RETURN QUERY SELECT true, false, 'Payment verified'::text;
END;
$$;

-- Trusted server-side order creation RPC: computes authoritative prices, discounts,
-- shipping, GST, checks & decrements stock, snapshots items, and clears cart atomically.
CREATE OR REPLACE FUNCTION public.create_order(
  p_shipping_address jsonb,
  p_payment_method text,
  p_coupon_code text DEFAULT NULL
)
RETURNS TABLE (id uuid, order_number text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(10,2) := 0;
  v_discount numeric(10,2) := 0;
  v_after_discount numeric(10,2) := 0;
  v_shipping numeric(10,2) := 0;
  v_tax numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_coupon_code text := NULLIF(upper(trim(COALESCE(p_coupon_code, ''))), '');
  v_coupon record;
  v_item record;
  v_item_count int := 0;
  v_phone text;
  v_pincode text;
  v_email text;
  v_full_name text;
  v_line1 text;
  v_city text;
  v_state text;
  v_unit_price numeric(10,2);
  v_available_stock int;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to place an order';
  END IF;

  IF p_payment_method NOT IN ('razorpay', 'cod') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_shipping_address IS NULL OR jsonb_typeof(p_shipping_address) <> 'object' THEN
    RAISE EXCEPTION 'Valid shipping address is required';
  END IF;

  v_full_name := trim(COALESCE(p_shipping_address->>'fullName', ''));
  v_phone := regexp_replace(COALESCE(p_shipping_address->>'phone', ''), '[[:space:]-]+', '', 'g');
  v_email := trim(COALESCE(p_shipping_address->>'email', ''));
  v_line1 := trim(COALESCE(p_shipping_address->>'line1', ''));
  v_city := trim(COALESCE(p_shipping_address->>'city', ''));
  v_state := trim(COALESCE(p_shipping_address->>'state', ''));
  v_pincode := trim(COALESCE(p_shipping_address->>'pincode', ''));

  IF v_full_name = '' OR v_line1 = '' OR v_city = '' OR v_state = '' THEN
    RAISE EXCEPTION 'Complete delivery address is required';
  END IF;
  IF v_phone !~ '^[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Valid 10-digit Indian mobile number is required';
  END IF;
  IF v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Valid email address is required';
  END IF;
  IF v_pincode !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'Valid 6-digit PIN code is required';
  END IF;

  -- Release expired unpaid Razorpay reservations before checking stock
  PERFORM public.release_expired_razorpay_reservations();

  FOR v_item IN
    SELECT
      ci.id AS cart_item_id,
      ci.product_id,
      ci.variant_id,
      ci.quantity,
      ci.customization,
      p.name AS product_name,
      p.base_price,
      p.active AS product_active,
      p.stock AS product_stock,
      pv.name AS variant_name,
      pv.price_delta AS variant_price_delta
    FROM public.cart_items ci
    JOIN public.products p ON p.id = ci.product_id
    LEFT JOIN public.product_variants pv
      ON pv.id = ci.variant_id AND pv.product_id = ci.product_id
    WHERE ci.user_id = v_user_id
    ORDER BY ci.created_at ASC
    FOR UPDATE OF ci, p
  LOOP
    IF NOT v_item.product_active THEN
      RAISE EXCEPTION 'Product "%" is no longer available', v_item.product_name;
    END IF;

    IF v_item.variant_id IS NOT NULL AND v_item.variant_name IS NULL THEN
      RAISE EXCEPTION 'Selected variant for "%" is no longer available', v_item.product_name;
    END IF;

    IF v_item.variant_id IS NOT NULL THEN
      SELECT pv.stock INTO v_available_stock
      FROM public.product_variants pv
      WHERE pv.id = v_item.variant_id
      FOR UPDATE;
    ELSE
      v_available_stock := v_item.product_stock;
    END IF;

    IF v_available_stock < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for "%"', v_item.product_name;
    END IF;

    v_unit_price := GREATEST(0, v_item.base_price + COALESCE(v_item.variant_price_delta, 0));
    v_subtotal := v_subtotal + (v_unit_price * v_item.quantity);
    v_item_count := v_item_count + 1;
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Your cart is empty';
  END IF;

  IF v_coupon_code IS NOT NULL THEN
    SELECT * INTO v_coupon
    FROM public.coupons c
    WHERE upper(c.code) = v_coupon_code AND c.active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid or inactive coupon code';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at <= now() THEN
      RAISE EXCEPTION 'Coupon % has expired', v_coupon.code;
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
      RAISE EXCEPTION 'Coupon % usage limit has been reached', v_coupon.code;
    END IF;

    IF v_coupon.first_order_only AND EXISTS (
      SELECT 1 FROM public.orders o WHERE o.user_id = v_user_id AND o.status <> 'Cancelled'
    ) THEN
      RAISE EXCEPTION 'Coupon % is valid on your first order only', v_coupon.code;
    END IF;

    IF v_subtotal < v_coupon.min_order_value THEN
      RAISE EXCEPTION 'Minimum order value not met for coupon %', v_coupon.code;
    END IF;

    v_coupon_code := v_coupon.code;
    IF v_coupon.discount_type = 'percent' THEN
      v_discount := round((v_subtotal * v_coupon.discount_value) / 100.0);
    ELSE
      v_discount := v_coupon.discount_value;
    END IF;
    v_discount := LEAST(v_discount, v_subtotal);

    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE public.coupons.id = v_coupon.id;
  END IF;

  v_after_discount := v_subtotal - v_discount;
  v_shipping := CASE WHEN v_after_discount >= 999 THEN 0 ELSE 79 END;
  v_tax := round(v_after_discount * 0.05);
  v_total := v_after_discount + v_shipping + v_tax;

  IF p_payment_method = 'cod' AND v_total > 5000 THEN
    RAISE EXCEPTION 'Cash on Delivery is available for orders up to Rs 5,000';
  END IF;

  LOOP
    v_order_number := 'AE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 9));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.order_number = v_order_number);
  END LOOP;

  INSERT INTO public.orders (
    order_number,
    user_id,
    status,
    subtotal,
    discount,
    shipping_fee,
    tax,
    total,
    coupon_code,
    shipping_address,
    payment_method,
    payment_status,
    payment_reference,
    tracking_number,
    reservation_expires_at,
    stock_released_at
  ) VALUES (
    v_order_number,
    v_user_id,
    'Pending',
    v_subtotal,
    v_discount,
    v_shipping,
    v_tax,
    v_total,
    v_coupon_code,
    p_shipping_address,
    p_payment_method,
    'pending',
    NULL,
    NULL,
    CASE WHEN p_payment_method = 'razorpay' THEN now() + interval '15 minutes' ELSE NULL END,
    NULL
  )
  RETURNING orders.id INTO v_order_id;

  FOR v_item IN
    SELECT
      ci.product_id,
      ci.variant_id,
      ci.quantity,
      ci.customization,
      p.name AS product_name,
      p.base_price,
      pv.name AS variant_name,
      pv.price_delta AS variant_price_delta
    FROM public.cart_items ci
    JOIN public.products p ON p.id = ci.product_id
    LEFT JOIN public.product_variants pv
      ON pv.id = ci.variant_id AND pv.product_id = ci.product_id
    WHERE ci.user_id = v_user_id
    ORDER BY ci.created_at ASC
  LOOP
    v_unit_price := GREATEST(0, v_item.base_price + COALESCE(v_item.variant_price_delta, 0));

    INSERT INTO public.order_items (
      order_id,
      product_id,
      variant_id,
      product_name,
      variant_name,
      unit_price,
      quantity,
      customization,
      customization_image_url
    ) VALUES (
      v_order_id,
      v_item.product_id,
      v_item.variant_id,
      v_item.product_name,
      v_item.variant_name,
      v_unit_price,
      v_item.quantity,
      v_item.customization,
      COALESCE(v_item.customization->'imagePaths'->>0, v_item.customization->'imageUrls'->>0)
    );

    IF v_item.variant_id IS NOT NULL THEN
      UPDATE public.product_variants
      SET stock = stock - v_item.quantity
      WHERE product_variants.id = v_item.variant_id
        AND product_variants.stock >= v_item.quantity;
    ELSE
      UPDATE public.products
      SET stock = stock - v_item.quantity
      WHERE products.id = v_item.product_id
        AND products.stock >= v_item.quantity;
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Insufficient stock for "%"', v_item.product_name;
    END IF;
  END LOOP;

  DELETE FROM public.cart_items WHERE user_id = v_user_id;

  RETURN QUERY SELECT v_order_id, v_order_number;
END;
$$;

-- ============ RLS ============

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- public catalog: active items readable for everyone; admins see all
DROP POLICY IF EXISTS "Public read categories" ON categories;
CREATE POLICY "Public read categories" ON categories FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read products" ON products;
DROP POLICY IF EXISTS "Anon read active products" ON products;
CREATE POLICY "Anon read active products" ON products FOR SELECT TO anon USING (active = true);
DROP POLICY IF EXISTS "Authenticated read products" ON products;
CREATE POLICY "Authenticated read products" ON products FOR SELECT TO authenticated USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "Public read product images" ON product_images;
DROP POLICY IF EXISTS "Anon read active product images" ON product_images;
CREATE POLICY "Anon read active product images" ON product_images FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.active = true));
DROP POLICY IF EXISTS "Authenticated read product images" ON product_images;
CREATE POLICY "Authenticated read product images" ON product_images FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.active = true) OR public.is_admin());

DROP POLICY IF EXISTS "Public read product variants" ON product_variants;
DROP POLICY IF EXISTS "Anon read active product variants" ON product_variants;
CREATE POLICY "Anon read active product variants" ON product_variants FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.active = true));
DROP POLICY IF EXISTS "Authenticated read product variants" ON product_variants;
CREATE POLICY "Authenticated read product variants" ON product_variants FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.active = true) OR public.is_admin());

DROP POLICY IF EXISTS "Public read coupons" ON coupons;
DROP POLICY IF EXISTS "Anon read active coupons" ON coupons;
CREATE POLICY "Anon read active coupons" ON coupons FOR SELECT TO anon
  USING (active = true AND (expires_at IS NULL OR expires_at > now()));
DROP POLICY IF EXISTS "Authenticated read coupons" ON coupons;
CREATE POLICY "Authenticated read coupons" ON coupons FOR SELECT TO authenticated
  USING ((active = true AND (expires_at IS NULL OR expires_at > now())) OR public.is_admin());

DROP POLICY IF EXISTS "Public read faqs" ON faqs;
CREATE POLICY "Public read faqs" ON faqs FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Read approved testimonials" ON testimonials;
DROP POLICY IF EXISTS "Anon read approved testimonials" ON testimonials;
CREATE POLICY "Anon read approved testimonials" ON testimonials FOR SELECT TO anon USING (approved = true);
DROP POLICY IF EXISTS "Authenticated read testimonials" ON testimonials;
CREATE POLICY "Authenticated read testimonials" ON testimonials FOR SELECT TO authenticated USING (approved = true OR public.is_admin());

-- catalog writes: admin only
DROP POLICY IF EXISTS "Admin write categories" ON categories;
CREATE POLICY "Admin write categories" ON categories FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write products" ON products;
CREATE POLICY "Admin write products" ON products FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write product images" ON product_images;
CREATE POLICY "Admin write product images" ON product_images FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write product variants" ON product_variants;
CREATE POLICY "Admin write product variants" ON product_variants FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write coupons" ON coupons;
CREATE POLICY "Admin write coupons" ON coupons FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write testimonials" ON testimonials;
CREATE POLICY "Admin write testimonials" ON testimonials FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin write faqs" ON faqs;
CREATE POLICY "Admin write faqs" ON faqs FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- profiles: own row read/update; is_admin locked by column grants + trigger
DROP POLICY IF EXISTS "Users read own profile" ON profiles;
CREATE POLICY "Users read own profile" ON profiles FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users update own profile" ON profiles;
CREATE POLICY "Users update own profile" ON profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- addresses: owner CRUD
DROP POLICY IF EXISTS "Users read own addresses" ON addresses;
CREATE POLICY "Users read own addresses" ON addresses FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own addresses" ON addresses;
CREATE POLICY "Users insert own addresses" ON addresses FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own addresses" ON addresses;
CREATE POLICY "Users update own addresses" ON addresses FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own addresses" ON addresses;
CREATE POLICY "Users delete own addresses" ON addresses FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- wishlist: owner read/insert/delete
DROP POLICY IF EXISTS "Users read own wishlist" ON wishlist_items;
CREATE POLICY "Users read own wishlist" ON wishlist_items FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own wishlist" ON wishlist_items;
CREATE POLICY "Users insert own wishlist" ON wishlist_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own wishlist" ON wishlist_items;

DROP POLICY IF EXISTS "Users delete own wishlist" ON wishlist_items;
CREATE POLICY "Users delete own wishlist" ON wishlist_items FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- cart: owner CRUD (unit_price enforced by trigger)
DROP POLICY IF EXISTS "Users read own cart" ON cart_items;
CREATE POLICY "Users read own cart" ON cart_items FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own cart" ON cart_items;
CREATE POLICY "Users insert own cart" ON cart_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own cart" ON cart_items;
CREATE POLICY "Users update own cart" ON cart_items FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own cart" ON cart_items;
CREATE POLICY "Users delete own cart" ON cart_items FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- reviews: approved readable by everyone; authors manage unapproved own; admins moderate all
DROP POLICY IF EXISTS "Read approved reviews" ON reviews;
DROP POLICY IF EXISTS "Anon read approved reviews" ON reviews;
CREATE POLICY "Anon read approved reviews" ON reviews FOR SELECT TO anon USING (approved = true);
DROP POLICY IF EXISTS "Authenticated read reviews" ON reviews;
CREATE POLICY "Authenticated read reviews" ON reviews FOR SELECT TO authenticated
  USING (approved = true OR auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users insert own reviews" ON reviews;
CREATE POLICY "Users insert own reviews" ON reviews FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND approved = false);

DROP POLICY IF EXISTS "Users update own reviews" ON reviews;
CREATE POLICY "Users update own reviews" ON reviews FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND approved = false);

DROP POLICY IF EXISTS "Users delete own reviews" ON reviews;
CREATE POLICY "Users delete own reviews" ON reviews FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin manage reviews" ON reviews;
CREATE POLICY "Admin manage reviews" ON reviews FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- orders: created via create_order() RPC only; owner read + pending unpaid cancel; admin read + fulfillment update
DROP POLICY IF EXISTS "Users insert own orders" ON orders;

DROP POLICY IF EXISTS "Users read own orders" ON orders;
CREATE POLICY "Users read own orders" ON orders FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users cancel own pending orders" ON orders;
CREATE POLICY "Users cancel own pending orders" ON orders FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND status = 'Pending' AND payment_status <> 'paid')
  WITH CHECK (auth.uid() = user_id AND status = 'Cancelled' AND payment_status <> 'paid');

DROP POLICY IF EXISTS "Admin manage orders" ON orders;
DROP POLICY IF EXISTS "Admin read orders" ON orders;
CREATE POLICY "Admin read orders" ON orders FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin update orders" ON orders;
CREATE POLICY "Admin update orders" ON orders FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- order items: created via create_order() RPC only; owner + admin read only
DROP POLICY IF EXISTS "Users insert own order items" ON order_items;

DROP POLICY IF EXISTS "Users read own order items" ON order_items;
CREATE POLICY "Users read own order items" ON order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS "Admin manage order items" ON order_items;
DROP POLICY IF EXISTS "Admin read order items" ON order_items;
CREATE POLICY "Admin read order items" ON order_items FOR SELECT TO authenticated USING (public.is_admin());

-- payments: no client writes; service role manages writes; owner + admin read only
DROP POLICY IF EXISTS "Users read own payments" ON payments;
CREATE POLICY "Users read own payments" ON payments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS "Admin read payments" ON payments;
CREATE POLICY "Admin read payments" ON payments FOR SELECT TO authenticated USING (public.is_admin());

-- ============ explicit revokes & least-privilege grants ============

REVOKE ALL ON categories, products, product_images, product_variants,
  profiles, addresses, wishlist_items, cart_items, coupons,
  reviews, testimonials, faqs, orders, order_items, payments
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_columns() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_single_default_address() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_cart_item_price() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recompute_product_rating(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_product_rating() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_review_moderation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.order_status_rank(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_order_updates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_order_stock_once(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_order_stock_on_cancel() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_expired_razorpay_reservations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_razorpay_payment(uuid, text, text, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order(jsonb, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_update_cod_payment_status(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.order_status_rank(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_order(jsonb, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_cod_payment_status(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_expired_razorpay_reservations() TO service_role;
GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment(uuid, text, text, numeric, text) TO service_role;

GRANT SELECT ON categories, products, product_images, product_variants, coupons, faqs, testimonials, reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON categories, products, product_images, product_variants, coupons, faqs, testimonials, reviews TO authenticated;
GRANT SELECT ON profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON addresses, cart_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON wishlist_items TO authenticated;
GRANT SELECT ON orders, order_items, payments TO authenticated;
GRANT UPDATE (status, tracking_number) ON orders TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- ============ default privileges for future objects ============

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;

-- Enable Realtime for cart_items when supabase_realtime publication exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cart_items'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cart_items;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Schedule background expiry sweep when pg_cron is enabled
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('release-expired-razorpay-reservations')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'release-expired-razorpay-reservations');
    PERFORM cron.schedule(
      'release-expired-razorpay-reservations',
      '*/5 * * * *',
      'SELECT public.release_expired_razorpay_reservations();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
