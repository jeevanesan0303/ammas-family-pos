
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
