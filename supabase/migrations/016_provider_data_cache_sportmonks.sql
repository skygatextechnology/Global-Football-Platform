ALTER TABLE public.provider_data_cache
  DROP CONSTRAINT IF EXISTS provider_data_cache_provider_check;

ALTER TABLE public.provider_data_cache
  ADD CONSTRAINT provider_data_cache_provider_check
  CHECK (provider IN (
    'api-football', 'football-data.org', 'football-data.co.uk',
    'sportscore', 'openligadb', 'espn', 'open-data', 'sportmonks'
  ));
