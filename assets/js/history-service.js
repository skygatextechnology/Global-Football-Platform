import { APP_CONFIG } from "./config.js";
import { getSupabaseClient } from "./supabase-client.js";

const TOURNAMENT_HISTORY_START = 1960;
const TOURNAMENT_HISTORY_END = 1999;
let tournamentArchivePromise;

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

async function fetchTournamentHistory({ decade, year, country, competition, team }) {
  const dateRange = getHistoryDateRange({ decade, year });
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
    const countryName = row.competitions?.countries?.name_en || "";
    const competitionName = row.competitions?.name_en || "";
    const home = row.home_team?.name_en || "";
    const away = row.away_team?.name_en || "";
    if (matchYear < dateRange.startYear || matchYear > dateRange.endYear) return false;
    if (country && !countryName.toLowerCase().includes(country.toLowerCase())) return false;
    if (competition && !competitionName.toLowerCase().includes(competition.toLowerCase())) return false;
    if (team && !home.toLowerCase().includes(team.toLowerCase()) && !away.toLowerCase().includes(team.toLowerCase())) {
      return false;
    }
    return true;
  });
}

function filterSupabaseRecords(records, { country, competition, team }) {
  return records.filter((row) => {
    const countryName = row.competitions?.countries?.name_en || "";
    const competitionName = row.competitions?.name_en || "";
    const home = row.home_team?.name_en || "";
    const away = row.away_team?.name_en || "";
    if (country && !countryName.toLowerCase().includes(country.toLowerCase())) return false;
    if (competition && !competitionName.toLowerCase().includes(competition.toLowerCase())) return false;
    if (team && !home.toLowerCase().includes(team.toLowerCase()) && !away.toLowerCase().includes(team.toLowerCase())) {
      return false;
    }
    return true;
  });
}

export function getHistoryDateRange({ decade, year } = {}) {
  const currentYear = new Date().getFullYear();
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
    endDate: `${endYear}-12-31`
  };
}

export function filterCompletedHistoryRecords(records, dateRange) {
  if (!dateRange) return [];
  return records.filter((row) => {
    const matchDate = row.match_date || "";
    return row.status?.toLowerCase() === "finished" &&
      matchDate >= dateRange.startDate &&
      matchDate <= dateRange.endDate;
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
  const tournamentRecords = await fetchTournamentHistory({ decade, year, ...filters });
  const finishedTournamentRecords = filterCompletedHistoryRecords(tournamentRecords, dateRange);
  const client = await getSupabaseClient();
  if (!client) {
    if (finishedTournamentRecords.length > 0) {
      return {
        records: finishedTournamentRecords,
        coverageNote: `OpenFootball CC0: ${finishedTournamentRecords.length} FIFA World Cup and UEFA European Championship results shown.`,
        source: "openfootball"
      };
    }
    return {
      records: [],
      coverageNote: "Data unavailable - connect Supabase to load additional historical matches.",
      source: "unconfigured"
    };
  }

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
    if (finishedTournamentRecords.length > 0) {
      return {
        records: finishedTournamentRecords,
        coverageNote: `OpenFootball CC0: ${finishedTournamentRecords.length} FIFA World Cup and UEFA European Championship results shown. Supabase query failed: ${error?.message || "no data returned"}.`,
        source: "openfootball"
      };
    }
    const openLigaRecords = filterCompletedHistoryRecords(
      await fetchOpenLigaHistory({ decade, year }),
      dateRange
    );
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.`,
        source: "openligadb"
      };
    }
    return {
      records: [],
      coverageNote: `Data unavailable: ${error?.message || "the historical archive query failed"}.`,
      source: "error"
    };
  }

  const supabaseRecords = filterSupabaseRecords(filterCompletedHistoryRecords(data, dateRange), filters);
  const filtered = mergeRecords(supabaseRecords, finishedTournamentRecords);

  if (filtered.length === 0) {
    const openLigaRecords = filterCompletedHistoryRecords(
      await fetchOpenLigaHistory({ decade, year }),
      dateRange
    );
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.`,
        source: "openligadb"
      };
    }
  }

  const sourceNotes = [];
  if (supabaseRecords.length > 0) sourceNotes.push(`${supabaseRecords.length} Supabase records`);
  if (finishedTournamentRecords.length > 0) {
    sourceNotes.push(`${finishedTournamentRecords.length} OpenFootball CC0 World Cup and UEFA Euro records`);
  }

  return {
    records: filtered,
    coverageNote: filtered.length === 0
      ? "No verified records for these filters. The imported archive includes available FIFA World Cup and UEFA European Championship results from 1960–1999."
      : `${sourceNotes.join("; ")} shown.`,
    source: finishedTournamentRecords.length > 0 ? "supabase+openfootball" : "supabase"
  };
}