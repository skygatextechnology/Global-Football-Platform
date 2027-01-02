import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { getSupabaseClient } from "./supabase-client.js";
import { dedupedFetch } from "./cache-service.js";
import { fetchOpenFootballHistoryYear } from "./history-service.js?v=persistent-provider-cache-v1";
import { safeTeamLogoUrl } from "./history-team-images.js?v=dashboard-images-v1";
import { fetchProviderData } from "./provider-data-service.js?v=persistent-provider-cache-v1";
import { fetchSportmonksMatches } from "./sportmonks-service.js?v=sportmonks-source-v1";

const SUPABASE_FUNCTIONS_URL = "https://nwxqwsoquzwybtkuyhjz.supabase.co/functions/v1/football-feed";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr";
const ESPN_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_HISTORY_CACHE_TTL_MS = 30 * 60 * 1000;
const UPCOMING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const ESPN_LEAGUES = [
  { id: "aus.1", country: "Australia" },
  { id: "jpn.1", country: "Japan" },
  { id: "ksa.1", country: "Saudi Arabia" },
  { id: "chn.1", country: "China" },
  { id: "ind.1", country: "India" },
  { id: "esp.1", country: "Spain" },
  { id: "tha.1", country: "Thailand" },
  { id: "afc.champions", country: "Asia" },
  { id: "usa.1", country: "United States" },
  { id: "mex.1", country: "Mexico" },
  { id: "crc.1", country: "Costa Rica" },
  { id: "hon.1", country: "Honduras" },
  { id: "gua.1", country: "Guatemala" },
  { id: "slv.1", country: "El Salvador" },
  { id: "concacaf.champions", country: "CONCACAF" }
];
const ESPN_UPCOMING_LEAGUES = [
  ...ESPN_LEAGUES,
  { id: "eng.1", country: "England" },
  { id: "eng.2", country: "England" },
  { id: "ger.1", country: "Germany" },
  { id: "ita.1", country: "Italy" },
  { id: "fra.1", country: "France" },
  { id: "ned.1", country: "Netherlands" },
  { id: "por.1", country: "Portugal" },
  { id: "sco.1", country: "Scotland" },
  { id: "bel.1", country: "Belgium" },
  { id: "tur.1", country: "Turkey" },
  { id: "bra.1", country: "Brazil" },
  { id: "arg.1", country: "Argentina" },
  { id: "uefa.champions", country: "Europe" },
  { id: "uefa.europa", country: "Europe" }
];
const providerRetryAfter = new Map();

async function fetchProviderWithCooldown(name, fetcher, cooldownMs) {
  const retryAfter = providerRetryAfter.get(name) || 0;
  if (retryAfter > Date.now()) return [];
  try {
    const matches = await fetcher();
    providerRetryAfter.delete(name);
    return matches;
  } catch (error) {
    providerRetryAfter.set(name, Date.now() + cooldownMs);
    throw error;
  }
}

export function normalizeFootballDataMatches(payload) {
  const statusMap = {
    FINISHED: "finished",
    IN_PLAY: "live",
    PAUSED: "halftime",
    SCHEDULED: "scheduled",
    TIMED: "timed",
    POSTPONED: "postponed",
    SUSPENDED: "suspended",
    CANCELED: "cancelled",
    AWARDED: "awarded"
  };

  return (payload.matches || []).map((item) => ({
    id: `football-data-${item.id}`,
    country: item.area?.name || "International",
    competition: item.competition?.name || "Competition",
    home: item.homeTeam?.name || "TBD",
    away: item.awayTeam?.name || "TBD",
    homeCode: item.homeTeam?.tla || (item.homeTeam?.name || "HOM").slice(0, 3).toUpperCase(),
    awayCode: item.awayTeam?.tla || (item.awayTeam?.name || "AWY").slice(0, 3).toUpperCase(),
    homeLogo: safeTeamLogoUrl(item.homeTeam?.crest),
    awayLogo: safeTeamLogoUrl(item.awayTeam?.crest),
    homeScore: item.score?.fullTime?.home ?? null,
    awayScore: item.score?.fullTime?.away ?? null,
    status: statusMap[item.status] || "scheduled",
    minute: "",
    kickoffAt: item.utcDate || null,
    time: "",
    stadium: item.venue || null,
    referee: item.referees?.find((referee) => referee.type === "REFEREE")?.name || null,
    isDemo: false,
    source: "football-data.org"
  }));
}

function normalizeEspnScore(score) {
  if (score === null || score === undefined || score === "") return null;
  const parsed = Number(score);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeEspnMatches(payload, league) {
  const leagueName = payload.leagues?.[0]?.name || league.id;
  return (payload.events || []).flatMap((event) => {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const home = competitors.find((competitor) => competitor.homeAway === "home");
    const away = competitors.find((competitor) => competitor.homeAway === "away");
    if (!home?.team || !away?.team) return [];

    const statusDetails = competition.status || event.status || {};
    const statusType = statusDetails.type || {};
    const statusName = String(statusType.name || "").toUpperCase();
    const state = String(statusType.state || "").toLowerCase();
    const status = statusName.includes("POSTPONED")
      ? "postponed"
      : statusName.includes("CANCELED")
        ? "cancelled"
        : statusType.completed || state === "post"
          ? "finished"
          : state === "in"
            ? "live"
            : "scheduled";

    return [{
      id: `espn-${event.id}`,
      country: league.country,
      competition: leagueName,
      home: home.team.displayName || home.team.name || "TBD",
      away: away.team.displayName || away.team.name || "TBD",
      homeCode: home.team.abbreviation || (home.team.displayName || "HOM").slice(0, 3).toUpperCase(),
      awayCode: away.team.abbreviation || (away.team.displayName || "AWY").slice(0, 3).toUpperCase(),
      homeLogo: safeTeamLogoUrl(home.team.logo),
      awayLogo: safeTeamLogoUrl(away.team.logo),
      homeScore: normalizeEspnScore(home.score),
      awayScore: normalizeEspnScore(away.score),
      status,
      minute: status === "live" ? statusDetails.displayClock || "" : "",
      kickoffAt: event.date || competition.date || null,
      time: "",
      espnLeague: league.id,
      isDemo: false,
      source: "ESPN"
    }];
  });
}

async function fetchEspnScoreboard(league, date, signal) {
  try {
    const payload = await fetchProviderData({
      provider: "espn",
      resource: "scoreboard",
      league: league.id,
      date
    }, { signal });
    if (!Array.isArray(payload.events)) throw new Error(`ESPN ${league.id} returned an invalid scoreboard`);
    return payload;
  } catch (proxyError) {
    const proxyMessage = proxyError instanceof Error ? proxyError.message : String(proxyError);
    if (!/HTTP 403\b/.test(proxyMessage)) throw proxyError;

    const url = new URL(`${ESPN_URL}/${encodeURIComponent(league.id)}/scoreboard`);
    url.search = new URLSearchParams({ dates: date, limit: "1000" }).toString();
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`Direct ESPN HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload.events)) throw new Error(`ESPN ${league.id} returned an invalid direct scoreboard`);
      return payload;
    } catch (directError) {
      const directMessage = directError instanceof Error ? directError.message : String(directError);
      throw new Error(`ESPN proxy denied the request (${proxyMessage}); direct ESPN fallback failed (${directMessage})`);
    }
  }
}

export async function fetchEspnLeagueMatches(league, date, cacheTtlMs, live = false) {
  const dateKey = date.replace(/-/g, "");
  return dedupedFetch(
    `espn_matches_${league.id}_${dateKey}${live ? "_live" : ""}`,
    async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const payload = await fetchEspnScoreboard(league, dateKey, controller.signal);
        return normalizeEspnMatches(payload, league);
      } finally {
        clearTimeout(timeout);
      }
    },
    cacheTtlMs
  );
}

export function getEspnHistoryWindow(now) {
  const today = now.toISOString().slice(0, 10);
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - 10);
  const from = start.toISOString().slice(0, 10);
  const yesterday = new Date(now);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return {
    from,
    today,
    months: [...new Set([from.slice(0, 7), yesterday.toISOString().slice(0, 7)])]
  };
}

export function filterEspnHistory(matches, window) {
  return matches.filter((match) => {
    const matchDate = match.kickoffAt?.slice(0, 10);
    return match.status === "finished" && matchDate >= window.from && matchDate < window.today;
  });
}

export function getUpcomingWindow(now = new Date()) {
  const start = now.getTime();
  const end = start + UPCOMING_WINDOW_MS;
  return {
    start,
    end,
    months: [...new Set([new Date(start).toISOString().slice(0, 7), new Date(end - 1).toISOString().slice(0, 7)])]
  };
}

export function isUpcomingMatch(match, window) {
  if (!["scheduled", "not_started", "upcoming", "timed"].includes(match.status)) return false;
  const kickoff = match.kickoffAt ? Date.parse(match.kickoffAt) : Number.NaN;
  return Number.isFinite(kickoff) && kickoff >= window.start && kickoff < window.end;
}

export async function fetchUpcomingMatches(now = new Date()) {
  const window = getUpcomingWindow(now);
  const requests = window.months.flatMap((month) =>
    ESPN_UPCOMING_LEAGUES.map((league) => ({
      name: `ESPN ${league.id} (${month})`,
      fetch: () => fetchEspnLeagueMatches(league, month, ESPN_HISTORY_CACHE_TTL_MS)
    }))
  );
  requests.push({ name: "OpenLigaDB", fetch: fetchOpenLigaMatches });
  const results = await Promise.allSettled(requests.map((request) => request.fetch()));
  const groups = [];
  const errors = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      groups.push(result.value.data.filter((match) => isUpcomingMatch(match, window)));
      if (result.value.stale) {
        console.warn(`${requests[index].name} upcoming fixtures are cached and may be stale:`, result.value.error || "retry pending");
        errors.push(requests[index].name);
      }
    } else {
      const error = result.reason instanceof Error ? result.reason.message : String(result.reason);
      console.warn(`${requests[index].name} upcoming fixtures unavailable:`, error);
      errors.push(requests[index].name);
    }
  });
  return { matches: mergeMatchSources(...groups), errors, available: errors.length < requests.length };
}

async function fetchEspnMatches(date, includeLive = false) {
  const window = getEspnHistoryWindow(new Date());
  const todayKey = window.today.replace(/-/g, "");
  const dates = date
    ? [{ value: date, cacheTtlMs: APP_CONFIG.providerRefreshIntervalMs }]
    : [
        ...window.months.map((month) => ({ value: month, cacheTtlMs: ESPN_HISTORY_CACHE_TTL_MS, history: true })),
        {
          value: window.today,
          cacheTtlMs: includeLive ? APP_CONFIG.liveRefreshIntervalMs : APP_CONFIG.providerRefreshIntervalMs
        }
      ];
  const requests = dates.flatMap(({ value, cacheTtlMs }) =>
    ESPN_LEAGUES.map((league) => fetchEspnLeagueMatches(
      league,
      value,
      includeLive && value.replace(/-/g, "") === todayKey ? APP_CONFIG.liveRefreshIntervalMs : cacheTtlMs,
      includeLive && value.replace(/-/g, "") === todayKey
    ))
  );
  const results = await Promise.allSettled(requests);
  const matches = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      const period = dates[Math.floor(index / ESPN_LEAGUES.length)];
      const data = result.value.data;
      matches.push(...(period.history ? filterEspnHistory(data, window) : data));
      return;
    }

    const league = ESPN_LEAGUES[index % ESPN_LEAGUES.length];
    const error = result.reason;
    console.warn(`ESPN ${league.id} unavailable:`, error instanceof Error ? error.message : error);
  });

  return matches;
}

async function fetchFootballDataMatches(date) {
  const query = new URLSearchParams({ mode: "football-data" });
  if (date) query.set("date", date);
  const { data } = await dedupedFetch(
    `football_data_matches_${date || "recent"}`,
    async () => {
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?${query}`, {
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
          apikey: SUPABASE_PUBLISHABLE_KEY
        }
      });
      if (!response.ok) throw new Error(`football-data.org proxy HTTP ${response.status}`);
      return normalizeFootballDataMatches(await response.json());
    },
    APP_CONFIG.matchRefreshIntervalMs
  );
  return data;
}

async function fetchSportApiMatches(date) {
  const { data } = await dedupedFetch(
    `sportapi_matches_${date || "recent"}`,
    async () => {
      const url = new URL(`${APP_CONFIG.supabaseUrl}/functions/v1/sportapi-feed`);
      if (date) url.searchParams.set("date", date);
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
          apikey: APP_CONFIG.supabaseAnonKey
        }
      });
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.matches)) {
        throw new Error(payload.error || `SportAPI feed HTTP ${response.status}`);
      }
      if (payload.warnings?.length) console.warn("SportAPI:", payload.warnings.join("; "));
      const today = new Date().toISOString().slice(0, 10);
      return payload.matches.filter((match) =>
        date ? match.matchDate === date : match.matchDate === today || match.status === "finished"
      );
    },
    APP_CONFIG.providerRefreshIntervalMs
  );
  return data;
}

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
    homeLogo: safeTeamLogoUrl(item.teams?.home?.logo),
    awayLogo: safeTeamLogoUrl(item.teams?.away?.logo),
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

async function fetchApiFootballMatchesUncached(date) {
  const modes = date ? [{ mode: "date", date }] : [{ mode: "finished" }, { mode: "upcoming" }];
  const responses = await Promise.all(modes.map(async ({ mode, date: targetDate }) => {
    const query = new URLSearchParams({ mode });
    if (targetDate) query.set("date", targetDate);
    const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?${query}`, {
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        apikey: SUPABASE_PUBLISHABLE_KEY
      }
    });
    if (!response.ok) throw new Error(`API-Football proxy HTTP ${response.status}`);
    return normalizeApiFootballMatches(await response.json());
  }));
  const matches = responses.flat();
  const deduplicated = matches.filter((match, index, list) =>
    list.findIndex((candidate) => candidate.id === match.id) === index
  );
  if (date) return deduplicated;

  const now = Date.now();
  const finishedWindowStart = now - (10 * 24 * 60 * 60 * 1000);
  return deduplicated.filter((match) => {
    if (match.status !== "finished") return true;
    const kickoff = match.kickoffAt ? Date.parse(match.kickoffAt) : Number.NaN;
    return !Number.isFinite(kickoff) || (kickoff >= finishedWindowStart && kickoff <= now);
  });
}

async function fetchApiFootballMatches(date) {
  const { data } = await dedupedFetch(
    `api_football_matches_${date || "recent"}`,
    () => fetchApiFootballMatchesUncached(date),
    APP_CONFIG.apiFootballRefreshIntervalMs
  );
  return data;
}

export async function fetchApiFootballLiveMatches() {
  const { data } = await dedupedFetch(
    "api_football_live_matches",
    async () => {
      const query = new URLSearchParams({ mode: "live" });
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?${query}`, {
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
          apikey: SUPABASE_PUBLISHABLE_KEY
        }
      });
      if (!response.ok) throw new Error(`API-Football live proxy HTTP ${response.status}`);
      return normalizeApiFootballMatches(await response.json());
    },
    APP_CONFIG.liveRefreshIntervalMs
  );
  return data;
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
      homeLogo: safeTeamLogoUrl(match.team1?.teamIconUrl),
      awayLogo: safeTeamLogoUrl(match.team2?.teamIconUrl),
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

async function fetchOpenLigaMatchesUncached() {
  const now = new Date();
  const season = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const rows = await fetchProviderData({
      provider: "openligadb",
      resource: "matches",
      shortcut: "bl1",
      season
    }, { signal: controller.signal });
    if (!Array.isArray(rows)) throw new Error("OpenLigaDB returned an invalid match list");
    return normalizeOpenLigaMatches(rows);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOpenLigaMatches() {
  return dedupedFetch(
    "openligadb_matches",
    fetchOpenLigaMatchesUncached,
    APP_CONFIG.providerRefreshIntervalMs
  );
}

async function fetchOpenFootballMatches(date) {
  const year = date ? Number(date.slice(0, 4)) : new Date().getUTCFullYear();
  const records = await fetchOpenFootballHistoryYear(year);
  const today = new Date().toISOString().slice(0, 10);
  const start = date || new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const end = date || today;
  return records
    .filter((record) => record.status === "finished" &&
      record.match_date >= start && record.match_date <= end)
    .map((record) => {
      const score = Array.isArray(record.match_scores) ? record.match_scores[0] : record.match_scores;
      const home = record.home_team?.name_en || "Home";
      const away = record.away_team?.name_en || "Away";
      return {
        id: record.id,
        country: record.competitions?.countries?.name_en || "International",
        competition: record.competitions?.name_en || "Competition",
        home,
        away,
        homeCode: home.slice(0, 3).toUpperCase(),
        awayCode: away.slice(0, 3).toUpperCase(),
        homeScore: score?.home_fulltime ?? null,
        awayScore: score?.away_fulltime ?? null,
        status: "finished",
        minute: "FT",
        kickoffAt: null,
        matchDate: record.match_date,
        time: "",
        isDemo: false,
        source: "openfootball"
      };
    });
}

function normalizeMatchPart(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const MATCH_TEAM_ALIASES = new Map([
  ["leedsunited", "leeds"]
]);

function normalizeMatchTeam(value) {
  const normalized = normalizeMatchPart(value);
  return MATCH_TEAM_ALIASES.get(normalized) || normalized;
}

function getMatchKey(match) {
  const date = match.kickoffAt?.slice(0, 10) || match.matchDate || "";
  const home = normalizeMatchTeam(match.home);
  const away = normalizeMatchTeam(match.away);
  return date && home && away ? `${date}|${home}|${away}` : `id:${match.id}`;
}

const MATCH_STATUS_PRIORITY = {
  scheduled: 1,
  timed: 1,
  not_started: 1,
  first_half: 2,
  halftime: 2,
  second_half: 2,
  extra_time: 2,
  penalty_shootout: 2,
  live: 2,
  awarded: 3,
  finished: 3
};

export function mergeMatchSources(...groups) {
  const matches = new Map();
  for (const match of groups.flat()) {
    const key = getMatchKey(match);
    const existing = matches.get(key);
    if (!existing) {
      matches.set(key, { ...match, sources: match.source ? [match.source] : [] });
      continue;
    }

    const preferIncoming =
      (MATCH_STATUS_PRIORITY[match.status] || 0) > (MATCH_STATUS_PRIORITY[existing.status] || 0);
    const preferred = preferIncoming ? match : existing;
    matches.set(key, {
      ...existing,
      ...preferred,
      homeScore: preferred.homeScore ?? existing.homeScore ?? match.homeScore,
      awayScore: preferred.awayScore ?? existing.awayScore ?? match.awayScore,
      homeLogo: preferred.homeLogo || existing.homeLogo || match.homeLogo || "",
      awayLogo: preferred.awayLogo || existing.awayLogo || match.awayLogo || "",
      sources: [...new Set([...(existing.sources || []), ...(match.source ? [match.source] : [])])]
    });
  }
  return [...matches.values()];
}

async function fetchSupabaseMatches(date) {
  const client = await getSupabaseClient();
  if (!client) return [];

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
  } else {
    const finishedStart = new Date();
    finishedStart.setUTCDate(finishedStart.getUTCDate() - 10);
    const upcomingEnd = new Date();
    upcomingEnd.setUTCDate(upcomingEnd.getUTCDate() + 14);
    query = query
      .gte("match_date", finishedStart.toISOString().slice(0, 10))
      .lte("match_date", upcomingEnd.toISOString().slice(0, 10));
  }

  const { data, error } = await query;
  if (error) throw new Error(`Supabase matches query failed: ${error.message}`);
  if (!data) return [];

  return data.map((row) => {
    const scoreObj = Array.isArray(row.match_scores) ? row.match_scores[0] : row.match_scores;
    return {
      id: row.id,
      country: row.competitions?.countries?.name_en || "International",
      competition: row.competitions?.name_en || "Competition",
      home: row.home_team?.name_en || "Home",
      away: row.away_team?.name_en || "Away",
      homeCode: (row.home_team?.short_name || row.home_team?.name_en || "HOM").slice(0, 3).toUpperCase(),
      awayCode: (row.away_team?.short_name || row.away_team?.name_en || "AWY").slice(0, 3).toUpperCase(),
      homeScore: scoreObj?.home_current_score ?? scoreObj?.home_fulltime ?? null,
      awayScore: scoreObj?.away_current_score ?? scoreObj?.away_fulltime ?? null,
      status: row.status || "scheduled",
      minute: row.elapsed_minutes ? `${row.elapsed_minutes}'` : "",
      kickoffAt: row.kickoff_at,
      time: "",
      isDemo: false,
      source: "supabase"
    };
  });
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

export async function fetchMatches({ date, includeLive = false } = {}) {
  const providers = [
    {
      name: "API-Football",
      fetch: () => fetchProviderWithCooldown(
        `API-Football:${date || "recent"}`,
        () => fetchApiFootballMatches(date),
        APP_CONFIG.apiFootballRefreshIntervalMs
      )
    },
    {
      name: "API-Football Live",
      fetch: () => includeLive && !date
        ? fetchProviderWithCooldown(
          "API-Football Live",
          fetchApiFootballLiveMatches,
          APP_CONFIG.liveRefreshIntervalMs
        )
        : Promise.resolve([])
    },
    {
      name: "Sportmonks",
      fetch: () => fetchProviderWithCooldown(
        `Sportmonks:${includeLive ? "live:" : ""}${date || "recent"}`,
        () => fetchSportmonksMatches({ date, includeLive }),
        includeLive ? APP_CONFIG.liveRefreshIntervalMs : APP_CONFIG.providerRefreshIntervalMs
      )
    },
    {
      name: "football-data.org",
      fetch: () => fetchProviderWithCooldown(
        `football-data.org:${date || "recent"}`,
        () => fetchFootballDataMatches(date),
        APP_CONFIG.providerRefreshIntervalMs
      )
    },
    {
      name: "SportAPI",
      fetch: () => fetchProviderWithCooldown(
        `SportAPI:${date || "recent"}`,
        () => fetchSportApiMatches(date),
        APP_CONFIG.providerRefreshIntervalMs
      )
    },
    {
      name: "ESPN",
      fetch: () => fetchProviderWithCooldown(
        `ESPN:${includeLive ? "live:" : ""}${date || "recent"}`,
        () => fetchEspnMatches(date, includeLive),
        includeLive ? APP_CONFIG.liveRefreshIntervalMs : APP_CONFIG.providerRefreshIntervalMs
      )
    },
    {
      name: "OpenFootball",
      fetch: () => fetchProviderWithCooldown(
        `OpenFootball:${date || "recent"}`,
        () => fetchOpenFootballMatches(date),
        APP_CONFIG.providerRefreshIntervalMs
      )
    },
    {
      name: "OpenLigaDB",
      fetch: () => fetchProviderWithCooldown("OpenLigaDB", async () => {
        const { data: matches } = await fetchOpenLigaMatches();
        if (date) return matches.filter((match) => match.kickoffAt?.slice(0, 10) === date);

        const today = new Date().toISOString().slice(0, 10);
        const finishedFrom = new Date();
        finishedFrom.setUTCDate(finishedFrom.getUTCDate() - 10);
        const dateFrom = finishedFrom.toISOString().slice(0, 10);
        return matches.filter((match) => {
          const matchDate = match.kickoffAt?.slice(0, 10);
          return matchDate && matchDate >= dateFrom && matchDate <= today;
        });
      }, APP_CONFIG.providerRefreshIntervalMs)
    },
    {
      name: "Supabase",
      fetch: () => fetchProviderWithCooldown(`Supabase:${date || "recent"}`, async () => {
        const { data } = await dedupedFetch(
          `supabase_matches_${date || "recent"}`,
          () => fetchSupabaseMatches(date),
          APP_CONFIG.matchRefreshIntervalMs
        );
        return data;
      }, APP_CONFIG.matchRefreshIntervalMs)
    }
  ];
  const results = await Promise.allSettled(providers.map((provider) => provider.fetch()));
  const sourceGroups = [];
  const activeSources = [];

  results.forEach((result, index) => {
    if (result.status === "rejected") {
      const error = result.reason;
      console.warn(`${providers[index].name} unavailable:`, error instanceof Error ? error.message : error);
      return;
    }
    if (result.value.length > 0) {
      sourceGroups.push(result.value);
      activeSources.push(providers[index].name);
    }
  });

  const matches = mergeMatchSources(...sourceGroups);
  if (matches.length === 0) {
    return {
      matches: DEMO_MATCHES,
      source: sourceGroups.length === 0 ? "demo-fallback" : "demo",
      lastUpdated: new Date().toISOString()
    };
  }

  return {
    matches,
    source: activeSources.length > 1 ? "combined" : activeSources[0],
    sources: activeSources,
    lastUpdated: new Date().toISOString()
  };
}