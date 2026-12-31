CREATE TABLE public.highlightly_days (
  match_date date PRIMARY KEY,
  matches jsonb NOT NULL DEFAULT '[]'::jsonb,
  truncated boolean NOT NULL DEFAULT false,
  updated_at timestamptz,
  next_refresh_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  lease_token uuid,
  lease_until timestamptz
);

CREATE TABLE public.highlightly_usage (
  usage_date date PRIMARY KEY,
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  blocked_until timestamptz
);

ALTER TABLE public.highlightly_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.highlightly_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.highlightly_days, public.highlightly_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.highlightly_days, public.highlightly_usage TO service_role;

CREATE FUNCTION public.claim_highlightly_day(p_date date)
RETURNS TABLE (action text, token uuid, matches jsonb, updated_at timestamptz, truncated boolean, last_error text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  entry public.highlightly_days%ROWTYPE;
  new_token uuid;
BEGIN
  IF p_date IS NULL OR p_date < today - 10 OR p_date > today + 7 THEN
    RAISE EXCEPTION 'Date outside supported range';
  END IF;
  INSERT INTO public.highlightly_days(match_date) VALUES (p_date) ON CONFLICT DO NOTHING;
  SELECT * INTO entry FROM public.highlightly_days WHERE match_date = p_date FOR UPDATE;
  IF entry.next_refresh_at > now() OR entry.lease_until > now() THEN
    RETURN QUERY SELECT 'cached'::text, NULL::uuid, entry.matches, entry.updated_at, entry.truncated, entry.last_error;
    RETURN;
  END IF;
  new_token := gen_random_uuid();
  UPDATE public.highlightly_days SET lease_token = new_token, lease_until = now() + interval '2 minutes'
    WHERE match_date = p_date;
  RETURN QUERY SELECT 'fetch'::text, new_token, entry.matches, entry.updated_at, entry.truncated, entry.last_error;
END;
$$;

CREATE FUNCTION public.reserve_highlightly_request(p_date date, p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  usage public.highlightly_usage%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.highlightly_days
    WHERE match_date = p_date AND lease_token = p_token AND lease_until > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(740614);
  INSERT INTO public.highlightly_usage(usage_date) VALUES (today) ON CONFLICT DO NOTHING;
  SELECT * INTO usage FROM public.highlightly_usage WHERE usage_date = today FOR UPDATE;
  IF usage.calls >= 90 OR usage.blocked_until > now() THEN RETURN false; END IF;
  UPDATE public.highlightly_usage SET calls = calls + 1 WHERE usage_date = today;
  RETURN true;
END;
$$;

CREATE FUNCTION public.block_highlightly_requests(p_until timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  PERFORM pg_advisory_xact_lock(740614);
  INSERT INTO public.highlightly_usage(usage_date, blocked_until) VALUES (today, p_until)
  ON CONFLICT (usage_date) DO UPDATE SET blocked_until =
    GREATEST(public.highlightly_usage.blocked_until, EXCLUDED.blocked_until);
END;
$$;

CREATE FUNCTION public.finish_highlightly_day(
  p_date date, p_token uuid, p_matches jsonb, p_truncated boolean, p_success boolean, p_error text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changed integer;
BEGIN
  IF p_success AND jsonb_typeof(p_matches) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Matches must be an array';
  END IF;
  UPDATE public.highlightly_days
  SET matches = CASE WHEN p_success THEN p_matches ELSE matches END,
      truncated = CASE WHEN p_success THEN p_truncated ELSE truncated END,
      updated_at = CASE WHEN p_success THEN now() ELSE updated_at END,
      last_error = NULLIF(left(p_error, 200), ''),
      next_refresh_at = now() + CASE
        WHEN NOT p_success THEN interval '1 hour'
        WHEN p_date = (now() AT TIME ZONE 'UTC')::date THEN interval '1 hour'
        ELSE interval '24 hours'
      END,
      lease_token = NULL, lease_until = NULL
  WHERE match_date = p_date AND lease_token = p_token AND lease_until > now();
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_highlightly_day(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_highlightly_request(date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.block_highlightly_requests(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_highlightly_day(date, uuid, jsonb, boolean, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_highlightly_day(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_highlightly_request(date, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.block_highlightly_requests(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_highlightly_day(date, uuid, jsonb, boolean, boolean, text) TO service_role;
