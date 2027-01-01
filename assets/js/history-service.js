import { APP_CONFIG } from "./config.js";
import { fetchProviderData } from "./provider-data-service.js?v=persistent-provider-cache-v1";
import { getSupabaseClient } from "./supabase-client.js";

const TOURNAMENT_HISTORY_START = 1960;
const TOURNAMENT_HISTORY_END = 1999;
const GLOBAL_HISTORY_START = 2000;
let tournamentArchivePromise;
let globalHistoryManifestPromise;
let openLigaArchivePromise;
const apiFootballHistoryCache = new Map();
const globalHistoryYearCache = new Map();

export function mapSportApiHistory(match) {
  return {
    id: match.id,
    match_date: match.matchDate,
    status: match.status,
    competitions: { name_en: match.competition, countries: { name_en: match.country } },
    home_team: { name_en: match.home },
    away_team: { name_en: match.away },
    match_scores: [{ home_fulltime: match.homeScore, away_fulltime: match.awayScore }]
  };
}

async function fetchSportApiHistory(dateRange, filters) {
  const url = new URL(`${APP_CONFIG.supabaseUrl}/functions/v1/sportapi-feed`);
  url.searchParams.set("mode", "history");
  url.searchParams.set("start", String(dateRange.startYear));
  url.searchParams.set("end", String(dateRange.endYear));
  for (const key of ["country", "competition", "team"]) {
    if (filters[key]?.trim()) url.searchParams.set(key, filters[key].trim());
  }
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    }
  });
  const payload = await response.json();
  if (!response.ok || !Array.isArray(payload.matches)) {
    throw new Error(payload.error || `SportAPI history HTTP ${response.status}`);
  }
  return { records: payload.matches.map(mapSportApiHistory), truncated: payload.truncated };
}

async function fetchApiFootballHistory({ year, country, competition }) {
  const competitionName = competition.trim();
  const cacheKey = [year, country?.trim().toLowerCase() || "", competitionName.toLowerCase()].join("|");
  if (apiFootballHistoryCache.has(cacheKey)) return apiFootballHistoryCache.get(cacheKey);

  const url = new URL(`${APP_CONFIG.supabaseUrl}/functions/v1/football-feed`);
  url.searchParams.set("mode", "history");
  url.searchParams.set("season", year);
  url.searchParams.set("competition", competitionName);
  if (country?.trim()) url.searchParams.set("country", country.trim());

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    }
  });
  const payload = await response.json();
  if (!response.ok) {
    const details = payload.details ? ` ${JSON.stringify(payload.details)}` : "";
    throw new Error(`${payload.error || `API-Football history request failed (${response.status}).`}${details}`);
  }

  const records = (payload.response || []).map((item) => ({
    id: `api-football-${item.fixture?.id}`,
    match_date: item.fixture?.date?.slice(0, 10) || null,
    status: "finished",
    competitions: {
      name_en: item.league?.name || competitionName,
      countries: { name_en: item.league?.country || country || "International" }
    },
    home_team: { name_en: item.teams?.home?.name || "TBD" },
    away_team: { name_en: item.teams?.away?.name || "TBD" },
    match_scores: [{
      home_fulltime: item.goals?.home ?? null,
      away_fulltime: item.goals?.away ?? null
    }]
  }));
  apiFootballHistoryCache.set(cacheKey, records);
  return records;
}

async function fetchOpenLigaHistory({ decade, year }) {
  const [startStr, endStr] = String(decade || "").split("–");
  const startYear = year ? Number(year) : Number(startStr);
  const endYear = year ? Number(year) : Number(endStr);
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return [];

  const currentYear = new Date().getUTCFullYear();
  const firstSeason = Math.max(2007, startYear);
  const lastSeason = Math.min(currentYear, endYear);
  const seasons = [];
  for (let season = firstSeason; season <= lastSeason; season += 1) seasons.push(season);

  const responses = await Promise.all(
    seasons.map(async (season) => {
      const rows = await fetchProviderData({
        provider: "openligadb",
        resource: "matches",
        shortcut: "bl1",
        season
      });
      return Array.isArray(rows) ? rows : [];
    })
  );

  return responses.flat().map((match) => {
    const result = match.matchResults?.find((item) => item.resultName === "Endergebnis") ||
      match.matchResults?.[0];
    const kickoffAt = match.matchDateTimeUTC || match.matchDateTime || null;
    return {
      id: `openligadb-${match.matchID}`,
      match_date: kickoffAt ? kickoffAt.slice(0, 10) : null,
      status: match.matchIsFinished ? "finished" : "scheduled",
      competitions: {
        name_en: match.leagueName || "Bundesliga",
        countries: { name_en: "Germany" }
      },
      home_team: { name_en: match.team1?.teamName || "TBD" },
      away_team: { name_en: match.team2?.teamName || "TBD" },
      match_scores: [{
        home_fulltime: result?.pointsTeam1 ?? null,
        away_fulltime: result?.pointsTeam2 ?? null
      }]
    };
  });
}

async function fetchTournamentHistory(dateRange) {
  if (!dateRange || dateRange.endYear < TOURNAMENT_HISTORY_START || dateRange.startYear > TOURNAMENT_HISTORY_END) {
    return [];
  }

  tournamentArchivePromise ||= fetch(new URL("../data/major-tournaments-1960-1999.json", import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error(`Historical tournament archive request failed (${response.status}).`);
      return response.json();
    })
    .then((archive) => {
      if (!Array.isArray(archive.records)) throw new Error("Historical tournament archive has an invalid format.");
      return archive.records;
    });

  const records = await tournamentArchivePromise;
  return records.filter((row) => {
    const matchYear = Number(row.match_date?.slice(0, 4));
    return matchYear >= dateRange.startYear && matchYear <= dateRange.endYear;
  });
}

async function loadGlobalHistoryManifest() {
  globalHistoryManifestPromise ||= fetch(new URL("../data/global-history/index.json", import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error(`Global football archive index request failed (${response.status}).`);
      return response.json();
    })
    .then((manifest) => {
      if (!Array.isArray(manifest.years)) throw new Error("Global football archive index has an invalid format.");
      return manifest;
    })
    .catch((error) => {
      globalHistoryManifestPromise = null;
      throw error;
    });
  return globalHistoryManifestPromise;
}

async function loadGlobalHistoryYear(year) {
  if (!globalHistoryYearCache.has(year)) {
    const request = fetch(new URL(`../data/global-history/${year}.json.gz`, import.meta.url))
      .then((response) => {
        if (!response.ok) throw new Error(`Global football archive ${year} request failed (${response.status}).`);
        return response;
      })
      .then(decodeGzipJson)
      .then((archive) => {
        if (archive.year !== year || !Array.isArray(archive.records)) {
          throw new Error(`Global football archive ${year} has an invalid format.`);
        }
        return archive.records;
      })
      .catch((error) => {
        globalHistoryYearCache.delete(year);
        throw error;
      });
    globalHistoryYearCache.set(year, request);
  }
  return globalHistoryYearCache.get(year);
}

export async function fetchOpenFootballHistoryYear(year) {
  if (!Number.isInteger(year) || year < GLOBAL_HISTORY_START || year > new Date().getUTCFullYear()) {
    return [];
  }
  return loadGlobalHistoryYear(year);
}

export async function decodeGzipJson(response) {
  if (!response.ok) throw new Error(`Compressed archive request failed (${response.status}).`);
  if (typeof DecompressionStream !== "function" || !response.body) {
    throw new Error("This browser cannot decompress the global football archive.");
  }
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
}

async function fetchGlobalHistory(dateRange) {
  if (dateRange.endYear < GLOBAL_HISTORY_START) return { records: [], errors: [] };
  try {
    const manifest = await loadGlobalHistoryManifest();
    const selectedYears = manifest.years.filter((year) =>
      Number.isInteger(year) && year >= Math.max(dateRange.startYear, GLOBAL_HISTORY_START) &&
      year <= dateRange.endYear
    );
    const results = await Promise.all(selectedYears.map(async (year) => {
      try {
        return { records: await loadGlobalHistoryYear(year), error: null };
      } catch (error) {
        return {
          records: [],
          error: error instanceof Error ? error : new Error(`Global football archive ${year} failed to load.`)
        };
      }
    }));
    return {
      records: mergeHistoricalRecords(...results.map((result) => result.records)),
      errors: results.flatMap((result) => result.error ? [result.error.message] : [])
    };
  } catch (error) {
    return {
      records: [],
      errors: [error instanceof Error ? error.message : "Global football archive failed to load."]
    };
  }
}

async function fetchOpenLigaArchive(dateRange) {
  try {
    openLigaArchivePromise ||= fetch(new URL("../data/openliga-history/index.json", import.meta.url))
      .then(async (response) => {
        if (!response.ok) throw new Error(`OpenLigaDB archive index request failed (${response.status}).`);
        const manifest = await response.json();
        if (!Array.isArray(manifest.years)) throw new Error("OpenLigaDB archive index has an invalid format.");
        return manifest;
      })
      .catch((error) => {
        openLigaArchivePromise = null;
        throw error;
      });
    const manifest = await openLigaArchivePromise;
    const years = manifest.years.filter((year) =>
      Number.isInteger(year) && year >= dateRange.startYear && year <= dateRange.endYear
    );
    const archives = await Promise.all(years.map(async (year) => {
      const response = await fetch(new URL(`../data/openliga-history/${year}.json`, import.meta.url));
      if (!response.ok) throw new Error(`OpenLigaDB archive ${year} request failed (${response.status}).`);
      const archive = await response.json();
      if (archive.year !== year || !Array.isArray(archive.records)) {
        throw new Error(`OpenLigaDB archive ${year} has an invalid format.`);
      }
      return archive.records;
    }));
    return { records: archives.flat(), error: "" };
  } catch (error) {
    return { records: [], error: error instanceof Error ? error.message : "OpenLigaDB archive failed to load." };
  }
}

export function mapApiFootballHistoryRow(row) {
  return {
    id: `api-football-${row.fixture_id}`,
    match_date: row.match_date,
    status: row.status,
    competitions: {
      name_en: row.competition,
      countries: { name_en: row.country || "International" }
    },
    home_team: { name_en: row.home_team },
    away_team: { name_en: row.away_team },
    match_scores: [{
      home_fulltime: row.home_score ?? null,
      away_fulltime: row.away_score ?? null
    }]
  };
}

async function fetchStoredApiFootballHistory(client, dateRange, { country, competition, team }) {
  const buildQuery = () => {
    let query = client
      .from("api_football_history_fixtures")
      .select("fixture_id, match_date, status, competition, country, home_team, away_team, home_score, away_score")
      .eq("status", "finished")
      .gte("match_date", dateRange.startDate)
      .lte("match_date", dateRange.endDate)
      .order("match_date", { ascending: false })
      .order("fixture_id", { ascending: false });
    if (country?.trim()) query = query.ilike("country", `%${country.trim()}%`);
    if (competition?.trim()) query = query.ilike("competition", `%${competition.trim()}%`);
    return query;
  };
  const queryBuilders = team?.trim()
    ? [
        () => buildQuery().ilike("home_team", `%${team.trim()}%`),
        () => buildQuery().ilike("away_team", `%${team.trim()}%`)
      ]
    : [buildQuery];
  try {
    const results = await Promise.all(queryBuilders.map(async (build) => {
      const rows = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await build().range(offset, offset + 999);
        if (error || !data) return { data: [], error: error || new Error("No API-Football history data returned.") };
        rows.push(...data);
        if (data.length < 1000) return { data: rows, error: null };
      }
    }));
    const failedResult = results.find((result) => result.error);
    if (failedResult) return { records: [], error: failedResult.error };
    return {
      records: mergeHistoricalRecords(...results.map((result) => (result.data || []).map(mapApiFootballHistoryRow))),
      truncated: false,
      error: null
    };
  } catch (error) {
    return {
      records: [],
      error: error instanceof Error ? error : new Error("Historical API-Football query failed.")
    };
  }
}

export function getHistoryDateRange({ decade, year } = {}) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayDate = [
    currentYear,
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  let startYear = APP_CONFIG.historyStartYear;
  let endYear = currentYear;

  if (decade) {
    const match = String(decade).match(/^(\d{4})–(\d{4})$/);
    if (!match) return null;
    startYear = Math.max(startYear, Number(match[1]));
    endYear = Math.min(endYear, Number(match[2]));
  }

  if (year) {
    const selectedYear = Number(year);
    if (!Number.isInteger(selectedYear) || selectedYear < startYear || selectedYear > endYear) return null;
    startYear = selectedYear;
    endYear = selectedYear;
  }

  if (startYear > endYear) return null;
  return {
    startYear,
    endYear,
    startDate: `${startYear}-01-01`,
    endDate: endYear === currentYear ? todayDate : `${endYear}-12-31`
  };
}

export function filterCompletedHistoryRecords(records, dateRange, { country, competition, team, exactCountry, exactCompetition, exactTeam } = {}) {
  if (!dateRange) return [];
  const now = new Date();
  const todayDate = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const lastAllowedDate = dateRange.endDate < todayDate ? dateRange.endDate : todayDate;
  const countryFilter = country?.trim().toLowerCase() || "";
  const competitionFilter = competition?.trim().toLowerCase() || "";
  const teamFilter = team?.trim().toLowerCase() || "";
  const matches = (name, value, exact) => exact ? name.trim().toLowerCase() === value : name.toLowerCase().includes(value);
  return records.filter((row) => {
    const matchDate = row.match_date || "";
    const countryName = row.competitions?.countries?.name_en || "";
    const competitionName = row.competitions?.name_en || "";
    const home = row.home_team?.name_en || "";
    const away = row.away_team?.name_en || "";
    if (row.status?.toLowerCase() !== "finished") return false;
    if (matchDate < dateRange.startDate || matchDate > lastAllowedDate) return false;
    if (countryFilter && !matches(countryName, countryFilter, exactCountry)) return false;
    if (competitionFilter && !matches(competitionName, competitionFilter, exactCompetition)) return false;
    if (teamFilter && !matches(home, teamFilter, exactTeam) && !matches(away, teamFilter, exactTeam)) {
      return false;
    }
    return true;
  });
}

export function buildHistoryFilterOptions(records, country = "") {
  const countries = new Map();
  const competitions = new Map();
  const teams = new Map();
  const selectedCountry = country.trim().toLowerCase();
  function add(map, value) {
    if (typeof value !== "string" || !value.trim()) return;
    const name = value.trim();
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, name);
  }
  for (const row of records) {
    if (row.status?.toLowerCase() !== "finished") continue;
    const countryName = row.competitions?.countries?.name_en || "";
    add(countries, countryName);
    if (selectedCountry && countryName.trim().toLowerCase() !== selectedCountry) continue;
    add(competitions, row.competitions?.name_en);
    add(teams, row.home_team?.name_en);
    add(teams, row.away_team?.name_en);
  }
  const collator = new Intl.Collator("en", { sensitivity: "base" });
  const sorted = (map) => [...map.values()].sort(collator.compare);
  return { countries: sorted(countries), competitions: sorted(competitions), teams: sorted(teams) };
}

export function mergeHistoricalRecords(...recordGroups) {
  const unique = new Map();
  for (const row of recordGroups.flat()) {
    let competition = row.competitions?.name_en?.toLowerCase().trim() || "";
    const country = row.competitions?.countries?.name_en?.toLowerCase().trim();
    if (country === "germany" && /^(?:deutsche bundesliga|german bundesliga|(?:1\.\s*)?(?:fußball-)?bundesliga(?:\s+\d{4}(?:\/\d{2,4})?)?)$/.test(competition)) {
      competition = "bundesliga";
    }
    const key = [
      row.match_date,
      row.home_team?.name_en?.toLowerCase(),
      row.away_team?.name_en?.toLowerCase(),
      competition
    ].join("|");
    if (!unique.has(key)) unique.set(key, row);
  }
  return sortHistoricalRecords([...unique.values()]);
}

export function sortHistoricalRecords(records) {
  return [...records].sort((a, b) => (b.match_date || "").localeCompare(a.match_date || ""));
}

export function buildDecades(startYear = APP_CONFIG.historyStartYear) {
  const currentYear = new Date().getFullYear();
  const list = [];
  for (let y = startYear; y <= currentYear; y += 10) {
    const end = Math.min(y + 9, currentYear);
    list.push({ label: `${y}–${end}`, start: y, end });
  }
  return list;
}

export async function fetchSupabaseHistoryMatches(client, dateRange) {
  const pageSize = 1000;
  const records = [];
  for (let offset = 0; ; offset += pageSize) {
    let data;
    let error;
    try {
      ({ data, error } = await client
        .from("matches")
        .select(`
          id,
          match_date,
          status,
          competitions(name_en, countries(name_en)),
          home_team:teams!matches_home_team_id_fkey(name_en),
          away_team:teams!matches_away_team_id_fkey(name_en),
          match_scores(home_fulltime, away_fulltime, home_extra_time, away_extra_time, home_penalties, away_penalties)
        `)
        .eq("status", "finished")
        .order("match_date", { ascending: false })
        .order("id", { ascending: false })
        .gte("match_date", dateRange.startDate)
        .lte("match_date", dateRange.endDate)
        .range(offset, offset + pageSize - 1));
    } catch (requestError) {
      return {
        records: [],
        error: requestError instanceof Error ? requestError : new Error("Historical Supabase query failed."),
        truncated: false
      };
    }
    if (error || !data) return { records: [], error: error || new Error("No data returned."), truncated: false };
    records.push(...data);
    if (data.length < pageSize) return { records, error: null, truncated: false };
  }
}

export async function fetchHistoricalRecords({ decade, year, country, competition, team, exactCountry, exactCompetition, exactTeam } = {}) {
  const filters = {
    country: country?.trim() || "",
    competition: competition?.trim() || "",
    team: team?.trim() || "",
    exactCountry,
    exactCompetition,
    exactTeam
  };
  const dateRange = getHistoryDateRange({ decade, year });
  if (!dateRange) {
    return {
      records: [],
      coverageNote: "No finished matches found for the selected year range.",
      source: "none"
    };
  }
  const tournamentRecords = await fetchTournamentHistory(dateRange);
  const finishedTournamentRecords = filterCompletedHistoryRecords(tournamentRecords, dateRange, filters);
  const globalHistory = await fetchGlobalHistory(dateRange);
  const globalHistoryRecords = filterCompletedHistoryRecords(globalHistory.records, dateRange, filters);
  const openLigaArchive = await fetchOpenLigaArchive(dateRange);
  const openLigaRecords = filterCompletedHistoryRecords(openLigaArchive.records, dateRange, filters);
  let sportApiRecords = [];
  let sportApiNote = "";
  try {
    const sportApiArchive = await fetchSportApiHistory(dateRange, filters);
    sportApiRecords = filterCompletedHistoryRecords(sportApiArchive.records, dateRange, filters);
    if (sportApiArchive.truncated) sportApiNote = "SportAPI results limited to the newest 5,000; narrow the filters.";
  } catch (error) {
    sportApiNote = `SportAPI archive error: ${error instanceof Error ? error.message : "unknown error"}`;
  }
  let apiFootballRecords = [];
  let apiFootballError = "";
  if (year && filters.competition && globalHistoryRecords.length === 0 &&
    finishedTournamentRecords.length === 0 && openLigaRecords.length === 0 && sportApiRecords.length === 0) {
    try {
      apiFootballRecords = filterCompletedHistoryRecords(
        await fetchApiFootballHistory({ year, country: filters.country, competition: filters.competition }),
        dateRange,
        filters
      );
    } catch (error) {
      apiFootballError = error instanceof Error ? error.message : "Unknown API-Football error.";
    }
  }
  const externalRecords = mergeHistoricalRecords(finishedTournamentRecords, openLigaRecords, sportApiRecords, globalHistoryRecords, apiFootballRecords);
  let client;
  let clientError = "";
  try {
    client = await getSupabaseClient();
  } catch (error) {
    clientError = error instanceof Error ? error.message : "Could not initialize Supabase.";
    console.error("Unable to initialize the historical archive client:", error);
  }
  if (!client) {
    if (externalRecords.length > 0) {
      return {
        records: externalRecords,
        coverageNote: [
          finishedTournamentRecords.length > 0
            ? `OpenFootball CC0: ${finishedTournamentRecords.length} tournament results`
            : "",
          globalHistoryRecords.length > 0 ? `OpenFootball global CC0: ${globalHistoryRecords.length} results` : "",
          openLigaRecords.length > 0 ? `OpenLigaDB ODbL: ${openLigaRecords.length} results` : "",
          sportApiRecords.length > 0 ? `SportAPI: ${sportApiRecords.length} results` : "",
          sportApiNote,
          apiFootballRecords.length > 0 ? `API-Football: ${apiFootballRecords.length} results` : "",
          ...globalHistory.errors.map((message) => `Global archive error: ${message}`),
          openLigaArchive.error ? `OpenLigaDB archive error: ${openLigaArchive.error}` : "",
          apiFootballError ? `API-Football error: ${apiFootballError}` : "",
          clientError ? `Supabase unavailable: ${clientError}` : ""
        ].filter(Boolean).join("; "),
        source: apiFootballRecords.length > 0
          ? "api-football"
          : globalHistoryRecords.length > 0
            ? "openfootball-global"
            : openLigaRecords.length > 0
              ? "openligadb"
            : "openfootball"
      };
    }
    return {
      records: [],
      coverageNote: (globalHistory.errors.length > 0 || openLigaArchive.error
        ? `Archive unavailable: ${[...globalHistory.errors, openLigaArchive.error].filter(Boolean).join("; ")}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`
        : apiFootballError
          ? `API-Football history unavailable: ${apiFootballError}`
        : year && filters.competition
          ? "API-Football returned no completed fixtures for this competition and year; historical coverage varies by league."
          : "Global public-domain coverage varies by competition; enter a year and competition to request an API-Football lookup.") +
        (sportApiNote ? ` ${sportApiNote}` : "") + (clientError ? ` Supabase unavailable: ${clientError}` : ""),
      source: "unconfigured"
    };
  }

  const storedApiHistory = await fetchStoredApiFootballHistory(client, dateRange, filters);
  const apiArchiveRecords = filterCompletedHistoryRecords(storedApiHistory.records, dateRange, filters);

  const supabaseHistory = await fetchSupabaseHistoryMatches(client, dateRange);
  const { records: data, error } = supabaseHistory;
  if (error) {
    const availableRecords = mergeHistoricalRecords(externalRecords, apiArchiveRecords);
    if (availableRecords.length > 0) {
      return {
        records: availableRecords,
        coverageNote: `Historical results shown from available sources. Supabase match query failed: ${error?.message || "no data returned"}.${sportApiNote ? ` ${sportApiNote}` : ""}${globalHistory.errors.length ? ` Global archive error: ${globalHistory.errors.join("; ")}` : ""}${openLigaArchive.error ? ` OpenLigaDB archive error: ${openLigaArchive.error}` : ""}${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${storedApiHistory.truncated ? " API-Football archive results limited to the newest 1,000 per team query; narrow the year." : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
        source: apiArchiveRecords.length > 0 || apiFootballRecords.length > 0
          ? "api-football"
          : globalHistoryRecords.length > 0
            ? "openfootball-global"
            : openLigaRecords.length > 0
              ? "openligadb"
            : "openfootball"
      };
    }
    const openLigaRecords = shouldUseOpenLigaFallback(filters)
      ? filterCompletedHistoryRecords(await fetchOpenLigaHistory({ decade, year }), dateRange, filters)
      : [];
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.${globalHistory.errors.length ? ` Global archive error: ${globalHistory.errors.join("; ")}` : ""}${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${storedApiHistory.truncated ? " API-Football archive results limited to the newest 1,000 per team query; narrow the year." : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
        source: "openligadb"
      };
    }
    return {
      records: [],
      coverageNote: `Data unavailable: ${error?.message || "the historical archive query failed"}.`,
      source: "error"
    };
  }

  const supabaseRecords = filterCompletedHistoryRecords(data, dateRange, filters);
  const filtered = mergeHistoricalRecords(
    supabaseRecords,
    finishedTournamentRecords,
    openLigaRecords,
    sportApiRecords,
    globalHistoryRecords,
    apiFootballRecords,
    apiArchiveRecords
  );

  if (filtered.length === 0) {
    const openLigaRecords = shouldUseOpenLigaFallback(filters)
      ? filterCompletedHistoryRecords(await fetchOpenLigaHistory({ decade, year }), dateRange, filters)
      : [];
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.${supabaseHistory.truncated ? " Supabase results limited to the newest 5,000; narrow the year." : ""}${globalHistory.errors.length ? ` Global archive error: ${globalHistory.errors.join("; ")}` : ""}${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${storedApiHistory.truncated ? " API-Football archive results limited to the newest 1,000 per team query; narrow the year." : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
        source: "openligadb"
      };
    }
  }

  const sourceNotes = [];
  if (supabaseRecords.length > 0) sourceNotes.push(`${supabaseRecords.length} Supabase records`);
  if (supabaseHistory.truncated) sourceNotes.push("Supabase results limited to the newest 5,000; narrow the year");
  if (apiArchiveRecords.length > 0) sourceNotes.push(`${apiArchiveRecords.length} API-Football archive results`);
  if (storedApiHistory.truncated) sourceNotes.push("API-Football archive results limited to the newest 1,000 per team query; narrow the year");
  if (openLigaRecords.length > 0) sourceNotes.push(`${openLigaRecords.length} OpenLigaDB ODbL results`);
  if (sportApiRecords.length > 0) sourceNotes.push(`${sportApiRecords.length} SportAPI results`);
  if (sportApiNote) sourceNotes.push(sportApiNote);
  if (globalHistoryRecords.length > 0) {
    sourceNotes.push(`${globalHistoryRecords.length} OpenFootball global CC0 league results`);
  }
  if (finishedTournamentRecords.length > 0) {
    sourceNotes.push(`${finishedTournamentRecords.length} OpenFootball CC0 World Cup and UEFA Euro records`);
  }
  if (globalHistory.errors.length > 0) sourceNotes.push(`Global archive errors: ${globalHistory.errors.join("; ")}`);
  if (openLigaArchive.error) sourceNotes.push(`OpenLigaDB archive error: ${openLigaArchive.error}`);
  if (apiFootballRecords.length > 0) sourceNotes.push(`${apiFootballRecords.length} API-Football results`);
  if (storedApiHistory.error) sourceNotes.push(`API-Football archive query failed: ${storedApiHistory.error.message}`);
  if (apiFootballError) sourceNotes.push(`API-Football error: ${apiFootballError}`);

  return {
    records: filtered,
    coverageNote: filtered.length === 0
      ? apiFootballError || storedApiHistory.error || sportApiNote || supabaseHistory.truncated || storedApiHistory.truncated
        ? `No verified results found.${supabaseHistory.truncated ? " Supabase results limited to the newest 5,000; narrow the year." : ""}${storedApiHistory.truncated ? " API-Football archive results limited to the newest 1,000 per team query; narrow the year." : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${sportApiNote ? ` ${sportApiNote}` : ""}`
        : year && filters.competition
          ? "No completed API-Football fixtures found for this competition and year; historical coverage depends on the league."
        : globalHistory.errors.length > 0 || openLigaArchive.error
          ? `Archive unavailable: ${[...globalHistory.errors, openLigaArchive.error].filter(Boolean).join("; ")}`
          : "No results are present in the available global public-domain sources for this range."
      : `${sourceNotes.join("; ")} shown.`,
    source: apiArchiveRecords.length > 0 || apiFootballRecords.length > 0
      ? "supabase+api-football"
      : globalHistoryRecords.length > 0
        ? "supabase+openfootball-global"
      : openLigaRecords.length > 0
        ? "supabase+openligadb"
      : finishedTournamentRecords.length > 0
        ? "supabase+openfootball"
        : "supabase"
  };
}

function shouldUseOpenLigaFallback({ country, competition }) {
  return /germany/i.test(country || "") || /bundesliga/i.test(competition || "");
}