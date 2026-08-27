-- Read-only login counts for the private owner dashboard.
--
-- The helper reads Supabase Auth's protected audit schema, returns one JSON
-- aggregate to avoid API row limits, and is executable only by service_role.
-- Browser users (including authenticated clients) cannot call it.

CREATE OR REPLACE FUNCTION public.get_owner_dashboard_login_counts()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH login_counts AS (
    SELECT
      payload ->> 'actor_id' AS user_id,
      COUNT(*)::BIGINT AS login_count
    FROM auth.audit_log_entries
    WHERE payload ->> 'action' = 'login'
      AND NULLIF(payload ->> 'actor_id', '') IS NOT NULL
    GROUP BY payload ->> 'actor_id'
  ),
  login_coverage AS (
    SELECT
      COUNT(*) > 0 AS observed,
      MIN(created_at) AS first_recorded_at
    FROM auth.audit_log_entries
    WHERE payload ->> 'action' = 'login'
  )
  SELECT jsonb_build_object(
    'observed', login_coverage.observed,
    'first_recorded_at', login_coverage.first_recorded_at,
    'counts', COALESCE(
      (
        SELECT jsonb_object_agg(login_counts.user_id, login_counts.login_count)
        FROM login_counts
      ),
      '{}'::JSONB
    )
  )
  FROM login_coverage;
$$;

REVOKE ALL ON FUNCTION public.get_owner_dashboard_login_counts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_owner_dashboard_login_counts() FROM anon;
REVOKE ALL ON FUNCTION public.get_owner_dashboard_login_counts() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_owner_dashboard_login_counts() TO service_role;

COMMENT ON FUNCTION public.get_owner_dashboard_login_counts() IS
  'Service-role-only aggregate of retained Supabase Auth login audit events for the read-only owner dashboard.';
