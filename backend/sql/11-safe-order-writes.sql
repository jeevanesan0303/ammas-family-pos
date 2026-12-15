BEGIN;

-- Compare-and-swap under the same lock as offline synchronization.
-- Only changed orders are written; unchanged orders and cashier IDs survive.
CREATE OR REPLACE FUNCTION public.amma_save_orders_checked(
    p_name text, p_expected_value jsonb, p_value jsonb,
    p_table text, p_rows jsonb, p_children jsonb
) RETURNS jsonb LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE
    current_value jsonb;
    entry jsonb;
    previous jsonb;
    r jsonb;
    child jsonb;
    oid uuid;
    existing public.orders%ROWTYPE;
BEGIN
    IF p_name IS DISTINCT FROM 'orders' OR p_table IS DISTINCT FROM 'orders'
       OR jsonb_typeof(p_value) IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_expected_value) IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_children) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Invalid order collection' USING ERRCODE='22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('amma:orders'));
    SELECT value INTO current_value FROM public.amma_pos_collections
      WHERE name='orders' FOR UPDATE;
    IF current_value IS DISTINCT FROM p_expected_value THEN
        RAISE EXCEPTION 'Orders changed. Refresh and retry.' USING ERRCODE='40001';
    END IF;
    IF jsonb_array_length(p_rows) <> jsonb_array_length(p_value)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_value) e
          GROUP BY e->>'id' HAVING count(*) > 1 OR e->>'id' IS NULL) THEN
        RAISE EXCEPTION 'Invalid order identifiers' USING ERRCODE='22023';
    END IF;
    FOR entry IN SELECT * FROM jsonb_array_elements(p_value) LOOP
        oid := public.amma_normalize_uuid(entry->>'id');
        SELECT e INTO previous FROM jsonb_array_elements(current_value) e
          WHERE e->>'id'=entry->>'id';
        IF previous IS NOT DISTINCT FROM entry THEN CONTINUE; END IF;
        IF EXISTS (SELECT 1 FROM public.amma_billing_transactions t WHERE t.order_id=oid) THEN
            RAISE EXCEPTION 'Order has accounting effects; manual reconciliation required' USING ERRCODE='40001';
        END IF;
        SELECT x INTO STRICT r FROM jsonb_array_elements(p_rows) x
          WHERE (x->>'id')::uuid=oid AND x->>'order_number'=entry->>'id';
        SELECT * INTO existing FROM public.orders WHERE id=oid FOR UPDATE;
        IF FOUND THEN
            IF previous IS NULL THEN
                RAISE EXCEPTION 'Order ID already exists' USING ERRCODE='23505';
            END IF;
            r := r || jsonb_build_object('cashier_id',existing.cashier_id,
                'cashier_name',existing.cashier_name,'created_at',existing.created_at);
        ELSIF previous IS NOT NULL THEN
            RAISE EXCEPTION 'Existing order missing' USING ERRCODE='40001';
        END IF;
        IF r->>'customer_id' IS NOT NULL AND NOT EXISTS
          (SELECT 1 FROM public.customers c WHERE c.id=(r->>'customer_id')::uuid) THEN
            r := r || jsonb_build_object('customer_id',NULL);
        END IF;
        PERFORM public.amma_upsert_row('orders',r);
        DELETE FROM public.order_items WHERE order_id=oid;
        FOR child IN SELECT * FROM jsonb_array_elements(p_children) x
          WHERE (x->>'order_id')::uuid=oid LOOP
            IF child->>'product_id' IS NOT NULL AND NOT EXISTS
              (SELECT 1 FROM public.products p WHERE p.id=(child->>'product_id')::uuid) THEN
                child := child || jsonb_build_object('product_id',NULL);
            END IF;
            PERFORM public.amma_upsert_row('order_items',child);
        END LOOP;
        INSERT INTO public.amma_sync_ids(collection,id) VALUES ('orders',oid)
          ON CONFLICT DO NOTHING;
    END LOOP;
    FOR previous IN SELECT * FROM jsonb_array_elements(current_value) e
      WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_value) n WHERE n->>'id'=e->>'id') LOOP
        oid := public.amma_normalize_uuid(previous->>'id');
        IF EXISTS (SELECT 1 FROM public.amma_billing_transactions t WHERE t.order_id=oid) THEN
            RAISE EXCEPTION 'Order has accounting effects; manual reconciliation required' USING ERRCODE='40001';
        END IF;
        DELETE FROM public.orders WHERE id=oid;
        DELETE FROM public.amma_sync_ids WHERE collection='orders' AND id=oid;
    END LOOP;
    UPDATE public.amma_pos_collections SET value=p_value WHERE name='orders';
    RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.amma_save_orders_checked(text,jsonb,jsonb,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.amma_save_orders_checked(text,jsonb,jsonb,text,jsonb,jsonb) TO service_role;
COMMIT;
