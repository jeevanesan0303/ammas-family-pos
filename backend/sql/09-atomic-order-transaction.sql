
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
