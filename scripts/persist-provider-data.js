export async function persistProviderData({ provider, cacheKey, payload }) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error("SUPABASE_URL (or PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required to persist provider data.");
  }

  const query = new URLSearchParams({ on_conflict: "provider,cache_key" });
  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/provider_data_cache?${query}`, {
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
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Supabase provider data write failed (${response.status}): ${details.slice(0, 300)}`);
  }
}
