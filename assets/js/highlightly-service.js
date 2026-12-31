import { APP_CONFIG } from "./config.js";
import { dedupedFetch } from "./cache-service.js";

export async function fetchHighlightlyMatches(date = "") {
  const result = await dedupedFetch(`highlightly_matches_${date || "dashboard"}`, async () => {
    const url = new URL(`${APP_CONFIG.supabaseUrl}/functions/v1/highlightly-feed`);
    if (date) url.searchParams.set("date", date);
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
        apikey: APP_CONFIG.supabaseAnonKey
      },
      signal: AbortSignal.timeout(60000)
    });
    const payload = await response.json();
    if (!response.ok || !Array.isArray(payload.matches) || !Array.isArray(payload.warnings) ||
        typeof payload.truncated !== "boolean") {
      throw new Error(payload.error || `Highlightly feed HTTP ${response.status}`);
    }
    return payload;
  }, 10 * 60 * 1000);
  return {
    matches: result.data.matches,
    errors: result.data.warnings.length > 0 || result.stale,
    truncated: result.data.truncated
  };
}
