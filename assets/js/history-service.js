import { APP_CONFIG } from "./config.js";
import { getSupabaseClient } from "./supabase-client.js";

const TOURNAMENT_HISTORY_START = 1960;
const TOURNAMENT_HISTORY_END = 1999;
let tournamentArchivePromise;
const apiFootballHistoryCache = new Map();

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
      const response = await fetch(`https://api.openligadb.de/getmatchdata/bl1/${season}`);
      if (!response.ok) return [];
      const rows = await response.json();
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
      .limit(1000);
    if (country?.trim()) query = query.ilike("country", `%${country.trim()}%`);
    if (competition?.trim()) query = query.ilike("competition", `%${competition.trim()}%`);
    return query;
  };
  const queries = team?.trim()
    ? [
        buildQuery().ilike("home_team", `%${team.trim()}%`),
        buildQuery().ilike("away_team", `%${team.trim()}%`)
      ]
    : [buildQuery()];
  try {
    const results = await Promise.all(queries);
    const failedResult = results.find((result) => result.error);
    if (failedResult) return { records: [], error: failedResult.error };
    return {
      records: mergeRecords(...results.map((result) => (result.data || []).map(mapApiFootballHistoryRow))),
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
  const currentYear = new Date().getFullYear();
  let startYear = APP_CONFIG.historyStartYear;
  let endYear = currentYear;

  if (year) {
    const selectedYear = Number(year);
    if (!Number.isInteger(selectedYear) || selectedYear < startYear || selectedYear > currentYear) return null;
    startYear = selectedYear;
    endYear = selectedYear;
  } else if (decade) {
    const match = String(decade).match(/^(\d{4})–(\d{4})$/);
    if (!match) return null;
    startYear = Math.max(startYear, Number(match[1]));
    endYear = Math.min(endYear, Number(match[2]));
  }

  if (startYear > endYear) return null;
  return {
    startYear,
    endYear,
    startDate: `${startYear}-01-01`,
    endDate: `${endYear}-12-31`
  };
}

export function filterCompletedHistoryRecords(records, dateRange, { country, competition, team } = {}) {
  if (!dateRange) return [];
  return records.filter((row) => {
    const matchDate = row.match_date || "";
    const countryName = row.competitions?.countries?.name_en || "";
    const competitionName = row.competitions?.name_en || "";
    const home = row.home_team?.name_en || "";
    const away = row.away_team?.name_en || "";
    if (row.status?.toLowerCase() !== "finished") return false;
    if (matchDate < dateRange.startDate || matchDate > dateRange.endDate) return false;
    if (country && !countryName.toLowerCase().includes(country.toLowerCase())) return false;
    if (competition && !competitionName.toLowerCase().includes(competition.toLowerCase())) return false;
    if (team && !home.toLowerCase().includes(team.toLowerCase()) && !away.toLowerCase().includes(team.toLowerCase())) {
      return false;
    }
    return true;
  });
}

function mergeRecords(...recordGroups) {
  const unique = new Map();
  for (const row of recordGroups.flat()) {
    const key = [
      row.match_date,
      row.home_team?.name_en?.toLowerCase(),
      row.away_team?.name_en?.toLowerCase(),
      row.competitions?.name_en?.toLowerCase()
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

export async function fetchHistoricalRecords({ decade, year, country, competition, team } = {}) {
  const filters = { country, competition, team };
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
  let apiFootballRecords = [];
  let apiFootballError = "";
  if (year && competition?.trim()) {
    try {
      apiFootballRecords = filterCompletedHistoryRecords(
        await fetchApiFootballHistory({ year, country, competition }),
        dateRange,
        filters
      );
    } catch (error) {
      apiFootballError = error instanceof Error ? error.message : "Unknown API-Football error.";
    }
  }
  const externalRecords = mergeRecords(finishedTournamentRecords, apiFootballRecords);
  const client = await getSupabaseClient();
  if (!client) {
    if (externalRecords.length > 0) {
      return {
        records: externalRecords,
        coverageNote: [
          finishedTournamentRecords.length > 0
            ? `OpenFootball CC0: ${finishedTournamentRecords.length} tournament results`
            : "",
          apiFootballRecords.length > 0 ? `API-Football: ${apiFootballRecords.length} results` : "",
          apiFootballError ? `API-Football error: ${apiFootballError}` : ""
        ].filter(Boolean).join("; "),
        source: apiFootballRecords.length > 0 ? "api-football" : "openfootball"
      };
    }
    return {
      records: [],
      coverageNote: apiFootballError
        ? `API-Football history unavailable: ${apiFootballError}`
        : year && competition
          ? "API-Football returned no completed fixtures for this competition and year; historical coverage varies by league."
          : "Enter a specific year and competition to request available API-Football history.",
      source: "unconfigured"
    };
  }

  const storedApiHistory = await fetchStoredApiFootballHistory(client, dateRange, filters);
  const apiArchiveRecords = filterCompletedHistoryRecords(storedApiHistory.records, dateRange, filters);

  let query = client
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
    .gte("match_date", dateRange.startDate)
    .lte("match_date", dateRange.endDate)
    .limit(100);

  const { data, error } = await query;
  if (error || !data) {
    const availableRecords = mergeRecords(externalRecords, apiArchiveRecords);
    if (availableRecords.length > 0) {
      return {
        records: availableRecords,
        coverageNote: `Historical results shown from available sources. Supabase match query failed: ${error?.message || "no data returned"}.${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
        source: apiArchiveRecords.length > 0 || apiFootballRecords.length > 0 ? "api-football" : "openfootball"
      };
    }
    const openLigaRecords = filterCompletedHistoryRecords(
      await fetchOpenLigaHistory({ decade, year }),
      dateRange,
      filters
    );
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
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
  const filtered = mergeRecords(supabaseRecords, finishedTournamentRecords, apiFootballRecords, apiArchiveRecords);

  if (filtered.length === 0) {
    const openLigaRecords = filterCompletedHistoryRecords(
      await fetchOpenLigaHistory({ decade, year }),
      dateRange,
      filters
    );
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.${storedApiHistory.error ? ` API-Football archive query failed: ${storedApiHistory.error.message}` : ""}${apiFootballError ? ` API-Football error: ${apiFootballError}` : ""}`,
        source: "openligadb"
      };
    }
  }

  const sourceNotes = [];
  if (supabaseRecords.length > 0) sourceNotes.push(`${supabaseRecords.length} Supabase records`);
  if (apiArchiveRecords.length > 0) sourceNotes.push(`${apiArchiveRecords.length} API-Football archive results`);
  if (finishedTournamentRecords.length > 0) {
    sourceNotes.push(`${finishedTournamentRecords.length} OpenFootball CC0 World Cup and UEFA Euro records`);
  }
  if (apiFootballRecords.length > 0) sourceNotes.push(`${apiFootballRecords.length} API-Football results`);
  if (storedApiHistory.error) sourceNotes.push(`API-Football archive query failed: ${storedApiHistory.error.message}`);
  if (apiFootballError) sourceNotes.push(`API-Football error: ${apiFootballError}`);

  return {
    records: filtered,
    coverageNote: filtered.length === 0
      ? apiFootballError || storedApiHistory.error
        ? `No verified results found.${apiFootballError ? ` API-Football error: ${apiFootballError}` : ` API-Football archive query failed: ${storedApiHistory.error.message}`}`
        : year && competition
          ? "No completed API-Football fixtures found for this competition and year; historical coverage depends on the league."
          : "The global API-Football archive is being populated gradually. Its available seasons depend on the API plan; enter a year and competition to request a specific lookup."
      : `${sourceNotes.join("; ")} shown.`,
    source: apiArchiveRecords.length > 0 || apiFootballRecords.length > 0
      ? "supabase+api-football"
      : finishedTournamentRecords.length > 0
        ? "supabase+openfootball"
        : "supabase"
  };
}