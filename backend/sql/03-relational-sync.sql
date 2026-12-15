-- Run after original schema and 02. Existing data is retained.
CREATE TABLE IF NOT EXISTS public.amma_sync_ids (collection text NOT NULL, id uuid NOT NULL, PRIMARY KEY(collection,id));
ALTER TABLE public.amma_sync_ids ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.amma_upsert_row(t text, r jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE c text; v text; u text;
BEGIN
 SELECT string_agg(quote_ident(a.attname),','),string_agg(format('x.%I',a.attname),','),string_agg(format('%I=excluded.%I',a.attname,a.attname),',') FILTER (WHERE a.attname <> 'id') INTO c,v,u FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||t) AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' AND r ? a.attname;
 EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I,$1) x ON CONFLICT(id) DO UPDATE SET %s',t,c,v,t,u) USING r;
END $$;
CREATE OR REPLACE FUNCTION public.amma_save_collection(p_name text,p_value jsonb,p_table text,p_rows jsonb,p_children jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE expected text; r jsonb; child text; fk text; oldid uuid;
BEGIN
 expected:=CASE p_name WHEN 'categories' THEN 'category' WHEN 'employees' THEN 'staff_members' WHEN 'salaries' THEN 'salary_payments' WHEN 'combos' THEN 'combo_deals' WHEN 'products' THEN 'products' WHEN 'customers' THEN 'customers' WHEN 'orders' THEN 'orders' WHEN 'expenses' THEN 'expenses' WHEN 'offers' THEN 'offers' WHEN 'suppliers' THEN 'suppliers' WHEN 'inventory_items' THEN 'inventory_items' WHEN 'inventory_movements' THEN 'inventory_movements' WHEN 'sales_sessions' THEN 'sales_sessions' WHEN 'store_settings' THEN 'store_settings' ELSE NULL END;
 IF p_table IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Invalid table'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('amma:'||p_name));
 IF expected IS NOT NULL THEN
 FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
 PERFORM public.amma_upsert_row(expected,r);
 END LOOP;
 IF p_name='orders' THEN child:='order_items';fk:='order_id'; ELSIF p_name='combos' THEN child:='combo_deal_items';fk:='combo_id'; END IF;
 IF child IS NOT NULL THEN
 FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
 EXECUTE format('DELETE FROM public.%I WHERE %I=$1',child,fk) USING (r->>'id')::uuid;
 END LOOP;
 FOR r IN SELECT * FROM jsonb_array_elements(p_children) LOOP PERFORM public.amma_upsert_row(child,r); END LOOP;
 END IF;
 FOR oldid IN SELECT s.id FROM public.amma_sync_ids s WHERE s.collection=p_name AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x WHERE (x->>'id')::uuid=s.id) LOOP
 EXECUTE format('DELETE FROM public.%I WHERE id=$1',expected) USING oldid;
 END LOOP;
 DELETE FROM public.amma_sync_ids WHERE collection=p_name;
 INSERT INTO public.amma_sync_ids SELECT p_name,(x->>'id')::uuid FROM jsonb_array_elements(p_rows) x;
 END IF;
 INSERT INTO public.amma_pos_collections(name,value) VALUES(p_name,p_value) ON CONFLICT(name) DO UPDATE SET value=excluded.value;
END $$;
REVOKE ALL ON FUNCTION public.amma_upsert_row(text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.amma_save_collection(text,jsonb,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.amma_upsert_row(text,jsonb),public.amma_save_collection(text,jsonb,text,jsonb,jsonb) TO service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.amma_sync_ids TO service_role;
