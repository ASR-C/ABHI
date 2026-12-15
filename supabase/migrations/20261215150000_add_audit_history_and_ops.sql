/*
# Production Audit Logs, History, Inventory Ledger, Refunds & Ops Extensions

1. Purpose
   Adds normalized operational, audit and idempotency capabilities while preserving
   100% compatibility with existing frontend queries and Edge Functions:
   - inventory_movements     : append-only stock deduction & restock ledger
   - order_status_history    : append-only order status timeline with actor tracking
   - shipments               : structured courier/tracking table synced from orders
   - coupon_redemptions      : per-user coupon redemption tracking & expiry release
   - cancellations_and_refunds: cancellation & refund records
   - customization_jobs      : design proof workflow rows auto-created per custom item
   - design_files            : metadata registry for private design-uploads objects
   - payment_webhook_events  : idempotent Razorpay webhook audit log
   - admin_audit_logs        : trigger-backed immutable admin activity trail

2. Additions to Existing Tables
   - profiles                : role ('customer'|'staff'|'admin') synced with is_admin, updated_at
   - categories / products   : categories.active, updated_at
   - product_variants        : optional sku (unique where present)
   - coupons                 : max_uses_per_user
   - orders                  : idempotency_key + unique index per user, updated_at
   - payments                : payment_method_detail, failure_reason, updated_at
*/

-- ============ additive schema extensions ============

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS sku text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_sku_unique
  ON public.product_variants(sku) WHERE sku IS NOT NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('customer', 'staff', 'admin'));
END $$;

UPDATE public.profiles
SET role = CASE WHEN is_admin THEN 'admin' ELSE 'customer' END
WHERE role IS DISTINCT FROM CASE WHEN is_admin THEN 'admin' ELSE 'customer' END;

ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS max_uses_per_user int CHECK (max_uses_per_user IS NULL OR max_uses_per_user > 0);

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS author_name text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_user_product_unique
  ON public.reviews(user_id, product_id);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_user_idempotency
  ON public.orders(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS payment_method_detail text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- ============ shared updated_at & profile role sync ============

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.is_admin IS DISTINCT FROM OLD.is_admin
       OR NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify privilege columns';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Unauthorized: cannot modify immutable profile columns';
    END IF;
  ELSE
    IF NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
      NEW.role := CASE WHEN NEW.is_admin THEN 'admin' ELSE 'customer' END;
    ELSIF NEW.role IS DISTINCT FROM OLD.role THEN
      NEW.is_admin := (NEW.role = 'admin');
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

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
       OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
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

-- ============ normalized operational & audit tables ============

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  delta int NOT NULL,
  balance_after int NOT NULL CHECK (balance_after >= 0),
  reason text NOT NULL CHECK (reason IN (
    'order_reserved',
    'order_cancelled',
    'reservation_expired',
    'late_capture_rereserve',
    'admin_adjustment',
    'return_restock'
  )),
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_item_created
  ON public.inventory_movements(product_id, variant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_order
  ON public.inventory_movements(order_id) WHERE order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid,
  actor_role text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_created
  ON public.order_status_history(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  carrier text,
  tracking_number text,
  tracking_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending',
    'packed',
    'shipped',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'rto',
    'cancelled'
  )),
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shipments_tracking
  ON public.shipments(tracking_number) WHERE tracking_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  discount_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_user
  ON public.coupon_redemptions(coupon_id, user_id) WHERE released_at IS NULL;

CREATE TABLE IF NOT EXISTS public.cancellations_and_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  record_type text NOT NULL CHECK (record_type IN ('cancellation', 'refund')),
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  gateway_refund_id text,
  amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'processed' CHECK (status IN (
    'requested',
    'initiated',
    'processed',
    'failed',
    'rejected'
  )),
  initiated_by uuid,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cancellations_refunds_order
  ON public.cancellations_and_refunds(order_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cancellations_gateway_refund_unique
  ON public.cancellations_and_refunds(gateway_refund_id) WHERE gateway_refund_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.customization_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE CASCADE,
  proof_status text NOT NULL DEFAULT 'pending_review' CHECK (proof_status IN (
    'pending_review',
    'approved',
    'revision_requested',
    'printed'
  )),
  proof_path text,
  designer_notes text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.design_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket_id text NOT NULL DEFAULT 'design-uploads',
  object_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_design_files_user
  ON public.design_files(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gateway text NOT NULL DEFAULT 'razorpay',
  event_id text,
  event_name text NOT NULL,
  gateway_order_id text,
  gateway_payment_id text,
  payload jsonb NOT NULL,
  processing_status text NOT NULL DEFAULT 'received',
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_gateway_event_unique
  ON public.payment_webhook_events(gateway, event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_webhook_gateway_order
  ON public.payment_webhook_events(gateway_order_id, received_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_role text NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  table_name text NOT NULL,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON public.admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_table_record
  ON public.admin_audit_logs(table_name, record_id, created_at DESC);

-- ============ automation & audit triggers ============

DROP TRIGGER IF EXISTS categories_set_updated_at ON public.categories;
CREATE TRIGGER categories_set_updated_at
BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS products_set_updated_at ON public.products;
CREATE TRIGGER products_set_updated_at
BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS orders_set_updated_at ON public.orders;
CREATE TRIGGER orders_set_updated_at
BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS payments_set_updated_at ON public.payments;
CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS shipments_set_updated_at ON public.shipments;
CREATE TRIGGER shipments_set_updated_at
BEFORE UPDATE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS customization_jobs_set_updated_at ON public.customization_jobs;
CREATE TRIGGER customization_jobs_set_updated_at
BEFORE UPDATE ON public.customization_jobs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.log_inventory_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason text;
  v_order_raw text;
  v_order_id uuid := NULL;
BEGIN
  v_reason := NULLIF(current_setting('app.stock_reason', true), '');
  IF v_reason IS NULL OR v_reason NOT IN (
    'order_reserved',
    'order_cancelled',
    'reservation_expired',
    'late_capture_rereserve',
    'admin_adjustment',
    'return_restock'
  ) THEN
    v_reason := 'admin_adjustment';
  END IF;

  v_order_raw := NULLIF(current_setting('app.stock_order_id', true), '');
  IF v_order_raw IS NOT NULL AND v_order_raw ~* '^[0-9a-f-]{36}$' THEN
    v_order_id := v_order_raw::uuid;
  END IF;

  IF TG_TABLE_NAME = 'product_variants' THEN
    INSERT INTO public.inventory_movements (
      product_id, variant_id, order_id, delta, balance_after, reason, actor_id
    ) VALUES (
      NEW.product_id, NEW.id, v_order_id, NEW.stock - OLD.stock, NEW.stock, v_reason, auth.uid()
    );
  ELSE
    INSERT INTO public.inventory_movements (
      product_id, variant_id, order_id, delta, balance_after, reason, actor_id
    ) VALUES (
      NEW.id, NULL, v_order_id, NEW.stock - OLD.stock, NEW.stock, v_reason, auth.uid()
    );
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS products_log_inventory ON public.products;
CREATE TRIGGER products_log_inventory
AFTER UPDATE OF stock ON public.products
FOR EACH ROW
WHEN (NEW.stock IS DISTINCT FROM OLD.stock)
EXECUTE FUNCTION public.log_inventory_movement();

DROP TRIGGER IF EXISTS product_variants_log_inventory ON public.product_variants;
CREATE TRIGGER product_variants_log_inventory
AFTER UPDATE OF stock ON public.product_variants
FOR EACH ROW
WHEN (NEW.stock IS DISTINCT FROM OLD.stock)
EXECUTE FUNCTION public.log_inventory_movement();

CREATE OR REPLACE FUNCTION public.record_order_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_from text := NULL;
  v_actor_role text;
BEGIN
  v_actor_role := CASE
    WHEN current_user NOT IN ('anon', 'authenticated') THEN current_user::text
    WHEN public.is_admin() THEN 'admin'
    ELSE 'customer'
  END;

  IF TG_OP = 'UPDATE' THEN
    v_from := OLD.status;
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.order_status_history (
    order_id, from_status, to_status, changed_by, actor_role, note
  ) VALUES (
    NEW.id,
    v_from,
    NEW.status,
    auth.uid(),
    v_actor_role,
    NULLIF(current_setting('app.cancel_reason', true), '')
  );

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS orders_status_history_insert ON public.orders;
CREATE TRIGGER orders_status_history_insert
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.record_order_status_history();

DROP TRIGGER IF EXISTS orders_status_history_update ON public.orders;
CREATE TRIGGER orders_status_history_update
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.record_order_status_history();

CREATE OR REPLACE FUNCTION public.sync_order_shipment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ship_status text;
BEGIN
  IF NEW.status = 'Cancelled' AND NEW.tracking_number IS NULL THEN
    UPDATE public.shipments
    SET status = 'cancelled'
    WHERE order_id = NEW.id AND status <> 'cancelled';
    RETURN NULL;
  END IF;

  v_ship_status := CASE NEW.status
    WHEN 'Ready to Ship' THEN 'packed'
    WHEN 'Shipped' THEN 'shipped'
    WHEN 'Out for Delivery' THEN 'out_for_delivery'
    WHEN 'Delivered' THEN 'delivered'
    WHEN 'Cancelled' THEN 'cancelled'
    ELSE 'pending'
  END;

  INSERT INTO public.shipments (
    order_id,
    tracking_number,
    status,
    dispatched_at,
    delivered_at
  ) VALUES (
    NEW.id,
    NEW.tracking_number,
    v_ship_status,
    CASE WHEN NEW.status IN ('Shipped', 'Out for Delivery', 'Delivered') THEN now() ELSE NULL END,
    CASE WHEN NEW.status = 'Delivered' THEN now() ELSE NULL END
  )
  ON CONFLICT (order_id) DO UPDATE
  SET tracking_number = COALESCE(EXCLUDED.tracking_number, public.shipments.tracking_number),
      status = CASE
        WHEN NEW.status IS DISTINCT FROM OLD.status THEN EXCLUDED.status
        ELSE public.shipments.status
      END,
      dispatched_at = CASE
        WHEN public.shipments.dispatched_at IS NULL AND NEW.status IN ('Shipped', 'Out for Delivery', 'Delivered')
          THEN now()
        ELSE public.shipments.dispatched_at
      END,
      delivered_at = CASE
        WHEN public.shipments.delivered_at IS NULL AND NEW.status = 'Delivered'
          THEN now()
        ELSE public.shipments.delivered_at
      END;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS orders_sync_shipment ON public.orders;
CREATE TRIGGER orders_sync_shipment
AFTER UPDATE OF status, tracking_number ON public.orders
FOR EACH ROW
WHEN (
  NEW.tracking_number IS DISTINCT FROM OLD.tracking_number
  OR NEW.status IN ('Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled')
)
EXECUTE FUNCTION public.sync_order_shipment();

CREATE OR REPLACE FUNCTION public.record_order_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reason text;
BEGIN
  IF OLD.status <> 'Cancelled' AND NEW.status = 'Cancelled' THEN
    v_reason := NULLIF(current_setting('app.cancel_reason', true), '');
    IF v_reason IS NULL THEN
      v_reason := CASE
        WHEN NEW.payment_status = 'expired' THEN 'Unpaid Razorpay reservation expired'
        WHEN current_user = 'authenticated' AND NOT public.is_admin() THEN 'Cancelled by customer'
        ELSE 'Cancelled'
      END;
    END IF;

    INSERT INTO public.cancellations_and_refunds (
      order_id, record_type, amount, reason, status, initiated_by, processed_at
    ) VALUES (
      NEW.id, 'cancellation', NEW.total, v_reason, 'processed', auth.uid(), now()
    );
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS orders_record_cancellation ON public.orders;
CREATE TRIGGER orders_record_cancellation
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.record_order_cancellation();

CREATE OR REPLACE FUNCTION public.create_customization_job_on_order_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.customization_jobs (order_item_id, proof_status)
  VALUES (NEW.id, 'pending_review')
  ON CONFLICT (order_item_id) DO NOTHING;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS order_items_create_customization_job ON public.order_items;
CREATE TRIGGER order_items_create_customization_job
AFTER INSERT ON public.order_items
FOR EACH ROW
WHEN (NEW.customization IS NOT NULL)
EXECUTE FUNCTION public.create_customization_job_on_order_item();

CREATE OR REPLACE FUNCTION public.log_admin_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_record_id uuid := NULL;
  v_old jsonb := NULL;
  v_new jsonb := NULL;
  v_is_admin_ctx boolean := false;
BEGIN
  v_is_admin_ctx := public.is_admin() OR (current_user NOT IN ('anon', 'authenticated'));
  IF NOT v_is_admin_ctx THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_record_id := NEW.id;
    v_new := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_record_id := NEW.id;
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
  ELSE
    v_record_id := OLD.id;
    v_old := to_jsonb(OLD);
  END IF;

  INSERT INTO public.admin_audit_logs (
    actor_id, actor_role, action, table_name, record_id, old_data, new_data
  ) VALUES (
    auth.uid(),
    CASE WHEN current_user NOT IN ('anon', 'authenticated') THEN current_user::text ELSE 'admin' END,
    TG_OP,
    TG_TABLE_NAME,
    v_record_id,
    v_old,
    v_new
  );

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_categories ON public.categories;
CREATE TRIGGER audit_categories AFTER INSERT OR UPDATE OR DELETE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_products ON public.products;
CREATE TRIGGER audit_products AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_product_variants ON public.product_variants;
CREATE TRIGGER audit_product_variants AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_coupons ON public.coupons;
CREATE TRIGGER audit_coupons AFTER INSERT OR UPDATE OR DELETE ON public.coupons
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_testimonials ON public.testimonials;
CREATE TRIGGER audit_testimonials AFTER INSERT OR UPDATE OR DELETE ON public.testimonials
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_faqs ON public.faqs;
CREATE TRIGGER audit_faqs AFTER INSERT OR UPDATE OR DELETE ON public.faqs
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_orders ON public.orders;
CREATE TRIGGER audit_orders AFTER UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_reviews ON public.reviews;
CREATE TRIGGER audit_reviews AFTER UPDATE OR DELETE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_cancellations_refunds ON public.cancellations_and_refunds;
CREATE TRIGGER audit_cancellations_refunds AFTER INSERT OR UPDATE ON public.cancellations_and_refunds
FOR EACH ROW EXECUTE FUNCTION public.log_admin_audit();

DROP TRIGGER IF EXISTS audit_profiles_privileges ON public.profiles;
CREATE TRIGGER audit_profiles_privileges AFTER UPDATE ON public.profiles
FOR EACH ROW
WHEN (OLD.is_admin IS DISTINCT FROM NEW.is_admin OR OLD.role IS DISTINCT FROM NEW.role)
EXECUTE FUNCTION public.log_admin_audit();

-- ============ upgrade core RPCs to integrate ledgers, redemptions & idempotency ============

CREATE OR REPLACE FUNCTION public.restore_order_stock_once(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item record;
  v_coupon_code text;
  v_reason text;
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

  v_reason := NULLIF(current_setting('app.stock_reason', true), '');
  IF v_reason IS NULL OR v_reason NOT IN ('order_cancelled', 'reservation_expired', 'return_restock') THEN
    v_reason := 'order_cancelled';
  END IF;

  PERFORM set_config('app.stock_reason', v_reason, true);
  PERFORM set_config('app.stock_order_id', p_order_id::text, true);

  IF v_coupon_code IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = GREATEST(0, used_count - 1)
    WHERE upper(code) = upper(v_coupon_code);

    UPDATE public.coupon_redemptions
    SET released_at = now()
    WHERE order_id = p_order_id AND released_at IS NULL;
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

  PERFORM set_config('app.stock_reason', '', true);
  PERFORM set_config('app.stock_order_id', '', true);

  RETURN true;
END;
$$;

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
    PERFORM set_config('app.stock_reason', 'reservation_expired', true);
    PERFORM set_config('app.cancel_reason', 'Reservation expired after 15 minutes without payment', true);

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

    PERFORM set_config('app.stock_reason', '', true);
    PERFORM set_config('app.cancel_reason', '', true);
  END LOOP;

  RETURN v_released_count;
END;
$$;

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

  IF p_payment_status = 'refunded' AND v_order.payment_status <> 'refunded' THEN
    INSERT INTO public.cancellations_and_refunds (
      order_id, record_type, amount, reason, status, initiated_by, processed_at
    ) VALUES (
      p_order_id, 'refund', v_order.total, 'COD refund recorded by administrator', 'processed', auth.uid(), now()
    );
  END IF;
END;
$$;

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

  IF v_order.stock_released_at IS NOT NULL THEN
    PERFORM set_config('app.stock_reason', 'late_capture_rereserve', true);
    PERFORM set_config('app.stock_order_id', v_order.id::text, true);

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
          PERFORM set_config('app.stock_reason', '', true);
          PERFORM set_config('app.stock_order_id', '', true);
          RAISE EXCEPTION 'Cannot confirm late payment: insufficient variant stock';
        END IF;
      ELSIF v_item.product_id IS NOT NULL THEN
        UPDATE public.products
        SET stock = stock - v_item.quantity
        WHERE id = v_item.product_id AND stock >= v_item.quantity;
        IF NOT FOUND THEN
          PERFORM set_config('app.stock_reason', '', true);
          PERFORM set_config('app.stock_order_id', '', true);
          RAISE EXCEPTION 'Cannot confirm late payment: insufficient product stock';
        END IF;
      END IF;
    END LOOP;

    PERFORM set_config('app.stock_reason', '', true);
    PERFORM set_config('app.stock_order_id', '', true);

    IF v_order.coupon_code IS NOT NULL THEN
      UPDATE public.coupons
      SET used_count = used_count + 1
      WHERE upper(code) = upper(v_order.coupon_code);

      UPDATE public.coupon_redemptions
      SET released_at = NULL
      WHERE order_id = v_order.id;
    END IF;
  END IF;

  UPDATE public.payments
  SET status = 'paid',
      signature_verified = true,
      gateway_payment_id = p_gateway_payment_id,
      failure_reason = NULL
  WHERE order_id = v_order.id
    AND gateway_order_id = p_gateway_order_id;

  IF NOT FOUND THEN
    INSERT INTO public.payments (
      order_id, gateway, gateway_order_id, gateway_payment_id, amount, currency, status, signature_verified
    ) VALUES (
      v_order.id, 'razorpay', p_gateway_order_id, p_gateway_payment_id, v_order.total, 'INR', 'paid', true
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

-- Replace 3-arg create_order cleanly with 4-arg backward-compatible RPC (optional p_idempotency_key)
DROP FUNCTION IF EXISTS public.create_order(jsonb, text, text);

CREATE OR REPLACE FUNCTION public.create_order(
  p_shipping_address jsonb,
  p_payment_method text,
  p_coupon_code text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS TABLE (id uuid, order_number text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing_id uuid;
  v_existing_number text;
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
  v_user_redemptions int := 0;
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

  IF p_idempotency_key IS NOT NULL THEN
    SELECT o.id, o.order_number
      INTO v_existing_id, v_existing_number
    FROM public.orders o
    WHERE o.user_id = v_user_id AND o.idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN QUERY SELECT v_existing_id, v_existing_number;
      RETURN;
    END IF;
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

    IF v_item.variant_id IS NOT NULL THEN
      IF v_item.variant_name IS NULL THEN
        RAISE EXCEPTION 'Selected variant for "%" is no longer available', v_item.product_name;
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.product_variants pv WHERE pv.product_id = v_item.product_id) THEN
      RAISE EXCEPTION 'Please select an option for "%" before placing order', v_item.product_name;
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

    IF v_coupon.max_uses_per_user IS NOT NULL THEN
      SELECT COUNT(*)::int INTO v_user_redemptions
      FROM public.coupon_redemptions cr
      WHERE cr.coupon_id = v_coupon.id
        AND cr.user_id = v_user_id
        AND cr.released_at IS NULL;
      IF v_user_redemptions >= v_coupon.max_uses_per_user THEN
        RAISE EXCEPTION 'Coupon % per-customer usage limit reached', v_coupon.code;
      END IF;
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
    idempotency_key,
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
    p_idempotency_key,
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

  IF v_coupon_code IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (
      coupon_id, order_id, user_id, discount_amount
    ) VALUES (
      v_coupon.id, v_order_id, v_user_id, v_discount
    );
  END IF;

  PERFORM set_config('app.stock_reason', 'order_reserved', true);
  PERFORM set_config('app.stock_order_id', v_order_id::text, true);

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
      PERFORM set_config('app.stock_reason', '', true);
      PERFORM set_config('app.stock_order_id', '', true);
      RAISE EXCEPTION 'Insufficient stock for "%"', v_item.product_name;
    END IF;
  END LOOP;

  PERFORM set_config('app.stock_reason', '', true);
  PERFORM set_config('app.stock_order_id', '', true);

  DELETE FROM public.cart_items WHERE user_id = v_user_id;

  RETURN QUERY SELECT v_order_id, v_order_number;
END;
$$;

-- ============ RLS policies for new tables ============

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancellations_and_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customization_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.design_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read inventory movements" ON public.inventory_movements;
CREATE POLICY "Admin read inventory movements" ON public.inventory_movements
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Users read own order status history" ON public.order_status_history;
CREATE POLICY "Users read own order status history" ON public.order_status_history
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS "Admin read order status history" ON public.order_status_history;
CREATE POLICY "Admin read order status history" ON public.order_status_history
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Users read own shipments" ON public.shipments;
CREATE POLICY "Users read own shipments" ON public.shipments
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS "Admin manage shipments" ON public.shipments;
CREATE POLICY "Admin manage shipments" ON public.shipments
FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own coupon redemptions" ON public.coupon_redemptions;
CREATE POLICY "Users read own coupon redemptions" ON public.coupon_redemptions
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin read coupon redemptions" ON public.coupon_redemptions;
CREATE POLICY "Admin read coupon redemptions" ON public.coupon_redemptions
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Users read own cancellations and refunds" ON public.cancellations_and_refunds;
CREATE POLICY "Users read own cancellations and refunds" ON public.cancellations_and_refunds
FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

DROP POLICY IF EXISTS "Admin read cancellations and refunds" ON public.cancellations_and_refunds;
CREATE POLICY "Admin read cancellations and refunds" ON public.cancellations_and_refunds
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Users read own customization jobs" ON public.customization_jobs;
CREATE POLICY "Users read own customization jobs" ON public.customization_jobs
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.id = order_item_id AND o.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Admin manage customization jobs" ON public.customization_jobs;
CREATE POLICY "Admin manage customization jobs" ON public.customization_jobs
FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Users read own design files" ON public.design_files;
CREATE POLICY "Users read own design files" ON public.design_files
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own design files" ON public.design_files;
CREATE POLICY "Users insert own design files" ON public.design_files
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND object_path LIKE (auth.uid()::text || '/%'));

DROP POLICY IF EXISTS "Users mark deleted own unreferenced design files" ON public.design_files;
CREATE POLICY "Users mark deleted own unreferenced design files" ON public.design_files
FOR UPDATE TO authenticated
USING (
  auth.uid() = user_id
  AND NOT EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.user_id = auth.uid()
      AND o.status <> 'Cancelled'
      AND (
        oi.customization_image_url = object_path
        OR (oi.customization->'imagePaths') ? object_path
      )
  )
)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admin manage design files" ON public.design_files;
CREATE POLICY "Admin manage design files" ON public.design_files
FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admin read webhook events" ON public.payment_webhook_events;
CREATE POLICY "Admin read webhook events" ON public.payment_webhook_events
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admin read audit logs" ON public.admin_audit_logs
FOR SELECT TO authenticated USING (public.is_admin());

-- Auto-populate safe review author display name without exposing profiles table publicly
CREATE OR REPLACE FUNCTION public.get_profile_display_name(p_user_id uuid)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT NULLIF(trim(full_name), '')
  FROM public.profiles
  WHERE id = p_user_id
    AND (p_user_id = auth.uid() OR public.is_admin());
$$;

-- SECURITY INVOKER so current_user accurately identifies anon/authenticated callers
CREATE OR REPLACE FUNCTION public.protect_review_moderation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_profile_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_profile_name := public.get_profile_display_name(NEW.user_id);
    NEW.author_name := COALESCE(NULLIF(trim(COALESCE(NEW.author_name, '')), ''), v_profile_name, 'Verified Customer');
  END IF;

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

-- Server-side cleanup helpers for abandoned design uploads older than retention threshold
CREATE OR REPLACE FUNCTION public.find_stale_orphaned_design_files(
  p_older_than interval DEFAULT interval '7 days'
)
RETURNS TABLE (file_id uuid, object_path text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT df.id AS file_id, df.object_path
  FROM public.design_files df
  WHERE df.deleted_at IS NULL
    AND df.created_at < now() - p_older_than
    AND NOT EXISTS (
      SELECT 1 FROM public.cart_items ci
      WHERE (ci.customization->'imagePaths') ? df.object_path
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.customization_image_url = df.object_path
         OR (oi.customization->'imagePaths') ? df.object_path
    )
  ORDER BY df.created_at ASC
  LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.mark_design_files_deleted(p_object_paths text[])
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  IF p_object_paths IS NULL OR array_length(p_object_paths, 1) IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.design_files
  SET deleted_at = now()
  WHERE object_path = ANY(p_object_paths)
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- ============ explicit revokes & least-privilege grants ============

REVOKE ALL ON public.inventory_movements, public.order_status_history, public.shipments,
  public.coupon_redemptions, public.cancellations_and_refunds, public.customization_jobs,
  public.design_files, public.payment_webhook_events, public.admin_audit_logs
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_inventory_movement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_order_status_history() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_order_shipment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_order_cancellation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_customization_job_on_order_item() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_admin_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_profile_display_name(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.protect_review_moderation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.find_stale_orphaned_design_files(interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_design_files_deleted(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order(jsonb, text, text, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_profile_display_name(uuid) TO authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.find_stale_orphaned_design_files(interval) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_design_files_deleted(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_order(jsonb, text, text, uuid) TO authenticated, service_role;

GRANT SELECT ON public.inventory_movements, public.order_status_history, public.coupon_redemptions,
  public.cancellations_and_refunds, public.payment_webhook_events, public.admin_audit_logs
TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shipments, public.customization_jobs TO authenticated;
GRANT SELECT, INSERT ON public.design_files TO authenticated;
GRANT UPDATE (deleted_at) ON public.design_files TO authenticated;

GRANT ALL ON public.inventory_movements, public.order_status_history, public.shipments,
  public.coupon_redemptions, public.cancellations_and_refunds, public.customization_jobs,
  public.design_files, public.payment_webhook_events, public.admin_audit_logs
TO service_role;
