import { getOrFetchProviderData, storeProviderData } from "../_shared/provider-data-cache.ts";

type DenoRuntime = {
  serve(handler: (request: Request) => Response | Promise<Response>): void;
  env: {
    get(name: string): string | undefined;
  };
};

const deno = (globalThis as typeof globalThis & { Deno: DenoRuntime }).Deno;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "X-Provider-Data-Cache"
};

const HISTORY_CACHE_TTL_MS = 60 * 60 * 1000;
const HISTORY_CACHE_MAX_ENTRIES = 100;
const historyCache = new Map<string, { expiresAt: number; payload: unknown }>();
const HISTORY_SYNC_DAILY_LIMIT = 24;
const FINISHED_STATUSES = new Set(["FT", "AET", "PEN", "AWD", "WO"]);
const supabaseUrl = deno.env.get("SUPABASE_URL");
const serviceKey = deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders }
  });
}

type HistorySyncJob = {
  claimed_id: number;
  claimed_type: "seed" | "fixtures";
  claimed_season: number;
  claimed_league_id: number;
  claimed_page: number;
  claimed_country: string | null;
  claimed_competition: string | null;
  claimed_attempts: number;
};

function hasProviderErrors(errors: unknown) {
  if (Array.isArray(errors)) return errors.length > 0;
  return Boolean(errors && typeof errors === "object" && Object.keys(errors).length > 0);
}

function normalizeLeagueName(name: string) {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
}

async function loadApiFootballStandings(
  apiKey: string,
  country: string,
  competition: string,
  season: number
) {
  const regionNames = new Set([
    "africa", "asia", "caf", "concacaf", "conmebol", "europe", "international",
    "ofc", "south america", "north america", "uefa", "world"
  ]);
  const countryFilter = regionNames.has(country.toLowerCase()) ? "" : country;
  const searchParams = new URLSearchParams({ search: competition, season: String(season) });
  if (countryFilter) searchParams.set("country", countryFilter);

  const searchCacheKey = `standings-leagues:${season}:${countryFilter.toLowerCase()}:${normalizeLeagueName(competition)}`;
  const leagueResult = await getOrFetchProviderData(
    supabaseUrl!,
    serviceKey!,
    "api-football",
    searchCacheKey,
    24 * 60 * 60 * 1000,
    async () => {
      const response = await fetch(
        `https://v3.football.api-sports.io/leagues?${searchParams.toString()}`,
        { headers: { "x-apisports-key": apiKey } }
      );
      if (!response.ok) throw new Error(`API-Football leagues HTTP ${response.status}`);
      const payload = await response.json();
      if (hasProviderErrors(payload.errors) || !Array.isArray(payload.response)) {
        throw new Error("API-Football rejected the standings league search");
      }
      return payload;
    }
  );
  const candidates = leagueResult.payload.response.filter((item: any) =>
    Number.isInteger(item.league?.id) &&
    typeof item.league?.name === "string" &&
    item.seasons?.some((entry: any) => Number(entry.year) === season)
  );
  const exact = candidates.filter((item: any) =>
    normalizeLeagueName(item.league.name) === normalizeLeagueName(competition)
  );
  const matching = exact.length === 1 ? exact
    : exact.length > 1 ? exact
      : candidates.length === 1 ? candidates : [];
  if (matching.length === 0) {
    if (candidates.length > 1) {
      throw new Error(`API-Football found multiple leagues for "${competition}" in ${country}.`);
    }
    return { response: [] };
  }

  const leagueId = matching[0].league.id;
  const standingsParams = new URLSearchParams({ league: String(leagueId), season: String(season) });
  const standingsResult = await getOrFetchProviderData(
    supabaseUrl!,
    serviceKey!,
    "api-football",
    `standings:${leagueId}:${season}`,
    30 * 60 * 1000,
    async () => {
      const response = await fetch(
        `https://v3.football.api-sports.io/standings?${standingsParams.toString()}`,
        { headers: { "x-apisports-key": apiKey } }
      );
      if (!response.ok) throw new Error(`API-Football standings HTTP ${response.status}`);
      const payload = await response.json();
      if (hasProviderErrors(payload.errors) || !Array.isArray(payload.response)) {
        throw new Error("API-Football rejected the standings request");
      }
      return payload;
    }
  );
  return standingsResult.payload;
}

function isProviderQuotaError(payload: any) {
  return /request.?limit|daily.?limit|quota.{0,20}(exceed|limit)|reached.{0,20}limit/i.test(
    JSON.stringify(payload?.errors || payload)
  );
}

async function serviceRequest(
  supabaseUrl: string,
  serviceKey: string,
  path: string,
  init: RequestInit = {}
) {
  const headers = new Headers(init.headers);
  headers.set("apikey", serviceKey);
  headers.set("Authorization", `Bearer ${serviceKey}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers
  });
  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Supabase request failed (${response.status}): ${details.slice(0, 500)}`);
  }
  return response;
}

async function updateHistoryJob(
  supabaseUrl: string,
  serviceKey: string,
  jobId: number,
  status: "pending" | "completed" | "failed",
  error?: string,
  availableAt?: string
) {
  const now = new Date().toISOString();
  const body: Record<string, unknown> = {
    status,
    last_error: error || null,
    updated_at: now,
    completed_at: status === "completed" ? now : null
  };
  if (availableAt) body.available_at = availableAt;
  await serviceRequest(
    supabaseUrl,
    serviceKey,
    `api_football_history_queue?id=eq.${jobId}`,
    { method: "PATCH", body: JSON.stringify(body), headers: { Prefer: "return=minimal" } }
  );
}

async function enqueueHistoryJobs(
  supabaseUrl: string,
  serviceKey: string,
  jobs: Record<string, unknown>[]
) {
  for (let offset = 0; offset < jobs.length; offset += 250) {
    const batch = jobs.slice(offset, offset + 250);
    await serviceRequest(
      supabaseUrl,
      serviceKey,
      "api_football_history_queue?on_conflict=job_type,season,league_id,page",
      {
        method: "POST",
        body: JSON.stringify(batch),
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }
      }
    );
  }
}

async function retryHistoryJob(
  supabaseUrl: string,
  serviceKey: string,
  job: HistorySyncJob,
  error: string,
  retryAt: Date
) {
  const status = job.claimed_attempts >= 5 ? "failed" : "pending";
  await updateHistoryJob(
    supabaseUrl,
    serviceKey,
    job.claimed_id,
    status,
    error,
    status === "pending" ? retryAt.toISOString() : undefined
  );
  return status;
}

async function processHistorySync(apiKey: string) {
  const supabaseUrl = deno.env.get("SUPABASE_URL");
  const serviceKey = deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Supabase service credentials are not configured for the history collector." }, 503);
  }

  let claimResponse: Response;
  try {
    claimResponse = await serviceRequest(
      supabaseUrl,
      serviceKey,
      "rpc/claim_api_football_history_job",
      { method: "POST", body: JSON.stringify({ p_daily_limit: HISTORY_SYNC_DAILY_LIMIT }) }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown database error";
    return json({ error: `Unable to claim history work: ${message}` }, 502);
  }

  const claimed = await claimResponse.json();
  if (!Array.isArray(claimed)) {
    return json({ error: "History queue returned an invalid claim response." }, 502);
  }
  if (claimed.length === 0) {
    return json({ status: "idle", message: "No queued work or today's provider-call budget is exhausted." });
  }

  const job = claimed[0] as HistorySyncJob;
  const providerParams = new URLSearchParams({
    season: String(job.claimed_season),
    page: String(job.claimed_page)
  });
  if (job.claimed_type === "fixtures") {
    providerParams.set("league", String(job.claimed_league_id));
  }
  const providerEndpoint = job.claimed_type === "seed"
    ? `https://v3.football.api-sports.io/leagues?${providerParams.toString()}`
    : `https://v3.football.api-sports.io/fixtures?${providerParams.toString()}`;

  let providerResponse: Response;
  try {
    providerResponse = await fetch(providerEndpoint, { headers: { "x-apisports-key": apiKey } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "network request failed";
    const status = await retryHistoryJob(
      supabaseUrl,
      serviceKey,
      job,
      message,
      new Date(Date.now() + 6 * 60 * 60 * 1000)
    );
    return json({ status, error: `API-Football request failed: ${message}` }, 502);
  }

  if (!providerResponse.ok) {
    const message = `API-Football HTTP ${providerResponse.status}`;
    const status = await retryHistoryJob(
      supabaseUrl,
      serviceKey,
      job,
      message,
      new Date(Date.now() + 6 * 60 * 60 * 1000)
    );
    return json({ status, error: message }, 502);
  }

  const payload = await providerResponse.json();
  if (hasProviderErrors(payload.errors)) {
    const message = JSON.stringify(payload.errors);
    if (isProviderQuotaError(payload)) {
      const utcDate = new Date().toISOString().slice(0, 10);
      await serviceRequest(
        supabaseUrl,
        serviceKey,
        `api_football_history_sync_state?sync_date=eq.${utcDate}`,
        {
          method: "PATCH",
          body: JSON.stringify({ calls_used: HISTORY_SYNC_DAILY_LIMIT, updated_at: new Date().toISOString() }),
          headers: { Prefer: "return=minimal" }
        }
      );
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      tomorrow.setUTCHours(0, 0, 0, 0);
      await updateHistoryJob(supabaseUrl, serviceKey, job.claimed_id, "pending", message, tomorrow.toISOString());
      return json({ status: "paused", error: `API-Football quota exhausted: ${message}` }, 429);
    }

    await updateHistoryJob(supabaseUrl, serviceKey, job.claimed_id, "failed", message);
    return json({ status: "failed", error: `API-Football rejected this history request: ${message}` }, 502);
  }

  try {
    await storeProviderData(
      supabaseUrl,
      serviceKey,
      "api-football",
      `history-sync:${job.claimed_type}:${job.claimed_season}:${job.claimed_league_id}:${job.claimed_page}`,
      payload
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to cache API-Football history response";
    const status = await retryHistoryJob(
      supabaseUrl,
      serviceKey,
      job,
      message,
      new Date(Date.now() + 6 * 60 * 60 * 1000)
    );
    return json({ status, error: message }, 502);
  }

  const responseRows = Array.isArray(payload.response) ? payload.response : [];
  const totalPages = Math.max(1, Number(payload.paging?.total) || 1);
  if (job.claimed_type === "seed") {
    const fixtureJobs = responseRows.flatMap((item: any) => {
      const leagueId = Number(item.league?.id);
      const seasonAvailable = item.seasons?.some((season: any) => Number(season.year) === job.claimed_season);
      if (!Number.isInteger(leagueId) || leagueId <= 0 || !seasonAvailable) return [];
      return [{
        job_type: "fixtures",
        season: job.claimed_season,
        league_id: leagueId,
        page: 1,
        country: item.country?.name || "International",
        competition: item.league?.name || `League ${leagueId}`
      }];
    });
    if (job.claimed_page < totalPages) {
      fixtureJobs.push({
        job_type: "seed",
        season: job.claimed_season,
        league_id: 0,
        page: job.claimed_page + 1
      });
    }

    try {
      await enqueueHistoryJobs(supabaseUrl, serviceKey, fixtureJobs);
      await updateHistoryJob(supabaseUrl, serviceKey, job.claimed_id, "completed");
    } catch (error) {
      const message = error instanceof Error ? error.message : "failed to save discovered leagues";
      const status = await retryHistoryJob(
        supabaseUrl,
        serviceKey,
        job,
        message,
        new Date(Date.now() + 6 * 60 * 60 * 1000)
      );
      return json({ status, error: message }, 502);
    }
    return json({
      status: "completed",
      jobType: job.claimed_type,
      season: job.claimed_season,
      leaguesQueued: fixtureJobs.filter((item: Record<string, unknown>) => item.job_type === "fixtures").length,
      pages: totalPages
    });
  }

  const fixtureRows = responseRows
    .filter((item: any) => FINISHED_STATUSES.has(item.fixture?.status?.short))
    .flatMap((item: any) => {
      const fixtureId = Number(item.fixture?.id);
      const matchDate = item.fixture?.date?.slice(0, 10);
      if (!Number.isInteger(fixtureId) || !matchDate) return [];
      return [{
        fixture_id: fixtureId,
        match_date: matchDate,
        status: "finished",
        league_id: job.claimed_league_id,
        season: job.claimed_season,
        competition: item.league?.name || job.claimed_competition || `League ${job.claimed_league_id}`,
        country: item.league?.country || job.claimed_country || "International",
        home_team: item.teams?.home?.name || "TBD",
        away_team: item.teams?.away?.name || "TBD",
        home_score: item.goals?.home ?? null,
        away_score: item.goals?.away ?? null
      }];
    });

  try {
    for (let offset = 0; offset < fixtureRows.length; offset += 500) {
      const batch = fixtureRows.slice(offset, offset + 500);
      await serviceRequest(
        supabaseUrl,
        serviceKey,
        "api_football_history_fixtures?on_conflict=fixture_id",
        {
          method: "POST",
          body: JSON.stringify(batch),
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" }
        }
      );
    }

    if (job.claimed_page < totalPages) {
      await enqueueHistoryJobs(supabaseUrl, serviceKey, [{
        job_type: "fixtures",
        season: job.claimed_season,
        league_id: job.claimed_league_id,
        page: job.claimed_page + 1,
        country: job.claimed_country,
        competition: job.claimed_competition
      }]);
    }
    await updateHistoryJob(supabaseUrl, serviceKey, job.claimed_id, "completed");
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed to store API-Football fixtures";
    const status = await retryHistoryJob(
      supabaseUrl,
      serviceKey,
      job,
      message,
      new Date(Date.now() + 6 * 60 * 60 * 1000)
    );
    return json({ status, error: message }, 502);
  }

  return json({
    status: "completed",
    jobType: job.claimed_type,
    season: job.claimed_season,
    leagueId: job.claimed_league_id,
    page: job.claimed_page,
    finishedFixturesSaved: fixtureRows.length,
    pages: totalPages
  });
}

deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "date";
  if (mode === "football-data") {
    const footballDataKey = deno.env.get("FOOTBALL_DATA_API_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "Provider cache service credentials are not configured" }, 503);

    const todayDate = new Date().toISOString().slice(0, 10);
    const finishedFrom = new Date();
    finishedFrom.setUTCDate(finishedFrom.getUTCDate() - 10);
    const finishedFromDate = finishedFrom.toISOString().slice(0, 10);
    const requestedDate = url.searchParams.get("date");
    if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
      return json({ error: "date must use YYYY-MM-DD format" }, 400);
    }
    if (requestedDate && (requestedDate < finishedFromDate || requestedDate > todayDate)) {
      return json({ error: `date must be between ${finishedFromDate} and ${todayDate}` }, 400);
    }

    const dateFrom = requestedDate || finishedFromDate;
    const dateTo = requestedDate || todayDate;
    const cacheKey = `${dateFrom}|${dateTo}`;

    const params = new URLSearchParams({ dateFrom, dateTo });
    try {
      const result = await getOrFetchProviderData(
        supabaseUrl,
        serviceKey,
        "football-data.org",
        `matches:${cacheKey}`,
        10 * 1000,
        async () => {
          if (!footballDataKey) throw new Error("FOOTBALL_DATA_API_KEY is not configured");
          const response = await fetch(`https://api.football-data.org/v4/matches?${params}`, {
            headers: { "X-Auth-Token": footballDataKey }
          });
          if (!response.ok) throw new Error(`football-data.org HTTP ${response.status}`);
          const payload = await response.json();
          if (!Array.isArray(payload.matches)) {
            throw new Error("football-data.org returned an invalid matches response");
          }
          return { dateFrom, dateTo, matches: payload.matches };
        }
      );
      return json(result.payload, 200, {
        "Cache-Control": "no-store",
        "X-Provider-Data-Cache": result.cacheState
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown network error";
      return json({ error: `football-data.org request failed: ${message}` }, 502);
    }
  }

  const apiKey = deno.env.get("API_FOOTBALL_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Provider cache service credentials are not configured" }, 503);

  if (mode === "history-sync") {
    if (!apiKey) return json({ error: "API_FOOTBALL_KEY is not configured" }, 503);
    return processHistorySync(apiKey);
  }
  if (mode === "standings") {
    const country = (url.searchParams.get("country") || "").trim();
    const competition = (url.searchParams.get("competition") || "").trim();
    const season = Number(url.searchParams.get("season"));
    if (country.length < 2 || country.length > 100 ||
        competition.length < 2 || competition.length > 100 ||
        !Number.isInteger(season) || season < 2000 || season > 2100) {
      return json({ error: "Invalid standings country, competition, or season" }, 400);
    }
    if (!apiKey) return json({ error: "API_FOOTBALL_KEY is not configured" }, 503);
    try {
      const payload = await loadApiFootballStandings(apiKey, country, competition, season);
      return json(payload, 200, { "Cache-Control": "no-store" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown provider error";
      return json({ error: `API-Football standings failed: ${message}` }, 502);
    }
  }

  const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const today = new Date();
  const finishedFrom = new Date(today);
  finishedFrom.setUTCDate(finishedFrom.getUTCDate() - 10);
  const finishedFromDate = finishedFrom.toISOString().slice(0, 10);
  const todayDate = today.toISOString().slice(0, 10);

  let endpoint: string;
  if (mode === "history") {
    const season = Number(url.searchParams.get("season"));
    const competition = (url.searchParams.get("competition") || "").trim();
    const country = (url.searchParams.get("country") || "").trim();
    const currentYear = new Date().getUTCFullYear();
    if (!Number.isInteger(season) || season < 1960 || season > currentYear) {
      return json({ error: `season must be between 1960 and ${currentYear}` }, 400);
    }
    if (competition.length < 3 || competition.length > 100) {
      return json({ error: "competition must be 3 to 100 characters" }, 400);
    }
    if (country.length > 100) return json({ error: "country must be 100 characters or fewer" }, 400);

    const cacheKey = `${season}|${country.toLowerCase()}|${competition.toLowerCase()}`;
    const cached = historyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return json(cached.payload, 200, { "Cache-Control": "public, max-age=3600" });
    }
    if (cached) historyCache.delete(cacheKey);

    try {
      const leagueParams = new URLSearchParams({ season: String(season), search: competition });
      if (country) leagueParams.set("country", country);
      const leagueResult = await getOrFetchProviderData(
        supabaseUrl,
        serviceKey,
        "api-football",
        `history-leagues:${season}:${country.toLowerCase()}:${competition.toLowerCase()}`,
        24 * 60 * 60 * 1000,
        async () => {
          if (!apiKey) throw new Error("API_FOOTBALL_KEY is not configured");
          const response = await fetch(
            `https://v3.football.api-sports.io/leagues?${leagueParams.toString()}`,
            { headers: { "x-apisports-key": apiKey } }
          );
          if (!response.ok) throw new Error(`API-Football leagues HTTP ${response.status}`);
          const payload = await response.json();
          if (hasProviderErrors(payload.errors) || !Array.isArray(payload.response)) {
            throw new Error("API-Football rejected the league search");
          }
          return payload;
        }
      );
      const leaguesPayload = leagueResult.payload;

      const competitionSearch = competition.toLowerCase();
      const countrySearch = country.toLowerCase();
      const candidates = (leaguesPayload.response || []).filter((item: any) => {
        const name = item.league?.name?.toLowerCase() || "";
        const leagueCountry = item.country?.name?.toLowerCase() || "";
        const hasSeason = item.seasons?.some((entry: any) => Number(entry.year) === season);
        return hasSeason &&
          name.includes(competitionSearch) &&
          (!countrySearch || leagueCountry === countrySearch);
      });
      const exactMatches = candidates.filter(
        (item: any) => item.league.name.toLowerCase() === competitionSearch
      );
      const matchingLeagues = exactMatches.length > 0 ? exactMatches : candidates;
      if (matchingLeagues.length === 0) {
        return json({ error: `No API-Football league found for "${competition}" in ${season}.` }, 404);
      }
      if (matchingLeagues.length > 1) {
        return json({
          error: "More than one league matched. Add the league's country to disambiguate.",
          leagues: matchingLeagues.slice(0, 20).map((item: any) => ({
            id: item.league.id,
            name: item.league.name,
            country: item.country?.name || "International"
          }))
        }, 409);
      }

      const league = matchingLeagues[0].league;
      const fixtureParams = new URLSearchParams({
        league: String(league.id),
        season: String(season)
      });
      const fixturesResult = await getOrFetchProviderData(
        supabaseUrl,
        serviceKey,
        "api-football",
        `history-fixtures:${league.id}:${season}`,
        6 * 60 * 60 * 1000,
        async () => {
          if (!apiKey) throw new Error("API_FOOTBALL_KEY is not configured");
          const response = await fetch(
            `https://v3.football.api-sports.io/fixtures?${fixtureParams.toString()}`,
            { headers: { "x-apisports-key": apiKey } }
          );
          if (!response.ok) throw new Error(`API-Football fixtures HTTP ${response.status}`);
          const payload = await response.json();
          if (hasProviderErrors(payload.errors) || !Array.isArray(payload.response)) {
            throw new Error("API-Football rejected the fixture request");
          }
          return payload;
        }
      );
      const fixturesPayload = fixturesResult.payload;

      const responseRows = (fixturesPayload.response || []).filter((item: any) =>
        FINISHED_STATUSES.has(item.fixture?.status?.short)
      );
      const payload = {
        ...fixturesPayload,
        parameters: { league: league.id, season },
        results: responseRows.length,
        response: responseRows
      };
      if (historyCache.size >= HISTORY_CACHE_MAX_ENTRIES) {
        const oldestKey = historyCache.keys().next().value;
        if (oldestKey) historyCache.delete(oldestKey);
      }
      historyCache.set(cacheKey, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS, payload });
      return json(payload, 200, { "Cache-Control": "public, max-age=3600" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown network error";
      return json({ error: `API-Football history request failed: ${message}` }, 502);
    }
  } else if (mode === "live") {
    endpoint = "https://v3.football.api-sports.io/fixtures?live=all";
  } else if (mode === "countries") {
    endpoint = "https://v3.football.api-sports.io/countries";
  } else if (mode === "leagues") {
    endpoint = "https://v3.football.api-sports.io/leagues";
  } else if (mode === "finished") {
    const finishedRangeParams = new URLSearchParams({
      from: finishedFromDate,
      to: todayDate,
      status: "FT"
    });
    let finishedResult;
    try {
      finishedResult = await getOrFetchProviderData(
        supabaseUrl,
        serviceKey,
        "api-football",
        `finished:${finishedFromDate}:${todayDate}`,
        60 * 60 * 1000,
        async () => {
          if (!apiKey) throw new Error("API_FOOTBALL_KEY is not configured");
          const response = await fetch(
            `https://v3.football.api-sports.io/fixtures?${finishedRangeParams.toString()}`,
            { headers: { "x-apisports-key": apiKey } }
          );
          if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
          const payload = await response.json();
          if (hasProviderErrors(payload.errors)) {
            throw new Error("API-Football rejected the finished-fixtures request");
          }
          return payload;
        }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown provider error";
      return json({ error: `API-Football finished fixtures failed: ${message}` }, 502);
    }
    const finishedPayload = finishedResult.payload;
    const finishedRows = (finishedPayload.response || []).filter((item: any) =>
      ["FT", "AET", "PEN", "AWD", "WO"].includes(item.fixture?.status?.short)
    );
    return json({
      get: "fixtures",
      parameters: { dateFrom: finishedFromDate, dateTo: todayDate, status: "FT" },
      errors: [],
      results: finishedRows.length,
      paging: finishedPayload.paging || { current: 1, total: 1 },
      response: finishedRows
    }, 200, {
      "Cache-Control": "no-store",
      "X-Provider-Data-Cache": finishedResult.cacheState
    });
  } else if (mode === "upcoming") {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${date}`;
  } else {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}`;
  }

  const cacheTtlMs = mode === "leagues" || mode === "countries"
    ? 24 * 60 * 60 * 1000
    : mode === "live" ? 20_000 : 60 * 60 * 1000;
  let result;
  try {
    result = await getOrFetchProviderData(
      supabaseUrl,
      serviceKey,
      "api-football",
      `${mode}:${mode === "date" ? date : mode === "upcoming" ? date : "all"}`,
      cacheTtlMs,
      async () => {
        if (!apiKey) throw new Error("API_FOOTBALL_KEY is not configured");
        const response = await fetch(endpoint, { headers: { "x-apisports-key": apiKey } });
        if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
        const payload = await response.json();
        if (hasProviderErrors(payload.errors)) {
          throw new Error("API-Football rejected the request");
        }
        return payload;
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown provider error";
    return json({ error: `API-Football request failed: ${message}` }, 502);
  }
  return json(result.payload, 200, { "X-Provider-Data-Cache": result.cacheState });
});
