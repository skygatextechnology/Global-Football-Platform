CREATE TABLE public.sportapi_league_catalog (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  leagues jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz,
  next_refresh_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz
);

ALTER TABLE public.sportapi_league_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sportapi_league_catalog FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sportapi_league_catalog TO service_role;

CREATE FUNCTION public.claim_sportapi_leagues()
RETURNS TABLE (action text, token uuid, leagues jsonb, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  entry public.sportapi_league_catalog%ROWTYPE;
  daily_calls integer;
  monthly_calls bigint;
  new_token uuid;
BEGIN
  INSERT INTO public.sportapi_league_catalog(id) VALUES (true) ON CONFLICT DO NOTHING;
  SELECT * INTO entry FROM public.sportapi_league_catalog WHERE id = true FOR UPDATE;
  IF entry.next_refresh_at > now() OR entry.lease_until > now() THEN
    RETURN QUERY SELECT 'cached'::text, NULL::uuid, entry.leagues, entry.updated_at;
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(740613);
  INSERT INTO public.sportapi_usage(usage_date) VALUES (today) ON CONFLICT DO NOTHING;
  SELECT calls INTO daily_calls FROM public.sportapi_usage WHERE usage_date = today FOR UPDATE;
  SELECT COALESCE(sum(calls), 0) INTO monthly_calls FROM public.sportapi_usage
    WHERE usage_date >= date_trunc('month', today::timestamp)::date AND usage_date <= today;
  IF daily_calls >= 200 OR monthly_calls >= 6000 THEN
    RETURN QUERY SELECT 'budget'::text, NULL::uuid, entry.leagues, entry.updated_at;
    RETURN;
  END IF;
  UPDATE public.sportapi_usage SET calls = calls + 1 WHERE usage_date = today;
  new_token := gen_random_uuid();
  UPDATE public.sportapi_league_catalog
    SET lease_token = new_token, lease_until = now() + interval '2 minutes'
    WHERE id = true;
  RETURN QUERY SELECT 'fetch'::text, new_token, entry.leagues, entry.updated_at;
END;
$$;

CREATE FUNCTION public.finish_sportapi_leagues(p_token uuid, p_leagues jsonb, p_success boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  changed integer;
BEGIN
  IF p_success AND jsonb_typeof(p_leagues) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Leagues must be an array';
  END IF;
  UPDATE public.sportapi_league_catalog
  SET leagues = CASE WHEN p_success THEN p_leagues ELSE leagues END,
      updated_at = CASE WHEN p_success THEN now() ELSE updated_at END,
      next_refresh_at = now() + CASE WHEN p_success THEN interval '24 hours' ELSE interval '1 hour' END,
      lease_token = NULL, lease_until = NULL
  WHERE id = true AND lease_token = p_token;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_sportapi_leagues() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_sportapi_leagues(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_sportapi_leagues() TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_sportapi_leagues(uuid, jsonb, boolean) TO service_role;
