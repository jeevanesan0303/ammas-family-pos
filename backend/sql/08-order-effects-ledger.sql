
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
