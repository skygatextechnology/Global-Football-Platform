CREATE TABLE public.provider_data_cache (
  provider TEXT NOT NULL CHECK (provider IN (
    'api-football', 'football-data.org', 'football-data.co.uk',
    'sportscore', 'openligadb', 'espn', 'open-data'
  )),
  cache_key TEXT NOT NULL CHECK (length(cache_key) BETWEEN 1 AND 500),
  payload JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider, cache_key)
);

CREATE INDEX idx_provider_data_cache_fetched_at
  ON public.provider_data_cache (fetched_at DESC);

ALTER TABLE public.provider_data_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.provider_data_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.provider_data_cache TO service_role;

CREATE TABLE public.provider_data_usage (
  provider TEXT NOT NULL CHECK (provider = 'sportscore'),
  usage_date DATE NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
  PRIMARY KEY (provider, usage_date)
);

ALTER TABLE public.provider_data_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.provider_data_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.provider_data_usage TO service_role;

CREATE FUNCTION public.claim_provider_data_request(p_provider TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_reserved INTEGER;
BEGIN
  IF p_provider IS DISTINCT FROM 'sportscore' THEN
    RAISE EXCEPTION 'Unsupported provider request budget';
  END IF;
  INSERT INTO public.provider_data_usage (provider, usage_date)
  VALUES (p_provider, v_today)
  ON CONFLICT (provider, usage_date) DO NOTHING;
  UPDATE public.provider_data_usage
  SET requests = requests + 1
  WHERE provider = p_provider AND usage_date = v_today AND requests < 9000
  RETURNING requests INTO v_reserved;
  RETURN v_reserved IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_provider_data_request(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_provider_data_request(TEXT) TO service_role;
