BEGIN;
CREATE OR REPLACE FUNCTION public.amma_delete_inactive_staff(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  target public.staff_members%ROWTYPE;
  fk record;
  linked boolean;
BEGIN
  SELECT * INTO target FROM public.staff_members WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR target.status IS DISTINCT FROM 'Inactive'
     OR target.user_type IS DISTINCT FROM 'Normal' OR target.auth_user_id IS NOT NULL
     OR target.role = 'Admin' THEN
    RAISE EXCEPTION 'Staff is not eligible for permanent deletion';
  END IF;
  -- Reject every declared incoming foreign-key reference, including cascading ones.
  FOR fk IN
    SELECT c.conrelid::regclass AS relation, a.attname AS column_name,
           cardinality(c.conkey) AS key_count, b.attname AS target_column
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute b ON b.attrelid = c.confrelid AND b.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND c.confrelid = 'public.staff_members'::regclass
  LOOP
    IF fk.key_count <> 1 OR fk.target_column <> 'id' THEN
      RAISE EXCEPTION 'Staff reference requires manual review';
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', fk.relation, fk.column_name)
      INTO linked USING p_id;
    IF linked THEN RAISE EXCEPTION 'Staff has linked historical records'; END IF;
  END LOOP;
  -- Also check the legacy JSON collection store for exact ID references.
  IF EXISTS (SELECT 1 FROM public.amma_pos_collections WHERE value::text LIKE '%' || p_id::text || '%') THEN
    RAISE EXCEPTION 'Staff has references in stored POS collections';
  END IF;
  DELETE FROM public.staff_members WHERE id = p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amma_delete_inactive_staff(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.amma_delete_inactive_staff(uuid) TO service_role;
COMMIT;
