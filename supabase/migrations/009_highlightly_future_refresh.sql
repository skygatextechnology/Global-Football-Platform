CREATE OR REPLACE FUNCTION public.finish_highlightly_day(
  p_date date, p_token uuid, p_matches jsonb, p_truncated boolean, p_success boolean, p_error text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  changed integer;
  today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_success AND jsonb_typeof(p_matches) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Matches must be an array';
  END IF;
  UPDATE public.highlightly_days
  SET matches = CASE WHEN p_success THEN p_matches ELSE matches END,
      truncated = CASE WHEN p_success THEN p_truncated ELSE truncated END,
      updated_at = CASE WHEN p_success THEN now() ELSE updated_at END,
      last_error = NULLIF(left(p_error, 200), ''),
      next_refresh_at = CASE
        WHEN NOT p_success OR p_date = today THEN now() + interval '1 hour'
        WHEN p_date > today THEN LEAST(now() + interval '24 hours', p_date::timestamp AT TIME ZONE 'UTC')
        ELSE now() + interval '24 hours'
      END,
      lease_token = NULL, lease_until = NULL
  WHERE match_date = p_date AND lease_token = p_token AND lease_until > now();
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed = 1;
END;
$$;

UPDATE public.highlightly_days
SET next_refresh_at = LEAST(next_refresh_at, match_date::timestamp AT TIME ZONE 'UTC')
WHERE match_date >= (now() AT TIME ZONE 'UTC')::date
  AND updated_at IS NOT NULL
  AND last_error IS NULL
  AND updated_at < match_date::timestamp AT TIME ZONE 'UTC';
