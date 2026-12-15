BEGIN;
CREATE TABLE IF NOT EXISTS public.amma_worker_sessions (
  token_hash text PRIMARY KEY CHECK (length(token_hash) = 64),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS amma_worker_sessions_user_idx ON public.amma_worker_sessions(user_id);
CREATE INDEX IF NOT EXISTS amma_worker_sessions_expiry_idx ON public.amma_worker_sessions(expires_at);
ALTER TABLE public.amma_worker_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amma_worker_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.amma_worker_sessions TO service_role;
COMMIT;
