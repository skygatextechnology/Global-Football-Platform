import { getOrFetchProviderData } from "../_shared/provider-data-cache.ts";

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Expose-Headers": "X-Provider-Data-Cache",
  "Vary": "Origin"
};
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SPORT_SCORE_URL = "https://sportscore.com/api/v1";
const ESPN_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const OPEN_LIGA_URL = "https://api.openligadb.de";
const SPORTMONKS_URL = "https://api.sportmonks.com/v3/football";
const SPORTMONKS_MAX_PAGES = 20;

function isAllowedOrigin(origin: string | null) {
  if (origin === "https://skygatextechnology.github.io") return true;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return url.origin === origin && url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

function json(data: unknown, status = 200, origin: string | null = null, cacheState?: string) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors,
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...(cacheState ? { "X-Provider-Data-Cache": cacheState } : {})
    }
  });
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function isValidEspnDate(value: string) {
  if (!/^\d{6}(?:\d{2})?$/.test(value)) return false;
  const month = Number(value.slice(4, 6));
  if (month < 1 || month > 12) return false;
  if (value.length === 6) return true;
  const date = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
  return isValidDate(date);
}

async function fetchJson(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Provider HTTP ${response.status}`);
  return await response.json();
}

async function fetchSportmonksPages(url: URL) {
  const token = Deno.env.get("SPORTMONKS_API_TOKEN");
  if (!token) throw new Error("Sportmonks API token is not configured");

  const matches = [];
  let cursor = "";
  for (let page = 0; page < SPORTMONKS_MAX_PAGES; page += 1) {
    const pageUrl = new URL(url);
    if (cursor) pageUrl.searchParams.set("cursor", cursor);
    const response = await fetch(pageUrl, {
      headers: { Authorization: token },
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`Sportmonks HTTP ${response.status}`);

    const payload = await response.json();
    if (!Array.isArray(payload?.data)) throw new Error("Sportmonks returned an invalid fixture list");
    matches.push(...payload.data);
    if (payload.pagination?.has_more !== true) return { ...payload, data: matches };
    if (typeof payload.pagination.next_cursor !== "string" || !payload.pagination.next_cursor) {
      throw new Error("Sportmonks returned an invalid pagination cursor");
    }
    cursor = payload.pagination.next_cursor;
  }
  throw new Error(`Sportmonks fixture response exceeded the ${SPORTMONKS_MAX_PAGES}-page limit`);
}

async function reserveProviderRequest(provider: string) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/claim_provider_data_request`, {
    method: "POST",
    headers: {
      apikey: serviceKey!,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ p_provider: provider })
  });
  if (!response.ok) throw new Error(`Provider request budget check failed (HTTP ${response.status})`);
  if (await response.json() !== true) throw new Error(`${provider} daily request budget reached`);
}

function validatePayload(provider: string, resource: string, payload: any) {
  if (provider === "sportscore") {
    const valid = resource === "search" ? Array.isArray(payload?.teams)
      : resource === "team" ? payload?.team && Array.isArray(payload.matches) && Array.isArray(payload.squad)
        : resource === "match" ? Boolean(payload?.match)
          : Array.isArray(payload?.matches);
    if (!valid) throw new Error("SportScore returned an invalid response");
  } else if (provider === "openligadb" && !Array.isArray(payload)) {
    throw new Error("OpenLigaDB returned an invalid response");
  } else if (provider === "espn" && resource === "scoreboard" && !Array.isArray(payload?.events)) {
    throw new Error("ESPN returned an invalid scoreboard");
  } else if (provider === "espn" && resource === "summary" && (!payload || typeof payload !== "object")) {
    throw new Error("ESPN returned invalid match details");
  } else if (provider === "sportmonks" && !Array.isArray(payload?.data)) {
    throw new Error("Sportmonks returned an invalid fixture list");
  }
}

async function loadProviderData(params: URLSearchParams) {
  const provider = params.get("provider") || "";
  const resource = params.get("resource") || "";
  let url: URL;
  let cacheKey: string;
  let ttlMs: number;

  if (provider === "sportscore") {
    if (resource === "fixtures") {
      const date = params.get("date") || "";
      if (!isValidDate(date)) throw new Error("Invalid fixture date");
      url = new URL(`${SPORT_SCORE_URL}/fixtures/`);
      url.search = new URLSearchParams({ sport: "football", date, limit: "200" }).toString();
      const today = new Date().toISOString().slice(0, 10);
      ttlMs = date === today ? 60_000 : 30 * 60_000;
      cacheKey = `fixtures:${date}`;
    } else if (resource === "live") {
      url = new URL(`${SPORT_SCORE_URL}/football/live/`);
      ttlMs = 60_000;
      cacheKey = "live";
    } else if (resource === "match") {
      const id = params.get("id") || "";
      if (!/^[a-z0-9]+$/i.test(id)) throw new Error("Invalid match ID");
      url = new URL(`${SPORT_SCORE_URL}/match/`);
      url.search = new URLSearchParams({ sport: "football", id }).toString();
      ttlMs = 60_000;
      cacheKey = `match:${id}`;
    } else if (resource === "search") {
      const query = (params.get("q") || "").trim();
      if (query.length < 2 || query.length > 100) throw new Error("Invalid team search");
      url = new URL(`${SPORT_SCORE_URL}/search/`);
      url.search = new URLSearchParams({ sport: "football", q: query }).toString();
      ttlMs = 5 * 60_000;
      cacheKey = `search:${query.toLocaleLowerCase("en")}`;
    } else if (resource === "team") {
      const slug = params.get("slug") || "";
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) throw new Error("Invalid team slug");
      url = new URL(`${SPORT_SCORE_URL}/team/`);
      url.search = new URLSearchParams({ sport: "football", slug, limit: "50" }).toString();
      ttlMs = 60_000;
      cacheKey = `team:${slug}`;
    } else {
      throw new Error("Unsupported SportScore resource");
    }
  } else if (provider === "openligadb") {
    const season = Number(params.get("season"));
    const shortcut = params.get("shortcut") || "";
    if (!Number.isInteger(season) || season < 2000 || season > 2100 ||
        !["pl", "bl1", "ucl", "ere"].includes(shortcut)) {
      throw new Error("Invalid OpenLigaDB competition or season");
    }
    if (resource === "standings") {
      url = new URL(`${OPEN_LIGA_URL}/getbltable/${encodeURIComponent(shortcut)}/${season}`);
      ttlMs = 60_000;
      cacheKey = `standings:${shortcut}:${season}`;
    } else if (resource === "matches" && shortcut === "bl1") {
      url = new URL(`${OPEN_LIGA_URL}/getmatchdata/${encodeURIComponent(shortcut)}/${season}`);
      const currentDate = new Date();
      const currentSeason = currentDate.getUTCMonth() >= 7
        ? currentDate.getUTCFullYear()
        : currentDate.getUTCFullYear() - 1;
      ttlMs = season === currentSeason ? 60_000 : 24 * 60 * 60_000;
      cacheKey = `matches:${shortcut}:${season}`;
    } else {
      throw new Error("Unsupported OpenLigaDB resource");
    }
  } else if (provider === "espn") {
    const league = params.get("league") || "";
    if (!/^[a-z0-9.]{1,40}$/i.test(league)) throw new Error("Invalid ESPN league");
    if (resource === "scoreboard") {
      const date = params.get("date") || "";
      if (!isValidEspnDate(date)) throw new Error("Invalid ESPN scoreboard date");
      url = new URL(`${ESPN_URL}/${encodeURIComponent(league)}/scoreboard`);
      url.search = new URLSearchParams({ dates: date, limit: "1000" }).toString();
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const compareToday = date.length === 6 ? today.slice(0, 6) : today;
      ttlMs = date < compareToday ? 24 * 60 * 60_000
        : date.length === 8 && date === today ? 5 * 60_000 : 30 * 60_000;
      cacheKey = `scoreboard:${league}:${date}`;
    } else if (resource === "summary") {
      const event = params.get("event") || "";
      if (!/^\d{1,20}$/.test(event)) throw new Error("Invalid ESPN event ID");
      url = new URL(`${ESPN_URL}/${encodeURIComponent(league)}/summary`);
      url.search = new URLSearchParams({ event }).toString();
      ttlMs = 5 * 60_000;
      cacheKey = `summary:${league}:${event}`;
    } else {
      throw new Error("Unsupported ESPN resource");
    }
  } else if (provider === "sportmonks") {
    if (resource === "live") {
      url = new URL(`${SPORTMONKS_URL}/livescores/inplay`);
      ttlMs = 20_000;
      cacheKey = "live";
    } else if (resource === "fixtures") {
      const date = params.get("date") || "";
      if (date && !isValidDate(date)) throw new Error("Invalid Sportmonks fixture date");

      if (date) {
        url = new URL(`${SPORTMONKS_URL}/fixtures/date/${date}`);
        cacheKey = `fixtures:${date}`;
        const today = new Date().toISOString().slice(0, 10);
        ttlMs = date === today ? 60_000 : date < today ? 5 * 60_000 : 10 * 60_000;
      } else {
        const start = new Date();
        start.setUTCDate(start.getUTCDate() - 10);
        const end = new Date();
        end.setUTCDate(end.getUTCDate() + 14);
        const startDate = start.toISOString().slice(0, 10);
        const endDate = end.toISOString().slice(0, 10);
        url = new URL(`${SPORTMONKS_URL}/fixtures/between/${startDate}/${endDate}`);
        cacheKey = `fixtures:${startDate}:${endDate}`;
        ttlMs = 60_000;
      }
    } else {
      throw new Error("Unsupported Sportmonks resource");
    }
    url.searchParams.set("include", "participants;scores;state;league;periods");
    url.searchParams.set("per_page", "50");
  } else {
    throw new Error("Unsupported provider");
  }

  const result = await getOrFetchProviderData(
    supabaseUrl!,
    serviceKey!,
    provider,
    cacheKey,
    ttlMs,
    async () => {
      const payload = provider === "sportmonks"
        ? await fetchSportmonksPages(url)
        : await fetchJson(url.toString());
      validatePayload(provider, resource, payload);
      return payload;
    },
    provider === "sportscore" ? () => reserveProviderRequest(provider) : undefined
  );
  return result;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) return json({ error: "Origin is not allowed" }, 403);
  const respond = (data: unknown, status = 200, cacheState?: string) => json(data, status, origin, cacheState);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Origin": origin || "*" } });
  }
  if (request.method !== "GET") return respond({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceKey) return respond({ error: "Provider cache configuration is incomplete" }, 503);

  try {
    const result = await loadProviderData(new URL(request.url).searchParams);
    return respond(result.payload, 200, result.cacheState);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Provider data request failed";
    console.error(message);
    return respond({ error: message }, 502);
  }
});
