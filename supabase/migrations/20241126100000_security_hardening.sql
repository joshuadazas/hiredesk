-- Security hardening for public demo (spec 02)

-- ============================================
-- Signup: always hiring_manager
-- ============================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'hiring_manager'
  );
  RETURN NEW;
END;
$$;

-- ============================================
-- Profiles: no client-side role escalation
-- ============================================

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
REVOKE UPDATE, INSERT, DELETE ON public.profiles FROM anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM anon, authenticated, PUBLIC;

-- ============================================
-- Applications: no direct anon insert
-- ============================================

DROP POLICY IF EXISTS "Public can insert applications" ON applications;

-- ============================================
-- Storage: no broad anon/authenticated video access
-- ============================================

DROP POLICY IF EXISTS "Service role can manage videos" ON storage.objects;

-- ============================================
-- Rate limiting (serverless-safe)
-- ============================================

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INT NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_limit INT,
  p_window_seconds INT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_count INT;
BEGIN
  v_window_start := to_timestamp(
    floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
  );

  INSERT INTO rate_limits (key, window_start, count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start)
  DO UPDATE SET count = rate_limits.count + 1
  RETURNING count INTO v_count;

  DELETE FROM rate_limits
  WHERE window_start < now() - (p_window_seconds * 2) * interval '1 second';

  RETURN v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INT, INT) TO service_role;

REVOKE ALL ON TABLE public.rate_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limits TO service_role;