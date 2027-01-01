import { APP_CONFIG } from "./config.js";

export async function fetchProviderData(parameters, options = {}) {
  const url = new URL(`${APP_CONFIG.supabaseUrl}/functions/v1/provider-data-feed`);
  for (const [key, value] of Object.entries(parameters)) {
    url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    },
    credentials: "omit",
    signal: options.signal
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("Provider data feed returned invalid JSON");
  }
  if (!response.ok) throw new Error(payload.error || `Provider data feed HTTP ${response.status}`);
  if (payload === null) throw new Error("Provider data feed returned an empty response");
  if (response.headers?.get?.("X-Provider-Data-Cache") === "stale") {
    console.warn("Using previously stored provider data because the latest refresh failed.");
  }
  return payload;
}
