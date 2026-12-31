import { getSupabaseClient } from "./supabase-client.js";

const OPEN_LIGA_DB_URL = "https://api.openligadb.de";
const SUPABASE_FUNCTIONS_URL = "https://nwxqwsoquzwybtkuyhjz.supabase.co/functions/v1/football-feed";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr";

function normalizeApiFootballStatus(status) {
  const code = String(status || "").toUpperCase();
  if (["FT", "AET", "PEN", "AWD", "WO"].includes(code)) return "finished";
  if (["1H", "HT", "2H", "ET", "BT", "P", "LIVE"].includes(code)) return "live";
  if (["NS", "TBD", "SCHEDULED"].includes(code)) return "scheduled";
  return "scheduled";
}

function normalizeApiFootballMatches(payload) {
  return (payload.response || []).map((item) => ({
    id: `api-football-${item.fixture?.id}`,
    country: item.league?.country || "International",
    competition: item.league?.name || "Competition",
    home: item.teams?.home?.name || "TBD",
    away: item.teams?.away?.name || "TBD",
    homeCode: (item.teams?.home?.name || "HOM").slice(0, 3).toUpperCase(),
    awayCode: (item.teams?.away?.name || "AWY").slice(0, 3).toUpperCase(),
    homeScore: item.goals?.home ?? null,
    awayScore: item.goals?.away ?? null,
    status: normalizeApiFootballStatus(item.fixture?.status?.short),
    minute: item.fixture?.status?.elapsed ? `${item.fixture.status.elapsed}'` : "",
    kickoffAt: item.fixture?.date || null,
    time: "",
    isDemo: false,
    source: "api-football"
  }));
}

async function fetchApiFootballMatches(date) {
  const modes = date ? [{ mode: "date", date }] : [{ mode: "finished" }, { mode: "upcoming" }];
  const responses = await Promise.all(modes.map(async ({ mode, date: targetDate }) => {
    const query = new URLSearchParams({ mode });
    if (targetDate) query.set("date", targetDate);
    const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?${query}`, {
      headers: {
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        apikey: SUPABASE_PUBLISHABLE_KEY
      }
    });
    if (!response.ok) throw new Error(`API-Football proxy HTTP ${response.status}`);
    return normalizeApiFootballMatches(await response.json());
  }));
  const matches = responses.flat();
  return matches.filter((match, index, list) =>
    list.findIndex((candidate) => candidate.id === match.id) === index
  );
}

function normalizeOpenLigaMatches(rows) {
  return rows.map((match) => {
    const result = match.matchResults?.find((item) => item.resultName === "Endergebnis") ||
      match.matchResults?.[0];
    const kickoffAt = match.matchDateTimeUTC || match.matchDateTime || null;
    const kickoff = kickoffAt ? Date.parse(kickoffAt) : Number.NaN;
    const status = match.matchIsFinished ? "finished" : "scheduled";

    return {
      id: `openligadb-${match.matchID}`,
      country: "Germany",
      competition: match.leagueName || "Bundesliga",
      home: match.team1?.teamName || "TBD",
      away: match.team2?.teamName || "TBD",
      homeCode: (match.team1?.teamName || "HOM").slice(0, 3).toUpperCase(),
      awayCode: (match.team2?.teamName || "AWY").slice(0, 3).toUpperCase(),
      homeScore: result?.pointsTeam1 ?? null,
      awayScore: result?.pointsTeam2 ?? null,
      status,
      minute: "",
      kickoffAt,
      time: "",
      isDemo: false,
      source: "openligadb"
    };
  });
}

async function fetchOpenLigaMatches() {
  const season = new Date().getUTCFullYear();
  const response = await fetch(`${OPEN_LIGA_DB_URL}/getmatchdata/bl1/${season}`);
  if (!response.ok) throw new Error(`OpenLigaDB HTTP ${response.status}`);
  const rows = await response.json();
  return normalizeOpenLigaMatches(Array.isArray(rows) ? rows : []);
}

export const DEMO_MATCHES = [
  {
    id: "demo-1",
    country: "England",
    competition: "Premier League",
    home: "Arsenal",
    away: "Liverpool",
    homeCode: "ARS",
    awayCode: "LIV",
    homeScore: 2,
    awayScore: 1,
    status: "live",
    minute: "67'",
    kickoffAt: null,
    time: "20:00",
    isDemo: true
  },
  {
    id: "demo-2",
    country: "Spain",
    competition: "La Liga",
    home: "Real Madrid",
    away: "Barcelona",
    homeCode: "RMA",
    awayCode: "BAR",
    homeScore: 1,
    awayScore: 1,
    status: "live",
    minute: "42'",
    kickoffAt: null,
    time: "21:00",
    isDemo: true
  },
  {
    id: "demo-3",
    country: "Germany",
    competition: "Bundesliga",
    home: "Bayern München",
    away: "Borussia Dortmund",
    homeCode: "FCB",
    awayCode: "BVB",
    homeScore: 3,
    awayScore: 0,
    status: "finished",
    minute: "FT",
    kickoffAt: null,
    time: "18:30",
    isDemo: true
  },
  {
    id: "demo-4",
    country: "International",
    competition: "UEFA Champions League",
    home: "Paris Saint-Germain",
    away: "Inter Milan",
    homeCode: "PSG",
    awayCode: "INT",
    homeScore: null,
    awayScore: null,
    status: "upcoming",
    minute: "",
    kickoffAt: null,
    time: "22:45",
    isDemo: true
  }
];

export async function fetchMatches({ date } = {}) {
  try {
    const apiFootballMatches = await fetchApiFootballMatches(date);
    if (apiFootballMatches.length > 0) {
      return {
        matches: apiFootballMatches,
        source: "api-football",
        lastUpdated: new Date().toISOString()
      };
    }
  } catch (error) {
    console.warn("API-Football unavailable:", error.message);
  }

  try {
    const openLigaMatches = await fetchOpenLigaMatches();
    if (openLigaMatches.length > 0) {
      return {
        matches: date
          ? openLigaMatches.filter((match) => match.kickoffAt?.slice(0, 10) === date)
          : openLigaMatches,
        source: "openligadb",
        lastUpdated: new Date().toISOString()
      };
    }
  } catch (error) {
    console.warn("OpenLigaDB unavailable:", error.message);
  }

  const client = await getSupabaseClient();
  if (!client) {
    return { matches: DEMO_MATCHES, source: "demo", lastUpdated: new Date().toISOString() };
  }

  let query = client
    .from("matches")
    .select(`
      id,
      match_date,
      kickoff_at,
      status,
      elapsed_minutes,
      competitions(name_en, countries(name_en)),
      home_team:teams!matches_home_team_id_fkey(name_en, short_name),
      away_team:teams!matches_away_team_id_fkey(name_en, short_name),
      match_scores(home_current_score, away_current_score, home_fulltime, away_fulltime)
    `)
    .order("kickoff_at", { ascending: true })
    .limit(100);

  if (date) {
    query = query.eq("match_date", date);
  }

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    return { matches: DEMO_MATCHES, source: "demo-fallback", lastUpdated: new Date().toISOString() };
  }

  const normalized = data.map((row) => {
    const scoreObj = Array.isArray(row.match_scores) ? row.match_scores[0] : row.match_scores;
    const homeScore = scoreObj?.home_current_score ?? scoreObj?.home_fulltime ?? null;
    const awayScore = scoreObj?.away_current_score ?? scoreObj?.away_fulltime ?? null;
    return {
      id: row.id,
      country: row.competitions?.countries?.name_en || "International",
      competition: row.competitions?.name_en || "Competition",
      home: row.home_team?.name_en || "Home",
      away: row.away_team?.name_en || "Away",
      homeCode: (row.home_team?.short_name || row.home_team?.name_en || "HOM").slice(0, 3).toUpperCase(),
      awayCode: (row.away_team?.short_name || row.away_team?.name_en || "AWY").slice(0, 3).toUpperCase(),
      homeScore,
      awayScore,
      status: row.status || "scheduled",
      minute: row.elapsed_minutes ? `${row.elapsed_minutes}'` : "",
      kickoffAt: row.kickoff_at,
      time: "",
      isDemo: false
    };
  });

  return { matches: normalized, source: "supabase", lastUpdated: new Date().toISOString() };
}