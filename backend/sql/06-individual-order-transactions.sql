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