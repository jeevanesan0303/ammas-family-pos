BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT
-- OFFLINE BILLING SYNCHRONIZATION
-- =====================================================

CREATE TABLE IF NOT EXISTS public.amma_billing_sync (
    order_id uuid PRIMARY KEY,
    order_number text NOT NULL UNIQUE,
    cashier_id uuid NOT NULL,
    payload jsonb NOT NULL,
    synced_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.amma_billing_sync
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.amma_billing_sync
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON public.amma_billing_sync
    TO service_role;


-- =====================================================
-- ATOMIC ORDER SYNCHRONIZATION FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_sync_order(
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
    v_existing jsonb;
    v_item jsonb;
    v_collection jsonb;
    v_payload jsonb;
BEGIN

    -- Validate request structure.

    IF jsonb_typeof(p_order) IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_row) IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
    THEN
        RAISE EXCEPTION 'Invalid order payload';
    END IF;

    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Order items are required';
    END IF;

    v_order_id := (p_row->>'id')::uuid;
    v_order_number := p_row->>'order_number';
    v_cashier_id := (p_row->>'cashier_id')::uuid;

    IF v_order_id IS NULL
       OR v_cashier_id IS NULL
       OR NULLIF(v_order_number, '') IS NULL
       OR (p_order->>'id') IS DISTINCT FROM v_order_number
    THEN
        RAISE EXCEPTION 'Invalid order identity';
    END IF;

    v_payload := jsonb_build_object(
        'order', p_order,
        'row', p_row,
        'items', p_items
    );

    -- Use the same lock as the existing collection RPC.

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:orders')
    );

    -- Prevent duplicate synchronization.

    SELECT payload
    INTO v_existing
    FROM public.amma_billing_sync
    WHERE order_id = v_order_id;

    IF FOUND THEN

        IF v_existing IS DISTINCT FROM v_payload THEN
            RAISE EXCEPTION
                'Order ID already used with different data';
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'duplicate', true,
            'orderId', v_order_number
        );

    END IF;

    -- Never overwrite an existing order.

    IF EXISTS (
        SELECT 1
        FROM public.orders
        WHERE id = v_order_id
           OR order_number = v_order_number
    ) THEN
        RAISE EXCEPTION 'Order already exists';
    END IF;

    -- Read the current collection inside the lock.

    SELECT value
    INTO v_collection
    FROM public.amma_pos_collections
    WHERE name = 'orders'
    FOR UPDATE;

    v_collection := COALESCE(
        v_collection,
        '[]'::jsonb
    );

    IF jsonb_typeof(v_collection) <> 'array' THEN
        RAISE EXCEPTION 'Invalid orders collection';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(v_collection) AS x
        WHERE x->>'id' = v_order_number
    ) THEN
        RAISE EXCEPTION 'Order already in collection';
    END IF;

    -- Insert the relational order.

    PERFORM public.amma_upsert_row(
        'orders',
        p_row
    );

    -- Insert all order items.

    FOR v_item IN
        SELECT value
        FROM jsonb_array_elements(p_items)
    LOOP

        IF (v_item->>'order_id')::uuid
            IS DISTINCT FROM v_order_id
        THEN
            RAISE EXCEPTION 'Invalid order item reference';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.order_items
            WHERE id = (v_item->>'id')::uuid
        ) THEN
            RAISE EXCEPTION 'Order item already exists';
        END IF;

        PERFORM public.amma_upsert_row(
            'order_items',
            v_item
        );

    END LOOP;

    -- Register the order in the existing tracking table.

    INSERT INTO public.amma_sync_ids (
        collection,
        id
    )
    VALUES (
        'orders',
        v_order_id
    )
    ON CONFLICT DO NOTHING;

    -- Merge the new order with existing online orders.

    INSERT INTO public.amma_pos_collections (
        name,
        value
    )
    VALUES (
        'orders',
        jsonb_build_array(p_order) || v_collection
    )
    ON CONFLICT (name)
    DO UPDATE SET
        value = EXCLUDED.value;

    -- Record successful synchronization.

    INSERT INTO public.amma_billing_sync (
        order_id,
        order_number,
        cashier_id,
        payload
    )
    VALUES (
        v_order_id,
        v_order_number,
        v_cashier_id,
        v_payload
    );

    RETURN jsonb_build_object(
        'success', true,
        'duplicate', false,
        'orderId', v_order_number
    );

END;
$$;


-- =====================================================
-- FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_sync_order(
    jsonb,
    jsonb,
    jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.amma_sync_order(
    jsonb,
    jsonb,
    jsonb
)
TO service_role;

COMMIT;