import { APP_CONFIG } from "./config.js";

const SUPABASE_FUNCTIONS_URL = `${APP_CONFIG.supabaseUrl}/functions/v1/football-feed`;

async function fetchApiFootball(mode) {
  const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?mode=${encodeURIComponent(mode)}`, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    }
  });
  if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
  const payload = await response.json();
  if ((Array.isArray(payload.errors) && payload.errors.length) ||
      (payload.errors && typeof payload.errors === "object" && Object.keys(payload.errors).length)) {
    throw new Error("API-Football reported a provider error");
  }
  if (!Array.isArray(payload.response)) throw new Error("API-Football returned an invalid response");
  return payload.response;
}

export async function fetchSportApiLeagues() {
  const response = await fetch(`${APP_CONFIG.supabaseUrl}/functions/v1/sportapi-feed?mode=leagues`, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    }
  });
  const payload = await response.json();
  if (!response.ok || !Array.isArray(payload.leagues)) {
    throw new Error(payload.error || `SportAPI HTTP ${response.status}`);
  }
  if (!payload.leagues.length) throw new Error("SportAPI returned no leagues");
  return payload;
}

export function normalizeLeagueDirectory(leagues) {
  const unique = new Map();
  for (const league of leagues) {
    if (typeof league?.name !== "string" || !league.name.trim() ||
        typeof league?.country !== "string" || !league.country.trim()) continue;
    const name = league.name.trim();
    const country = league.country.trim();
    const key = `${country.toLocaleLowerCase("en")}\u0000${name.toLocaleLowerCase("en")}`;
    if (!unique.has(key)) unique.set(key, { country, name });
  }
  return [...unique.values()].sort((a, b) =>
    a.country.localeCompare(b.country) || a.name.localeCompare(b.name)
  );
}

export async function fetchLeagueDirectory() {
  try {
    const result = await fetchSportApiLeagues();
    const leagues = normalizeLeagueDirectory(result.leagues);
    if (!leagues.length) throw new Error("SportAPI returned no usable leagues");
    return {
      leagues,
      source: "SportAPI",
      note: result.warning || "Data provided by SportAPI; coverage may vary."
    };
  } catch (sportApiError) {
    try {
      const rows = await fetchApiFootball("leagues");
      const leagues = normalizeLeagueDirectory(rows.map((row) => ({
        name: row.league?.name,
        country: row.country?.name || "International"
      })));
      if (!leagues.length) throw new Error("API-Football returned no usable leagues");
      return {
        leagues,
        source: "API-Football",
        note: `SportAPI unavailable: ${sportApiError.message}. Data provided by API-Football; coverage may vary.`
      };
    } catch (apiFootballError) {
      throw new Error(`SportAPI: ${sportApiError.message}; API-Football: ${apiFootballError.message}`);
    }
  }
}

export async function fetchApiFootballCountries() {
  const rows = await fetchApiFootball("countries");
  const names = rows.map((row) => row.name).filter((name) => typeof name === "string" && name.trim());
  if (!names.length) throw new Error("API-Football returned no countries");
  return names;
}
