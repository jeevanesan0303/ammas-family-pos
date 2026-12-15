BEGIN;

-- =====================================================
-- AMMA FAMILY RESTAURANT
-- LEGACY ORDER WRITE PROTECTION
-- =====================================================

CREATE OR REPLACE FUNCTION public.amma_save_collection(
    p_name text,
    p_value jsonb,
    p_table text,
    p_rows jsonb,
    p_children jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    expected text;
    r jsonb;
    child text;
    fk text;
    oldid uuid;

BEGIN

    -- =================================================
    -- VALIDATE COLLECTION TABLE
    -- =================================================

    expected := CASE p_name

        WHEN 'categories' THEN 'category'
        WHEN 'employees' THEN 'staff_members'
        WHEN 'salaries' THEN 'salary_payments'
        WHEN 'combos' THEN 'combo_deals'
        WHEN 'products' THEN 'products'
        WHEN 'customers' THEN 'customers'
        WHEN 'orders' THEN 'orders'
        WHEN 'expenses' THEN 'expenses'
        WHEN 'offers' THEN 'offers'
        WHEN 'suppliers' THEN 'suppliers'
        WHEN 'inventory_items' THEN 'inventory_items'
        WHEN 'inventory_movements' THEN 'inventory_movements'
        WHEN 'sales_sessions' THEN 'sales_sessions'
        WHEN 'store_settings' THEN 'store_settings'

        ELSE NULL

    END;

    IF p_table IS DISTINCT FROM expected THEN

        RAISE EXCEPTION 'Invalid table';

    END IF;


    -- =================================================
    -- TRANSACTION LOCK
    -- =================================================

    PERFORM pg_advisory_xact_lock(
        hashtext('amma:' || p_name)
    );


    -- =================================================
    -- OFFLINE BILLING PROTECTION
    -- =================================================

    IF p_name = 'orders' THEN

        IF EXISTS (
            SELECT 1
            FROM public.amma_billing_sync
        ) THEN

            RAISE EXCEPTION
                'Legacy order collection writes are disabled. Use the individual order API.'
                USING ERRCODE = '55000';

        END IF;

    END IF;


    -- =================================================
    -- EXISTING RELATIONAL SYNCHRONIZATION
    -- =================================================

    IF expected IS NOT NULL THEN

        FOR r IN
            SELECT *
            FROM jsonb_array_elements(p_rows)
        LOOP

            PERFORM public.amma_upsert_row(
                expected,
                r
            );

        END LOOP;


        -- =============================================
        -- CHILD TABLE MAPPING
        -- =============================================

        IF p_name = 'orders' THEN

            child := 'order_items';
            fk := 'order_id';

        ELSIF p_name = 'combos' THEN

            child := 'combo_deal_items';
            fk := 'combo_id';

        END IF;


        -- =============================================
        -- SYNCHRONIZE CHILD RECORDS
        -- =============================================

        IF child IS NOT NULL THEN

            FOR r IN
                SELECT *
                FROM jsonb_array_elements(p_rows)
            LOOP

                EXECUTE format(
                    'DELETE FROM public.%I WHERE %I = $1',
                    child,
                    fk
                )
                USING (r->>'id')::uuid;

            END LOOP;


            FOR r IN
                SELECT *
                FROM jsonb_array_elements(p_children)
            LOOP

                PERFORM public.amma_upsert_row(
                    child,
                    r
                );

            END LOOP;

        END IF;


        -- =============================================
        -- EXISTING RECORD CLEANUP
        -- =============================================

        FOR oldid IN

            SELECT s.id

            FROM public.amma_sync_ids s

            WHERE s.collection = p_name

            AND NOT EXISTS (

                SELECT 1

                FROM jsonb_array_elements(p_rows) x

                WHERE (x->>'id')::uuid = s.id

            )

        LOOP

            EXECUTE format(
                'DELETE FROM public.%I WHERE id = $1',
                expected
            )
            USING oldid;

        END LOOP;


        -- =============================================
        -- UPDATE SYNCHRONIZATION TRACKING
        -- =============================================

        DELETE FROM public.amma_sync_ids

        WHERE collection = p_name;


        INSERT INTO public.amma_sync_ids (
            collection,
            id
        )

        SELECT
            p_name,
            (x->>'id')::uuid

        FROM jsonb_array_elements(p_rows) x;

    END IF;


    -- =================================================
    -- SAVE COLLECTION
    -- =================================================

    INSERT INTO public.amma_pos_collections (
        name,
        value
    )
    VALUES (
        p_name,
        p_value
    )

    ON CONFLICT (name)

    DO UPDATE SET
        value = EXCLUDED.value;

END;
$$;


-- =====================================================
-- FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION public.amma_save_collection(
    text,
    jsonb,
    text,
    jsonb,
    jsonb
)
FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION public.amma_save_collection(
    text,
    jsonb,
    text,
    jsonb,
    jsonb
)
TO service_role;

COMMIT;