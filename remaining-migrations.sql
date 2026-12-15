BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- INDIVIDUAL ORDER TRANSACTIONS
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_update_order_state(
    p_order_number text,
    p_expected_order jsonb,
    p_order_status text DEFAULT NULL,
    p_payment_status text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_orders jsonb;
    v_current_order jsonb;
    v_updated_order jsonb;
    v_order_id uuid;
    v_position bigint;
BEGIN

    -- =================================================
    -- VALIDATE REQUEST
    -- =================================================

    IF p_order_number IS NULL
        OR trim(p_order_number) = ''
    THEN
        RAISE EXCEPTION 'Order number is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_expected_order IS NULL
        OR jsonb_typeof(p_expected_order) <> 'object'
    THEN
        RAISE EXCEPTION 'Expected order is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_order_status IS NULL
        AND p_payment_status IS NULL
    THEN
        RAISE EXCEPTION 'No changes supplied'
            USING ERRCODE = '22023';
    END IF;

    IF p_order_status IS NOT NULL
        AND p_order_status NOT IN (
            'Completed',
            'Preparing',
            'Ready',
            'On the way',
            'Cancelled'
        )
    THEN
        RAISE EXCEPTION 'Invalid order status'
            USING ERRCODE = '22023';
    END IF;

    IF p_payment_status IS NOT NULL
        AND p_payment_status NOT IN (
            'Paid',
            'Pending',
            'Refunded'
        )
    THEN
        RAISE EXCEPTION 'Invalid payment status'
            USING ERRCODE = '22023';
    END IF;

    -- =================================================
    -- LOCK ORDER COLLECTION
    -- Shared with the existing synchronization function.
    -- =================================================

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:orders')
    );

    SELECT value
    INTO v_orders
    FROM public.amma_pos_collections
    WHERE name = 'orders'
    FOR UPDATE;

    IF v_orders IS NULL
        OR jsonb_typeof(v_orders) <> 'array'
    THEN
        RAISE EXCEPTION 'Order collection unavailable'
            USING ERRCODE = '55000';
    END IF;

    -- =================================================
    -- FIND EXISTING ORDER
    -- =================================================

    SELECT
        entry.value,
        entry.ordinality - 1
    INTO
        v_current_order,
        v_position
    FROM jsonb_array_elements(v_orders)
        WITH ORDINALITY AS entry(value, ordinality)
    WHERE entry.value ->> 'id' = p_order_number;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found'
            USING ERRCODE = 'P0002';
    END IF;

    -- =================================================
    -- PREVENT STALE ORDER UPDATES
    -- =================================================

    IF v_current_order IS DISTINCT FROM p_expected_order
    THEN
        RAISE EXCEPTION
            'Order has changed. Refresh and try again.'
            USING ERRCODE = '40001';
    END IF;

    SELECT id
    INTO v_order_id
    FROM public.orders
    WHERE order_number = p_order_number
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order database record not found'
            USING ERRCODE = 'P0002';
    END IF;

    v_updated_order := v_current_order;

    -- =================================================
    -- UPDATE ORDER STATUS
    -- =================================================

    IF p_order_status IS NOT NULL THEN

        v_updated_order := jsonb_set(
            v_updated_order,
            '{status}',
            to_jsonb(p_order_status),
            true
        );

    END IF;

    -- =================================================
    -- UPDATE PAYMENT STATUS
    -- =================================================

    IF p_payment_status IS NOT NULL THEN

        v_updated_order := jsonb_set(
            v_updated_order,
            '{paymentStatus}',
            to_jsonb(p_payment_status),
            true
        );

    END IF;

    -- =================================================
    -- UPDATE RELATIONAL ORDER RECORD
    -- =================================================

    UPDATE public.orders
    SET
        order_status = COALESCE(
            p_order_status,
            order_status
        ),

        payment_status = COALESCE(
            p_payment_status,
            payment_status
        ),

        updated_at = now()

    WHERE id = v_order_id;

    -- =================================================
    -- UPDATE ONLY THE MATCHING COLLECTION ORDER
    -- =================================================

    UPDATE public.amma_pos_collections
    SET value = jsonb_set(
        v_orders,
        ARRAY[v_position::text],
        v_updated_order,
        false
    )
    WHERE name = 'orders';

    -- =================================================
    -- RETURN CONFIRMATION
    -- =================================================

    RETURN jsonb_build_object(
        'success', true,
        'orderId', p_order_number,
        'order', v_updated_order
    );

END;
$$;

-- =====================================================
-- SECURITY PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_update_order_state(
    text,
    jsonb,
    text,
    text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_update_order_state(
    text,
    jsonb,
    text,
    text
)
TO service_role;

COMMIT;

BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- OFFLINE STOCK RECONCILIATION
-- =====================================================

CREATE TABLE IF NOT EXISTS public.amma_stock_reconciliation (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id uuid NOT NULL,

    order_number text NOT NULL,

    product_id uuid NOT NULL,

    product_name text NOT NULL,

    requested_quantity numeric NOT NULL,

    available_quantity numeric NOT NULL,

    deducted_quantity numeric NOT NULL,

    shortage_quantity numeric NOT NULL,

    status text NOT NULL DEFAULT 'Pending',

    resolution_notes text,

    resolved_by uuid,

    resolved_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT amma_stock_reconciliation_unique
        UNIQUE (order_id, product_id),

    CONSTRAINT amma_stock_requested_positive
        CHECK (requested_quantity > 0),

    CONSTRAINT amma_stock_available_nonnegative
        CHECK (available_quantity >= 0),

    CONSTRAINT amma_stock_deducted_nonnegative
        CHECK (deducted_quantity >= 0),

    CONSTRAINT amma_stock_shortage_positive
        CHECK (shortage_quantity > 0),

    CONSTRAINT amma_stock_quantity_consistency
        CHECK (
            requested_quantity =
                deducted_quantity + shortage_quantity

            AND deducted_quantity <= available_quantity
        ),

    CONSTRAINT amma_stock_reconciliation_status
        CHECK (
            status IN (
                'Pending',
                'Resolved'
            )
        )

);

-- =====================================================
-- INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_status
ON public.amma_stock_reconciliation (
    status,
    created_at
);

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_product
ON public.amma_stock_reconciliation (
    product_id
);

CREATE INDEX IF NOT EXISTS
    idx_amma_stock_reconciliation_order
ON public.amma_stock_reconciliation (
    order_number
);

-- =====================================================
-- SECURITY
-- =====================================================

ALTER TABLE public.amma_stock_reconciliation
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.amma_stock_reconciliation
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.amma_stock_reconciliation
TO service_role;

COMMIT;


BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- ORDER EFFECTS LEDGER
-- =====================================================

CREATE TABLE IF NOT EXISTS public.amma_order_effects (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id uuid NOT NULL,

    order_number text NOT NULL,

    effect_type text NOT NULL,

    entity_id uuid NOT NULL,

    quantity_change numeric NOT NULL DEFAULT 0,

    amount_change numeric NOT NULL DEFAULT 0,

    order_count_change integer NOT NULL DEFAULT 0,

    operation_id uuid NOT NULL,

    performed_by uuid NOT NULL,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT amma_order_effect_type_check
        CHECK (
            effect_type IN (
                'Stock',
                'Customer'
            )
        ),

    CONSTRAINT amma_order_effect_unique
        UNIQUE (
            order_id,
            operation_id,
            effect_type,
            entity_id
        ),

    CONSTRAINT amma_order_effect_values_check
        CHECK (
            (
                effect_type = 'Stock'
                AND amount_change = 0
                AND order_count_change = 0
            )
            OR
            (
                effect_type = 'Customer'
                AND quantity_change = 0
            )
        )

);

-- =====================================================
-- INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS
    idx_amma_order_effects_order
ON public.amma_order_effects (
    order_id
);

CREATE INDEX IF NOT EXISTS
    idx_amma_order_effects_entity
ON public.amma_order_effects (
    effect_type,
    entity_id
);

CREATE INDEX IF NOT EXISTS
    idx_amma_order_effects_operation
ON public.amma_order_effects (
    operation_id
);

-- =====================================================
-- TABLE SECURITY
-- =====================================================

ALTER TABLE public.amma_order_effects
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.amma_order_effects
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT
ON TABLE public.amma_order_effects
TO service_role;

-- =====================================================
-- APPLY INDIVIDUAL PRODUCT STOCK EFFECT
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_apply_stock_effect(
    p_order_id uuid,
    p_order_number text,
    p_operation_id uuid,
    p_product_id uuid,
    p_product_key text,
    p_quantity numeric,
    p_cashier_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_product public.products%ROWTYPE;

    v_existing public.amma_order_effects%ROWTYPE;

    v_products jsonb;

    v_position bigint;

    v_available numeric;

    v_deducted numeric;

    v_shortage numeric;

    v_remaining numeric;

BEGIN

    -- =================================================
    -- VALIDATE INPUT
    -- =================================================

    IF p_order_id IS NULL
        OR p_operation_id IS NULL
        OR p_product_id IS NULL
        OR p_cashier_id IS NULL
        OR p_product_key IS NULL
        OR trim(p_product_key) = ''
        OR p_order_number IS NULL
        OR trim(p_order_number) = ''
        OR p_quantity IS NULL
        OR p_quantity <= 0
        OR p_quantity > 500000
    THEN

        RAISE EXCEPTION 'Invalid stock adjustment'
            USING ERRCODE = '22023';

    END IF;

    -- =================================================
    -- ACQUIRE TRANSACTION LOCKS
    -- =================================================

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:orders')
    );

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:products')
    );

    -- =================================================
    -- CHECK PREVIOUSLY APPLIED EFFECT
    -- =================================================

    SELECT *
    INTO v_existing
    FROM public.amma_order_effects
    WHERE order_id = p_order_id
        AND operation_id = p_operation_id
        AND effect_type = 'Stock'
        AND entity_id = p_product_id;

    IF FOUND THEN

        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'deducted', -v_existing.quantity_change
        );

    END IF;

    -- =================================================
    -- LOAD PRODUCT
    -- =================================================

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = p_product_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Stock product not found'
            USING ERRCODE = 'P0002';

    END IF;

    -- =================================================
    -- SKIP PRODUCTS WITHOUT STOCK TRACKING
    -- =================================================

    IF v_product.is_stock_item IS NOT TRUE THEN

        RETURN jsonb_build_object(
            'success', true,
            'skipped', true,
            'reason', 'Stock tracking disabled'
        );

    END IF;

    -- =================================================
    -- LOAD PRODUCT COLLECTION
    -- =================================================

    SELECT value
    INTO v_products
    FROM public.amma_pos_collections
    WHERE name = 'products'
    FOR UPDATE;

    IF v_products IS NULL
        OR jsonb_typeof(v_products) <> 'array'
    THEN

        RAISE EXCEPTION 'Product collection unavailable'
            USING ERRCODE = '55000';

    END IF;

    SELECT entry.ordinality - 1
    INTO v_position
    FROM jsonb_array_elements(v_products)
        WITH ORDINALITY AS entry(value, ordinality)
    WHERE entry.value ->> 'id' = p_product_key;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Product collection entry not found'
            USING ERRCODE = 'P0002';

    END IF;

    -- =================================================
    -- CALCULATE STOCK ADJUSTMENT
    -- =================================================

    v_available := COALESCE(v_product.stock, 0);

    v_deducted := LEAST(
        v_available,
        p_quantity
    );

    v_shortage := p_quantity - v_deducted;

    v_remaining := v_available - v_deducted;

    -- =================================================
    -- UPDATE RELATIONAL PRODUCT
    -- =================================================

    UPDATE public.products
    SET
        stock = v_remaining,
        updated_at = now()
    WHERE id = p_product_id;

    -- =================================================
    -- UPDATE PRODUCT COLLECTION
    -- =================================================

    UPDATE public.amma_pos_collections
    SET value = jsonb_set(
        v_products,
        ARRAY[
            v_position::text,
            'stock'
        ],
        to_jsonb(v_remaining),
        true
    )
    WHERE name = 'products';

    -- =================================================
    -- RECORD STOCK EFFECT
    -- =================================================

    INSERT INTO public.amma_order_effects (
        order_id,
        order_number,
        effect_type,
        entity_id,
        quantity_change,
        amount_change,
        order_count_change,
        operation_id,
        performed_by
    )
    VALUES (
        p_order_id,
        p_order_number,
        'Stock',
        p_product_id,
        -v_deducted,
        0,
        0,
        p_operation_id,
        p_cashier_id
    );

    -- =================================================
    -- RECORD STOCK SHORTAGE
    -- =================================================

    IF v_shortage > 0 THEN

        INSERT INTO public.amma_stock_reconciliation (
            order_id,
            order_number,
            product_id,
            product_name,
            requested_quantity,
            available_quantity,
            deducted_quantity,
            shortage_quantity,
            status
        )
        VALUES (
            p_order_id,
            p_order_number,
            p_product_id,
            v_product.name,
            p_quantity,
            v_available,
            v_deducted,
            v_shortage,
            'Pending'
        );

    END IF;

    -- =================================================
    -- RETURN STOCK ADJUSTMENT RESULT
    -- =================================================

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'productId', p_product_id,
        'requested', p_quantity,
        'deducted', v_deducted,
        'shortage', v_shortage,
        'remaining', v_remaining
    );

END;
$$;

-- =====================================================
-- STOCK FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_apply_stock_effect(
    uuid,
    text,
    uuid,
    uuid,
    text,
    numeric,
    uuid
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_apply_stock_effect(
    uuid,
    text,
    uuid,
    uuid,
    text,
    numeric,
    uuid
)
TO service_role;

-- =====================================================
-- APPLY CUSTOMER PURCHASE EFFECT
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_apply_customer_effect(
    p_order_id uuid,
    p_order_number text,
    p_operation_id uuid,
    p_customer_id uuid,
    p_customer_key text,
    p_total numeric,
    p_cashier_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_customer public.customers%ROWTYPE;

    v_existing public.amma_order_effects%ROWTYPE;

    v_customers jsonb;

    v_position bigint;

    v_total_orders integer;

    v_total_spent numeric;

BEGIN

    -- =================================================
    -- VALIDATE INPUT
    -- =================================================

    IF p_order_id IS NULL
        OR p_operation_id IS NULL
        OR p_cashier_id IS NULL
        OR p_order_number IS NULL
        OR trim(p_order_number) = ''
        OR p_total IS NULL
        OR p_total < 0
        OR p_total > 100000000
    THEN

        RAISE EXCEPTION 'Invalid customer adjustment'
            USING ERRCODE = '22023';

    END IF;

    -- =================================================
    -- SKIP WALK-IN CUSTOMERS
    -- =================================================

    IF p_customer_id IS NULL THEN

        RETURN jsonb_build_object(
            'success', true,
            'skipped', true,
            'reason', 'Walk-in customer'
        );

    END IF;

    IF p_customer_key IS NULL
        OR trim(p_customer_key) = ''
    THEN

        RAISE EXCEPTION 'Customer key is required'
            USING ERRCODE = '22023';

    END IF;

    -- =================================================
    -- ACQUIRE TRANSACTION LOCKS
    -- =================================================

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:orders')
    );

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:customers')
    );

    -- =================================================
    -- CHECK PREVIOUSLY APPLIED EFFECT
    -- =================================================

    SELECT *
    INTO v_existing
    FROM public.amma_order_effects
    WHERE order_id = p_order_id
        AND operation_id = p_operation_id
        AND effect_type = 'Customer'
        AND entity_id = p_customer_id;

    IF FOUND THEN

        IF v_existing.amount_change <> p_total
            OR v_existing.order_count_change <> 1
        THEN

            RAISE EXCEPTION
                'Customer adjustment payload conflict'
                USING ERRCODE = '23505';

        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'customerId', p_customer_id
        );

    END IF;

    -- =================================================
    -- LOAD CUSTOMER
    -- =================================================

    SELECT *
    INTO v_customer
    FROM public.customers
    WHERE id = p_customer_id
    FOR UPDATE;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Customer record not found'
            USING ERRCODE = 'P0002';

    END IF;

    -- =================================================
    -- LOAD CUSTOMER COLLECTION
    -- =================================================

    SELECT value
    INTO v_customers
    FROM public.amma_pos_collections
    WHERE name = 'customers'
    FOR UPDATE;

    IF v_customers IS NULL
        OR jsonb_typeof(v_customers) <> 'array'
    THEN

        RAISE EXCEPTION 'Customer collection unavailable'
            USING ERRCODE = '55000';

    END IF;

    SELECT entry.ordinality - 1
    INTO v_position
    FROM jsonb_array_elements(v_customers)
        WITH ORDINALITY AS entry(value, ordinality)
    WHERE entry.value ->> 'id' = p_customer_key;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Customer collection entry not found'
            USING ERRCODE = 'P0002';

    END IF;

    -- =================================================
    -- CALCULATE UPDATED CUSTOMER TOTALS
    -- =================================================

    v_total_orders :=
        COALESCE(v_customer.total_orders, 0) + 1;

    v_total_spent :=
        COALESCE(v_customer.total_spent, 0)
        + p_total;

    -- =================================================
    -- UPDATE RELATIONAL CUSTOMER RECORD
    -- =================================================

    UPDATE public.customers
    SET
        total_orders = v_total_orders,

        total_spent = v_total_spent,

        updated_at = now()

    WHERE id = p_customer_id;

    -- =================================================
    -- UPDATE CUSTOMER COLLECTION
    -- =================================================

    v_customers := jsonb_set(
        v_customers,
        ARRAY[
            v_position::text,
            'totalOrders'
        ],
        to_jsonb(v_total_orders),
        true
    );

    v_customers := jsonb_set(
        v_customers,
        ARRAY[
            v_position::text,
            'totalSpent'
        ],
        to_jsonb(v_total_spent),
        true
    );

    UPDATE public.amma_pos_collections
    SET value = v_customers
    WHERE name = 'customers';

    -- =================================================
    -- RECORD CUSTOMER EFFECT
    -- =================================================

    INSERT INTO public.amma_order_effects (
        order_id,
        order_number,
        effect_type,
        entity_id,
        quantity_change,
        amount_change,
        order_count_change,
        operation_id,
        performed_by
    )
    VALUES (
        p_order_id,
        p_order_number,
        'Customer',
        p_customer_id,
        0,
        p_total,
        1,
        p_operation_id,
        p_cashier_id
    );

    -- =================================================
    -- RETURN CUSTOMER ADJUSTMENT RESULT
    -- =================================================

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'customerId', p_customer_id,
        'totalOrders', v_total_orders,
        'totalSpent', v_total_spent
    );

END;
$$;

-- =====================================================
-- CUSTOMER FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_apply_customer_effect(
    uuid,
    text,
    uuid,
    uuid,
    text,
    numeric,
    uuid
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_apply_customer_effect(
    uuid,
    text,
    uuid,
    uuid,
    text,
    numeric,
    uuid
)
TO service_role;

-- =====================================================
-- COMPLETE MIGRATION
-- =====================================================

COMMIT;



BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- ATOMIC BILLING ORDER TRANSACTION
-- =====================================================


-- =====================================================
-- 1. CONVERT LEGACY IDENTIFIERS TO DETERMINISTIC UUIDS
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_normalize_uuid(
    p_value text
)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = public, pg_temp
AS $$
DECLARE
    v_hash text;

BEGIN

    IF p_value = '' THEN
        RETURN NULL;
    END IF;

    -- Preserve existing UUID identifiers.

    IF p_value ~* (
        '^[0-9a-f]{8}-[0-9a-f]{4}-' ||
        '[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
    THEN
        RETURN lower(p_value)::uuid;
    END IF;

    -- Match the backend SHA-256 conversion.

    v_hash := encode(
        sha256(convert_to(p_value, 'UTF8')),
        'hex'
    );

    RETURN (
        substring(v_hash FROM 1 FOR 8)
        || '-'
        || substring(v_hash FROM 9 FOR 4)
        || '-4'
        || substring(v_hash FROM 14 FOR 3)
        || '-a'
        || substring(v_hash FROM 18 FOR 3)
        || '-'
        || substring(v_hash FROM 21 FOR 12)
    )::uuid;

END;
$$;


-- =====================================================
-- 2. UUID FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_normalize_uuid(
    text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_normalize_uuid(
    text
)
TO service_role;


-- =====================================================
-- 3. ATOMIC BILLING TRANSACTION RECEIPTS
-- =====================================================
-- Preserve the original request and transaction result.
-- This ensures retries remain consistent even when
-- products or customers are subsequently deleted.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.amma_billing_transactions (

    order_id uuid PRIMARY KEY,

    order_number text NOT NULL UNIQUE,

    cashier_id uuid NOT NULL,

    request_payload jsonb NOT NULL,

    response_payload jsonb NOT NULL,

    created_at timestamptz NOT NULL DEFAULT now()

);

ALTER TABLE public.amma_billing_transactions
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.amma_billing_transactions
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT
ON TABLE public.amma_billing_transactions
TO service_role;


-- =====================================================
-- 4. MISSING REFERENCE RECONCILIATION TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS
    public.amma_order_reference_reconciliation (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id uuid NOT NULL,

    order_number text NOT NULL,

    reference_type text NOT NULL,

    reference_id uuid NOT NULL,

    reference_name text,

    quantity numeric,

    status text NOT NULL DEFAULT 'Pending',

    resolution_notes text,

    resolved_by uuid,

    resolved_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT amma_reference_type_check
        CHECK (
            reference_type IN (
                'Product',
                'Customer'
            )
        ),

    CONSTRAINT amma_reference_status_check
        CHECK (
            status IN (
                'Pending',
                'Resolved'
            )
        ),

    CONSTRAINT amma_reference_quantity_check
        CHECK (
            quantity IS NULL
            OR quantity > 0
        ),

    CONSTRAINT amma_reference_unique
        UNIQUE (
            order_id,
            reference_type,
            reference_id
        )

);


-- =====================================================
-- 5. RECONCILIATION INDEXES
-- =====================================================

CREATE INDEX IF NOT EXISTS
    idx_amma_reference_reconciliation_status
ON public.amma_order_reference_reconciliation (
    status,
    created_at
);

CREATE INDEX IF NOT EXISTS
    idx_amma_reference_reconciliation_order
ON public.amma_order_reference_reconciliation (
    order_id
);


-- =====================================================
-- 6. RECONCILIATION TABLE SECURITY
-- =====================================================

ALTER TABLE public.amma_order_reference_reconciliation
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.amma_order_reference_reconciliation
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.amma_order_reference_reconciliation
TO service_role;


-- =====================================================
-- 7. MAIN ATOMIC BILLING ORDER FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_commit_billing_order(
    p_order jsonb,
    p_row jsonb,
    p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE

    v_order_id uuid;

    v_order_number text;

    v_cashier_id uuid;

    v_customer_id uuid;

    v_customer_key text;

    v_operation_id uuid;

    v_total numeric;

    v_result jsonb;

    v_response jsonb;

    v_request jsonb;

    v_effect jsonb;

    v_stock record;

    v_reference record;

    v_product_key text;

    v_product_matches integer;

    v_existing
        public.amma_billing_transactions%ROWTYPE;

    v_stock_effects jsonb := '[]'::jsonb;

    v_customer_effect jsonb := '{}'::jsonb;

    v_safe_row jsonb;

    v_safe_items jsonb;

    v_missing_references jsonb := '[]'::jsonb;

BEGIN

    -- =================================================
    -- 8. VALIDATE ORDER PAYLOAD
    -- =================================================

    IF p_order IS NULL
        OR jsonb_typeof(p_order) <> 'object'
        OR p_row IS NULL
        OR jsonb_typeof(p_row) <> 'object'
        OR p_items IS NULL
        OR jsonb_typeof(p_items) <> 'array'
    THEN

        RAISE EXCEPTION 'Invalid billing payload'
            USING ERRCODE = '22023';

    END IF;

    IF jsonb_array_length(p_items) = 0
        OR jsonb_array_length(p_items) > 500
    THEN

        RAISE EXCEPTION 'Invalid number of order items'
            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 9. EXTRACT ORDER INFORMATION
    -- =================================================

    v_order_id :=
        (p_row ->> 'id')::uuid;

    v_order_number :=
        p_row ->> 'order_number';

    v_cashier_id :=
        (p_row ->> 'cashier_id')::uuid;

    v_customer_id :=
        NULLIF(
            p_row ->> 'customer_id',
            ''
        )::uuid;

    v_customer_key :=
        NULLIF(
            p_order ->> 'customerId',
            ''
        );

    v_total :=
        (p_row ->> 'total')::numeric;

    -- Stable operation ID for initial order creation.

    v_operation_id := v_order_id;


    -- =================================================
    -- 10. VALIDATE REQUIRED ORDER INFORMATION
    -- =================================================

    IF v_order_id IS NULL
        OR v_cashier_id IS NULL
        OR v_order_number IS NULL
        OR trim(v_order_number) = ''
        OR v_total IS NULL
        OR v_total < 0
        OR v_total > 100000000
    THEN

        RAISE EXCEPTION
            'Required order information missing or invalid'

            USING ERRCODE = '22023';

    END IF;

    IF (p_order ->> 'id')
        IS DISTINCT FROM v_order_number
    THEN

        RAISE EXCEPTION 'Order identifier mismatch'
            USING ERRCODE = '22023';

    END IF;

    IF public.amma_normalize_uuid(v_order_number)
        IS DISTINCT FROM v_order_id
    THEN

        RAISE EXCEPTION 'Order UUID mismatch'
            USING ERRCODE = '22023';

    END IF;

    IF (p_order ->> 'total')::numeric
        IS DISTINCT FROM v_total
    THEN

        RAISE EXCEPTION 'Order total mismatch'
            USING ERRCODE = '22023';

    END IF;

    IF (p_row ->> 'order_status')
        IS DISTINCT FROM 'Completed'
    THEN

        RAISE EXCEPTION 'Invalid initial order status'
            USING ERRCODE = '22023';

    END IF;

    IF (p_row ->> 'payment_status')
        IS DISTINCT FROM 'Paid'
    THEN

        RAISE EXCEPTION 'Only paid orders are supported'
            USING ERRCODE = '22023';

    END IF;

    IF public.amma_normalize_uuid(v_customer_key)
        IS DISTINCT FROM v_customer_id
    THEN

        RAISE EXCEPTION 'Customer identifier mismatch'
            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 11. VALIDATE ORDER ITEMS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_items) AS item

        WHERE jsonb_typeof(item) <> 'object'

        OR NULLIF(item ->> 'id', '') IS NULL

        OR (item ->> 'order_id')::uuid
            IS DISTINCT FROM v_order_id

        OR NULLIF(
            trim(item ->> 'product_name'),
            ''
        ) IS NULL

        OR (item ->> 'quantity') IS NULL

        OR (item ->> 'quantity')::numeric <= 0

        OR (item ->> 'quantity')::numeric > 1000

        OR (item ->> 'quantity')::numeric
            <> trunc(
                (item ->> 'quantity')::numeric
            )

        OR (item ->> 'unit_price') IS NULL

        OR (item ->> 'unit_price')::numeric < 0

    )
    THEN

        RAISE EXCEPTION 'Invalid billing order item'
            USING ERRCODE = '22023';

    END IF;

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_items) AS item

        GROUP BY
            (item ->> 'id')::uuid

        HAVING COUNT(*) > 1

    )
    THEN

        RAISE EXCEPTION 'Duplicate order item identifiers'
            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 12. PRESERVE ORIGINAL REQUEST PAYLOAD
    -- =================================================

    v_request := jsonb_build_object(
        'order', p_order,
        'row', p_row,
        'items', p_items
    );


    -- =================================================
    -- 13. ACQUIRE LOCKS IN CONSISTENT ORDER
    -- =================================================

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:orders')
    );

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:products')
    );

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:customers')
    );


    -- =================================================
    -- 14. CHECK PREVIOUS ATOMIC TRANSACTION
    -- =================================================

    SELECT *
    INTO v_existing

    FROM public.amma_billing_transactions

    WHERE order_id = v_order_id;

    IF FOUND THEN

        IF v_existing.cashier_id
            IS DISTINCT FROM v_cashier_id

            OR v_existing.order_number
                IS DISTINCT FROM v_order_number

            OR v_existing.request_payload
                IS DISTINCT FROM v_request

        THEN

            RAISE EXCEPTION
                'Existing billing transaction payload conflict'

                USING ERRCODE = '23505';

        END IF;

        -- Return the previous successful response.
        -- Do not apply stock or customer effects again.

        RETURN v_existing.response_payload
            || jsonb_build_object(
                'success', true,
                'duplicate', true
            );

    END IF;


    -- =================================================
    -- 15. PROTECT PREVIOUSLY SYNCHRONIZED ORDERS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM public.amma_billing_sync

        WHERE order_id = v_order_id

        OR order_number = v_order_number

    )
    THEN

        RAISE EXCEPTION
            'Order already exists outside atomic billing ledger'

            USING ERRCODE = '23505';

    END IF;


    -- =================================================
    -- 16. PREPARE SAFE RELATIONAL RECORDS
    -- =================================================

    v_safe_row := p_row;

    v_safe_items := p_items;


    -- =================================================
    -- 17. HANDLE DELETED CUSTOMERS
    -- =================================================

    IF v_customer_id IS NOT NULL

        AND NOT EXISTS (

            SELECT 1

            FROM public.customers

            WHERE id = v_customer_id

        )

    THEN

        INSERT INTO
            public.amma_order_reference_reconciliation (

                order_id,

                order_number,

                reference_type,

                reference_id,

                reference_name,

                quantity,

                status

            )

        VALUES (

            v_order_id,

            v_order_number,

            'Customer',

            v_customer_id,

            p_order ->> 'customerName',

            NULL,

            'Pending'

        );

        v_missing_references :=
            v_missing_references
            || jsonb_build_array(

                jsonb_build_object(

                    'type', 'Customer',

                    'id', v_customer_id,

                    'name',
                        p_order ->> 'customerName'

                )

            );

        -- Preserve the customer name and phone.
        -- Remove only the unavailable foreign key.

        v_safe_row := jsonb_set(

            v_safe_row,

            '{customer_id}',

            'null'::jsonb,

            true

        );

        v_customer_id := NULL;

    END IF;


    -- =================================================
    -- 18. RECORD DELETED PRODUCT REFERENCES
    -- =================================================

    FOR v_reference IN

        SELECT

            (item ->> 'product_id')::uuid
                AS product_id,

            MAX(item ->> 'product_name')
                AS product_name,

            SUM(
                (item ->> 'quantity')::numeric
            ) AS quantity

        FROM jsonb_array_elements(p_items) AS item

        WHERE NULLIF(
            item ->> 'product_id',
            ''
        ) IS NOT NULL

        AND NOT EXISTS (

            SELECT 1

            FROM public.products

            WHERE id =
                (item ->> 'product_id')::uuid

        )

        GROUP BY
            (item ->> 'product_id')::uuid

    LOOP

        INSERT INTO
            public.amma_order_reference_reconciliation (

                order_id,

                order_number,

                reference_type,

                reference_id,

                reference_name,

                quantity,

                status

            )

        VALUES (

            v_order_id,

            v_order_number,

            'Product',

            v_reference.product_id,

            v_reference.product_name,

            v_reference.quantity,

            'Pending'

        );

        v_missing_references :=
            v_missing_references
            || jsonb_build_array(

                jsonb_build_object(

                    'type', 'Product',

                    'id', v_reference.product_id,

                    'name', v_reference.product_name,

                    'quantity', v_reference.quantity

                )

            );

    END LOOP;


    -- =================================================
    -- 19. REMOVE UNAVAILABLE PRODUCT FOREIGN KEYS
    -- =================================================
    -- Original product names, quantities and prices
    -- remain available in the historical order.
    -- =================================================

    SELECT COALESCE(

        jsonb_agg(

            CASE

                WHEN NULLIF(
                    item ->> 'product_id',
                    ''
                ) IS NOT NULL

                AND NOT EXISTS (

                    SELECT 1

                    FROM public.products

                    WHERE id =
                        (item ->> 'product_id')::uuid

                )

                THEN jsonb_set(

                    item,

                    '{product_id}',

                    'null'::jsonb,

                    true

                )

                ELSE item

            END

            ORDER BY position

        ),

        '[]'::jsonb

    )

    INTO v_safe_items

    FROM jsonb_array_elements(p_items)

        WITH ORDINALITY AS entries(
            item,
            position
        );


    -- =================================================
    -- 20. CREATE ORDER USING EXISTING SYNCHRONIZATION RPC
    -- =================================================

    v_result := public.amma_sync_order(

        p_order,

        v_safe_row,

        v_safe_items

    );

    IF (v_result ->> 'success')
        IS DISTINCT FROM 'true'
    THEN

        RAISE EXCEPTION 'Order creation failed'
            USING ERRCODE = '55000';

    END IF;

    IF (v_result ->> 'duplicate') = 'true'
    THEN

        RAISE EXCEPTION
            'Unexpected duplicate billing order'

            USING ERRCODE = '23505';

    END IF;


    -- =================================================
    -- 21. AGGREGATE PRODUCT QUANTITIES
    -- =================================================
    -- Existing POS combos are already expanded into
    -- individual products. No additional expansion
    -- is necessary.
    -- =================================================

    FOR v_stock IN

        SELECT

            (item ->> 'product_id')::uuid
                AS product_id,

            SUM(
                (item ->> 'quantity')::numeric
            ) AS quantity

        FROM jsonb_array_elements(
            v_safe_items
        ) AS item

        WHERE NULLIF(
            item ->> 'product_id',
            ''
        ) IS NOT NULL

        GROUP BY
            (item ->> 'product_id')::uuid

        ORDER BY
            (item ->> 'product_id')::uuid

    LOOP

        -- =============================================
        -- 22. RESOLVE ORIGINAL PRODUCT IDENTIFIER
        -- =============================================

        SELECT

            COUNT(*),

            MIN(entry ->> 'id')

        INTO

            v_product_matches,

            v_product_key

        FROM public.amma_pos_collections AS collection

        CROSS JOIN LATERAL

            jsonb_array_elements(
                collection.value
            ) AS entry

        WHERE collection.name = 'products'

        AND public.amma_normalize_uuid(

            entry ->> 'id'

        ) = v_stock.product_id;

        IF v_product_matches <> 1 THEN

            RAISE EXCEPTION
                'Product identifier requires reconciliation: %',
                v_stock.product_id

                USING ERRCODE = '22023';

        END IF;


        -- =============================================
        -- 23. APPLY STOCK ADJUSTMENT
        -- =============================================

        v_effect := public.amma_apply_stock_effect(

            v_order_id,

            v_order_number,

            v_operation_id,

            v_stock.product_id,

            v_product_key,

            v_stock.quantity,

            v_cashier_id

        );

        IF (v_effect ->> 'success')
            IS DISTINCT FROM 'true'
        THEN

            RAISE EXCEPTION 'Stock adjustment failed'
                USING ERRCODE = '55000';

        END IF;

        v_stock_effects :=
            v_stock_effects
            || jsonb_build_array(v_effect);

    END LOOP;


    -- =================================================
    -- 24. APPLY CUSTOMER PURCHASE EFFECT
    -- =================================================

    IF v_customer_id IS NOT NULL THEN

        v_customer_effect :=
            public.amma_apply_customer_effect(

                v_order_id,

                v_order_number,

                v_operation_id,

                v_customer_id,

                v_customer_key,

                v_total,

                v_cashier_id

            );

        IF (v_customer_effect ->> 'success')
            IS DISTINCT FROM 'true'
        THEN

            RAISE EXCEPTION 'Customer adjustment failed'
                USING ERRCODE = '55000';

        END IF;

    ELSIF v_customer_key IS NOT NULL THEN

        v_customer_effect := jsonb_build_object(

            'success', true,

            'skipped', true,

            'reason',
                'Customer reference requires reconciliation'

        );

    ELSE

        v_customer_effect := jsonb_build_object(

            'success', true,

            'skipped', true,

            'reason', 'Walk-in customer'

        );

    END IF;


    -- =================================================
    -- 25. PREPARE FINAL TRANSACTION RESPONSE
    -- =================================================

    v_response := v_result || jsonb_build_object(

        'success', true,

        'duplicate', false,

        'stockEffects', v_stock_effects,

        'customerEffect', v_customer_effect,

        'missingReferences', v_missing_references,

        'requiresReconciliation',

            jsonb_array_length(
                v_missing_references
            ) > 0

    );


    -- =================================================
    -- 26. SAVE ATOMIC TRANSACTION CONFIRMATION
    -- =================================================

    INSERT INTO public.amma_billing_transactions (

        order_id,

        order_number,

        cashier_id,

        request_payload,

        response_payload

    )

    VALUES (

        v_order_id,

        v_order_number,

        v_cashier_id,

        v_request,

        v_response

    );


    -- =================================================
    -- 27. RETURN SUCCESSFUL TRANSACTION
    -- =================================================

    RETURN v_response;

END;
$$;


-- =====================================================
-- 28. ATOMIC FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_commit_billing_order(

    jsonb,

    jsonb,

    jsonb

)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_commit_billing_order(

    jsonb,

    jsonb,

    jsonb

)
TO service_role;


-- =====================================================
-- 29. COMPLETE MIGRATION
-- =====================================================

COMMIT;



BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT POS
-- CONCURRENT COLLECTION WRITE PROTECTION
-- =====================================================


-- =====================================================
-- 1. SAFE COLLECTION UPDATE FUNCTION
-- =====================================================
-- Prevent outdated collection updates from overwriting
-- changes made by billing or other administrators.
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.amma_save_collection_checked(

        p_name text,

        p_expected_value jsonb,

        p_value jsonb,

        p_table text,

        p_rows jsonb,

        p_children jsonb

    )

RETURNS jsonb

LANGUAGE plpgsql

SET search_path = public, pg_temp

AS $$

DECLARE

    v_current_value jsonb;

    v_saved_value jsonb;

    v_expected_table text;

BEGIN

    -- =================================================
    -- 2. VALIDATE SUPPORTED COLLECTION
    -- =================================================

    v_expected_table := CASE p_name

        WHEN 'products' THEN 'products'

        WHEN 'customers' THEN 'customers'

        ELSE NULL

    END;

    IF v_expected_table IS NULL THEN

        RAISE EXCEPTION
            'Unsupported protected collection: %',
            p_name

            USING ERRCODE = '22023';

    END IF;

    IF p_table IS DISTINCT FROM v_expected_table THEN

        RAISE EXCEPTION
            'Invalid collection table mapping'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 3. VALIDATE COLLECTION PAYLOAD
    -- =================================================

    IF p_expected_value IS NULL

        OR jsonb_typeof(p_expected_value) <> 'array'

        OR p_value IS NULL

        OR jsonb_typeof(p_value) <> 'array'

        OR p_rows IS NULL

        OR jsonb_typeof(p_rows) <> 'array'

        OR p_children IS NULL

        OR jsonb_typeof(p_children) <> 'array'

    THEN

        RAISE EXCEPTION
            'Invalid collection update payload'

            USING ERRCODE = '22023';

    END IF;


    -- Products and customers have no child rows
    -- managed by this collection operation.

    IF jsonb_array_length(p_children) <> 0 THEN

        RAISE EXCEPTION
            'Unexpected collection child records'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 4. ACQUIRE COLLECTION LOCK
    -- =====================================================
    -- Use the same advisory lock as the existing
    -- relational synchronization function.
    -- =================================================

    PERFORM pg_advisory_xact_lock(

        hashtext('amma:' || p_name)

    );


    -- =================================================
    -- 5. LOAD CURRENT DATABASE COLLECTION
    -- =================================================

    SELECT value

    INTO v_current_value

    FROM public.amma_pos_collections

    WHERE name = p_name

    FOR UPDATE;


    IF NOT FOUND THEN

        RAISE EXCEPTION
            'Collection not initialized: %',
            p_name

            USING ERRCODE = 'P0002';

    END IF;


    IF jsonb_typeof(v_current_value) <> 'array' THEN

        RAISE EXCEPTION
            'Invalid stored collection: %',
            p_name

            USING ERRCODE = '55000';

    END IF;


    -- =================================================
    -- 6. DETECT CONCURRENT MODIFICATIONS
    -- =================================================

    IF v_current_value
        IS DISTINCT FROM p_expected_value

    THEN

        RAISE EXCEPTION
            'Collection has changed. Refresh before saving.'

            USING ERRCODE = '40001';

    END IF;


    -- =================================================
    -- 7. VALIDATE RECORD COUNTS
    -- =================================================

    IF jsonb_array_length(p_value)
        <> jsonb_array_length(p_rows)

    THEN

        RAISE EXCEPTION
            'Collection record count mismatch'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 8. VALIDATE JSON COLLECTION IDENTIFIERS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_value) AS entry

        WHERE jsonb_typeof(entry) <> 'object'

        OR NULLIF(entry ->> 'id', '') IS NULL

    )

    THEN

        RAISE EXCEPTION
            'Invalid collection record identifier'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 9. VALIDATE RELATIONAL IDENTIFIERS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_rows) AS entry

        WHERE jsonb_typeof(entry) <> 'object'

        OR NULLIF(entry ->> 'id', '') IS NULL

    )

    THEN

        RAISE EXCEPTION
            'Invalid relational record identifier'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 10. PREVENT DUPLICATE COLLECTION IDENTIFIERS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_value) AS entry

        GROUP BY public.amma_normalize_uuid(

            entry ->> 'id'

        )

        HAVING COUNT(*) > 1

    )

    THEN

        RAISE EXCEPTION
            'Duplicate collection record identifier'

            USING ERRCODE = '23505';

    END IF;


    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_rows) AS entry

        GROUP BY (entry ->> 'id')::uuid

        HAVING COUNT(*) > 1

    )

    THEN

        RAISE EXCEPTION
            'Duplicate relational record identifier'

            USING ERRCODE = '23505';

    END IF;


    -- =================================================
    -- 11. VERIFY JSON AND RELATIONAL RECORD MAPPING
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM jsonb_array_elements(p_value) AS entry

        WHERE NOT EXISTS (

            SELECT 1

            FROM jsonb_array_elements(p_rows) AS row_data

            WHERE (row_data ->> 'id')::uuid

                = public.amma_normalize_uuid(

                    entry ->> 'id'

                )

        )

    )

    THEN

        RAISE EXCEPTION
            'JSON and relational record identifier mismatch'

            USING ERRCODE = '22023';

    END IF;


    -- =================================================
    -- 12. SAVE USING EXISTING COLLECTION FUNCTION
    -- =================================================
    -- The collection lock remains active throughout
    -- this transaction.
    -- =================================================

    PERFORM public.amma_save_collection(

        p_name,

        p_value,

        p_table,

        p_rows,

        p_children

    );


    -- =================================================
    -- 13. VERIFY SAVED COLLECTION
    -- =================================================

    SELECT value

    INTO v_saved_value

    FROM public.amma_pos_collections

    WHERE name = p_name;


    IF v_saved_value IS DISTINCT FROM p_value THEN

        RAISE EXCEPTION
            'Collection save verification failed'

            USING ERRCODE = '55000';

    END IF;


    -- =================================================
    -- 14. RETURN SUCCESS
    -- =================================================

    RETURN jsonb_build_object(

        'success', true,

        'collection', p_name,

        'recordCount',
            jsonb_array_length(v_saved_value),

        'value', v_saved_value,

        'updatedAt', now()

    );

END;

$$;


-- =====================================================
-- 15. FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION
    public.amma_save_collection_checked(

        text,

        jsonb,

        jsonb,

        text,

        jsonb,

        jsonb

    )

FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
    public.amma_save_collection_checked(

        text,

        jsonb,

        jsonb,

        text,

        jsonb,

        jsonb

    )

TO service_role;


-- =====================================================
-- 16. COMPLETE MIGRATION
-- =====================================================

COMMIT;

