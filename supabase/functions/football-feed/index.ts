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
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

const HISTORY_CACHE_TTL_MS = 60 * 60 * 1000;
const HISTORY_CACHE_MAX_ENTRIES = 100;
const historyCache = new Map<string, { expiresAt: number; payload: unknown }>();

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extraHeaders }
  });
}

deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

  const apiKey = deno.env.get("API_FOOTBALL_KEY");
  if (!apiKey) return json({ error: "API_FOOTBALL_KEY is not configured" }, 503);

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "date";
  const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const today = new Date();
  const finishedFrom = new Date(today);
  finishedFrom.setUTCDate(finishedFrom.getUTCDate() - 1);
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
      const leaguesResponse = await fetch(
        `https://v3.football.api-sports.io/leagues?${leagueParams.toString()}`,
        { headers: { "x-apisports-key": apiKey } }
      );
      if (!leaguesResponse.ok) return json({ error: `API-Football leagues HTTP ${leaguesResponse.status}` }, 502);
      const leaguesPayload = await leaguesResponse.json();
      if (leaguesPayload.errors && Object.keys(leaguesPayload.errors).length > 0) {
        return json({ error: "API-Football rejected the league search", details: leaguesPayload.errors }, 502);
      }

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
      const fixturesResponse = await fetch(
        `https://v3.football.api-sports.io/fixtures?${fixtureParams.toString()}`,
        { headers: { "x-apisports-key": apiKey } }
      );
      if (!fixturesResponse.ok) return json({ error: `API-Football fixtures HTTP ${fixturesResponse.status}` }, 502);
      const fixturesPayload = await fixturesResponse.json();
      if (fixturesPayload.errors && Object.keys(fixturesPayload.errors).length > 0) {
        return json({ error: "API-Football rejected the fixture request", details: fixturesPayload.errors }, 502);
      }

      const finishedStatuses = new Set(["FT", "AET", "PEN", "AWD", "WO"]);
      const responseRows = (fixturesPayload.response || []).filter((item: any) =>
        finishedStatuses.has(item.fixture?.status?.short)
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
    const responses = await Promise.all(
      [finishedFromDate, todayDate].map(async (dateValue) => {
        const dateResponse = await fetch(
          `https://v3.football.api-sports.io/fixtures?date=${dateValue}`,
          { headers: { "x-apisports-key": apiKey } }
        );
        if (!dateResponse.ok) return [];
        const payload = await dateResponse.json();
        return (payload.response || []).filter((item: any) =>
          ["FT", "AET", "PEN", "AWD", "WO"].includes(item.fixture?.status?.short)
        );
      })
    );
    return json({
      get: "fixtures",
      parameters: { dateFrom: finishedFromDate, dateTo: todayDate, status: "FT" },
      errors: [],
      results: responses.flat().length,
      paging: { current: 1, total: 1 },
      response: responses.flat()
    });
  } else if (mode === "upcoming") {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${date}`;
  } else {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}`;
  }

  const response = await fetch(endpoint, {
    headers: { "x-apisports-key": apiKey }
  });

  if (!response.ok) {
    return json({ error: `API-Football HTTP ${response.status}` }, 502);
  }

  const payload = await response.json();
  return json(payload);
});
