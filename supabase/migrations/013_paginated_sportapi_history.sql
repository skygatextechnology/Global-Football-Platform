DROP FUNCTION public.sportapi_history(date, date, text, text, text);

CREATE FUNCTION public.sportapi_history(
  p_start date,
  p_end date,
  p_country text,
  p_competition text,
  p_team text,
  p_offset integer
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT COALESCE(jsonb_agg(result.match ORDER BY result.match->>'matchDate' DESC, result.match->>'id' DESC), '[]'::jsonb)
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
    ORDER BY match->>'matchDate' DESC, match->>'id' DESC
    LIMIT 1000 OFFSET GREATEST(p_offset, 0)
  ) AS result;
$$;

REVOKE ALL ON FUNCTION public.sportapi_history(date, date, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sportapi_history(date, date, text, text, text, integer) TO service_role;
