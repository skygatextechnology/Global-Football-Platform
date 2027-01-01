type CacheRow<T> = {
  payload: T;
  fetched_at: string;
};

export type ProviderDataResult<T> = {
  payload: T;
  cacheState: "hit" | "saved" | "stale";
  fetchedAt: string;
};

export async function storeProviderData<T>(
  supabaseUrl: string,
  serviceKey: string,
  provider: string,
  cacheKey: string,
  payload: T
) {
  const query = new URLSearchParams({ on_conflict: "provider,cache_key" });
  const response = await fetch(
    `${supabaseUrl.replace(/\/$/, "")}/rest/v1/provider_data_cache?${query}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify([{
        provider,
        cache_key: cacheKey,
        payload,
        fetched_at: new Date().toISOString()
      }])
    }
  );
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Provider cache write failed (${response.status}): ${details.slice(0, 300)}`);
  }
}

export async function getOrFetchProviderData<T>(
  supabaseUrl: string,
  serviceKey: string,
  provider: string,
  cacheKey: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  beforeFetch?: () => Promise<void>
): Promise<ProviderDataResult<T>> {
  const baseUrl = supabaseUrl.replace(/\/$/, "");
  const query = new URLSearchParams({
    select: "payload,fetched_at",
    provider: `eq.${provider}`,
    cache_key: `eq.${cacheKey}`,
    limit: "1"
  });
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };
  const cacheResponse = await fetch(`${baseUrl}/rest/v1/provider_data_cache?${query}`, { headers });
  if (!cacheResponse.ok) {
    const details = await cacheResponse.text();
    throw new Error(`Provider cache read failed (${cacheResponse.status}): ${details.slice(0, 300)}`);
  }
  const rows = await cacheResponse.json() as CacheRow<T>[];
  const cached = rows[0];
  if (cached && Date.now() - Date.parse(cached.fetched_at) < ttlMs) {
    return { payload: cached.payload, cacheState: "hit", fetchedAt: cached.fetched_at };
  }

  try {
    if (beforeFetch) await beforeFetch();
    const payload = await fetcher();
    const fetchedAt = new Date().toISOString();
    await storeProviderData(supabaseUrl, serviceKey, provider, cacheKey, payload);
    return { payload, cacheState: "saved", fetchedAt };
  } catch (error) {
    if (cached) {
      console.warn(`Using stale ${provider} cache for ${cacheKey}: ${
        error instanceof Error ? error.message : "provider refresh failed"
      }`);
      return { payload: cached.payload, cacheState: "stale", fetchedAt: cached.fetched_at };
    }
    throw error;
  }
}
