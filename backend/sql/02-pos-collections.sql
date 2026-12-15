CREATE TABLE IF NOT EXISTS public.amma_pos_collections (
 name text PRIMARY KEY,
 value jsonb NOT NULL
);
ALTER TABLE public.amma_pos_collections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amma_pos_collections FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.amma_pos_collections TO service_role;
