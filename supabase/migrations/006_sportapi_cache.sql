CREATE TABLE public.sportapi_days (
  match_date date PRIMARY KEY,
  matches jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz,
  next_refresh_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz
);

CREATE TABLE public.sportapi_usage (
  usage_date date PRIMARY KEY,
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0)
);

ALTER TABLE public.sportapi_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sportapi_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sportapi_days, public.sportapi_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sportapi_days, public.sportapi_usage TO service_role;

CREATE FUNCTION public.claim_sportapi_day(p_date date)
RETURNS TABLE (action text, token uuid, matches jsonb, updated_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  today date := (now() AT TIME ZONE 'UTC')::date;
  entry public.sportapi_days%ROWTYPE;
  daily_calls integer;
  monthly_calls bigint;
  new_token uuid;
BEGIN
  IF p_date < today - 10 OR p_date > today THEN
    RAISE EXCEPTION 'Date outside supported range';
  END IF;
  INSERT INTO public.sportapi_days(match_date) VALUES (p_date) ON CONFLICT DO NOTHING;
  SELECT * INTO entry FROM public.sportapi_days WHERE match_date = p_date FOR UPDATE;
  IF entry.next_refresh_at > now() OR entry.lease_until > now() THEN
    RETURN QUERY SELECT 'cached'::text, NULL::uuid, entry.matches, entry.updated_at;
    RETURN;
  END IF;

  -- Serialize all dates against one monthly budget before reserving a request.
  PERFORM pg_advisory_xact_lock(740613);
  INSERT INTO public.sportapi_usage(usage_date) VALUES (today) ON CONFLICT DO NOTHING;
  SELECT calls INTO daily_calls FROM public.sportapi_usage WHERE usage_date = today FOR UPDATE;
  SELECT COALESCE(sum(calls), 0) INTO monthly_calls FROM public.sportapi_usage
    WHERE usage_date >= date_trunc('month', today::timestamp)::date AND usage_date <= today;
  IF daily_calls >= 200 OR monthly_calls >= 6000 THEN
    RETURN QUERY SELECT 'budget'::text, NULL::uuid, entry.matches, entry.updated_at;
    RETURN;
  END IF;
  UPDATE public.sportapi_usage SET calls = calls + 1 WHERE usage_date = today;
  new_token := gen_random_uuid();
  UPDATE public.sportapi_days
    SET lease_token = new_token, lease_until = now() + interval '2 minutes'
    WHERE match_date = p_date;
  RETURN QUERY SELECT 'fetch'::text, new_token, entry.matches, entry.updated_at;
END;
$$;

CREATE FUNCTION public.finish_sportapi_day(p_date date, p_token uuid, p_matches jsonb, p_success boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  changed integer;
BEGIN
  IF p_success AND jsonb_typeof(p_matches) <> 'array' THEN
    RAISE EXCEPTION 'Matches must be an array';
  END IF;
  UPDATE public.sportapi_days
  SET matches = CASE WHEN p_success THEN p_matches || COALESCE((
        SELECT jsonb_agg(old_match)
        FROM jsonb_array_elements(matches) AS old_match
        WHERE old_match->>'status' = 'finished'
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_matches) AS new_match
            WHERE new_match->>'id' = old_match->>'id'
          )
      ), '[]'::jsonb) ELSE matches END,
      updated_at = CASE WHEN p_success THEN now() ELSE updated_at END,
      next_refresh_at = now() + CASE
        WHEN NOT p_success THEN interval '1 hour'
        WHEN p_date = (now() AT TIME ZONE 'UTC')::date THEN interval '10 minutes'
        ELSE interval '24 hours'
      END,
      lease_token = NULL, lease_until = NULL
  WHERE match_date = p_date AND lease_token = p_token;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_sportapi_day(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_sportapi_day(date, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_sportapi_day(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_sportapi_day(date, uuid, jsonb, boolean) TO service_role;

CREATE FUNCTION public.sportapi_history(p_start date, p_end date, p_country text, p_competition text, p_team text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(jsonb_agg(result.match ORDER BY result.match->>'matchDate' DESC), '[]'::jsonb)
  FROM (
    SELECT match
    FROM public.sportapi_days AS d
    CROSS JOIN LATERAL jsonb_array_elements(d.matches) AS match
    WHERE d.match_date BETWEEN p_start - 1 AND p_end + 1
      AND match->>'matchDate' BETWEEN p_start::text AND p_end::text
      AND match->>'status' = 'finished'
      AND (COALESCE(p_country, '') = '' OR strpos(lower(match->>'country'), lower(p_country)) > 0)
      AND (COALESCE(p_competition, '') = '' OR strpos(lower(match->>'competition'), lower(p_competition)) > 0)
      AND (COALESCE(p_team, '') = '' OR strpos(lower(match->>'home'), lower(p_team)) > 0
        OR strpos(lower(match->>'away'), lower(p_team)) > 0)
    ORDER BY match->>'matchDate' DESC
    LIMIT 5001
  ) AS result;
$$;
REVOKE ALL ON FUNCTION public.sportapi_history(date, date, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sportapi_history(date, date, text, text, text) TO service_role;

SELECT cron.schedule(
  'sportapi-daily-archive',
  '37 2 * * *',
  $cron$
    SELECT net.http_get(
      url := 'https://nwxqwsoquzwybtkuyhjz.supabase.co/functions/v1/sportapi-feed',
      headers := jsonb_build_object(
        'Authorization', 'Bearer sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr',
        'apikey', 'sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr'
      )
    );
  $cron$
);
