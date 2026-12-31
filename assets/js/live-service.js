import { APP_CONFIG } from "./config.js";
import { getSupabaseClient } from "./supabase-client.js";
import { dedupedFetch } from "./cache-service.js";
import { DEMO_MATCHES } from "./match-service.js";

const SUPABASE_FUNCTIONS_URL = "https://nwxqwsoquzwybtkuyhjz.supabase.co/functions/v1/football-feed";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr";

async function fetchApiFootballLiveMatches() {
  const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?mode=live`, {
    headers: {
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      apikey: SUPABASE_PUBLISHABLE_KEY
    }
  });
  if (!response.ok) throw new Error(`API-Football proxy HTTP ${response.status}`);
  const payload = await response.json();
  return (payload.response || []).map((item) => ({
    id: `api-football-${item.fixture?.id}`,
    country: item.league?.country || "International",
    competition: item.league?.name || "Competition",
    category: item.league?.type || "domestic_league",
    home: item.teams?.home?.name || "TBD",
    away: item.teams?.away?.name || "TBD",
    homeCode: (item.teams?.home?.name || "HOM").slice(0, 3).toUpperCase(),
    awayCode: (item.teams?.away?.name || "AWY").slice(0, 3).toUpperCase(),
    homeScore: item.goals?.home ?? null,
    awayScore: item.goals?.away ?? null,
    status: normalizeMatchStatus(item.fixture?.status?.short),
    minute: item.fixture?.status?.elapsed ? `${item.fixture.status.elapsed}'` : "",
    kickoffAt: item.fixture?.date || null,
    time: "",
    isDemo: false,
    source: "api-football"
  }));
}

async function fetchOpenLigaLiveMatches() {
  const season = new Date().getUTCFullYear();
  const response = await fetch(`https://api.openligadb.de/getmatchdata/bl1/${season}`);
  if (!response.ok) throw new Error(`OpenLigaDB HTTP ${response.status}`);
  const rows = await response.json();
  const now = Date.now();

  return rows
    .filter((match) => {
      if (match.matchIsFinished) return false;
      const kickoff = Date.parse(match.matchDateTimeUTC || match.matchDateTime);
      return Number.isFinite(kickoff) && kickoff <= now && now - kickoff < 3 * 60 * 60 * 1000;
    })
    .map((match) => {
      const result = match.matchResults?.find((item) => item.resultName === "Endergebnis") ||
        match.matchResults?.[0];
      return {
        id: `openligadb-${match.matchID}`,
        country: "Germany",
        competition: match.leagueName || "Bundesliga",
        category: "domestic_league",
        home: match.team1?.teamName || "TBD",
        away: match.team2?.teamName || "TBD",
        homeCode: (match.team1?.teamName || "HOM").slice(0, 3).toUpperCase(),
        awayCode: (match.team2?.teamName || "AWY").slice(0, 3).toUpperCase(),
        homeScore: result?.pointsTeam1 ?? null,
        awayScore: result?.pointsTeam2 ?? null,
        status: "first_half",
        minute: "",
        kickoffAt: match.matchDateTimeUTC || match.matchDateTime || null,
        time: "",
        isDemo: false,
        source: "openligadb"
      };
    });
}

export const MATCH_STATUSES = [
  "scheduled",
  "not_started",
  "first_half",
  "halftime",
  "second_half",
  "extra_time",
  "penalty_shootout",
  "finished",
  "postponed",
  "cancelled",
  "suspended",
  "abandoned",
  "awarded",
  "unknown"
];

export function normalizeMatchStatus(rawStatus) {
  const s = String(rawStatus || "unknown").toLowerCase().trim();
  const map = {
    ns: "not_started",
    scheduled: "scheduled",
    "1h": "first_half",
    first_half: "first_half",
    in_play: "first_half",
    ht: "halftime",
    halftime: "halftime",
    paused: "halftime",
    "2h": "second_half",
    second_half: "second_half",
    live: "first_half",
    et: "extra_time",
    extra_time: "extra_time",
    pen: "penalty_shootout",
    penalty_shootout: "penalty_shootout",
    ft: "finished",
    finished: "finished",
    pst: "postponed",
    postponed: "postponed",
    canc: "cancelled",
    cancelled: "cancelled",
    susp: "suspended",
    suspended: "suspended",
    abd: "abandoned",
    abandoned: "abandoned",
    awd: "awarded",
    awarded: "awarded"
  };
  return MATCH_STATUSES.includes(s) ? s : (map[s] || "unknown");
}

export function isLiveStatus(status) {
  return ["first_half", "halftime", "second_half", "extra_time", "penalty_shootout"].includes(status);
}

export async function fetchLiveMatches({ ttlMs = APP_CONFIG.liveRefreshIntervalMs } = {}) {
  return dedupedFetch(
    "live_matches_feed",
    async () => {
      try {
        const apiFootballMatches = await fetchApiFootballLiveMatches();
        if (apiFootballMatches.length > 0) return apiFootballMatches;
      } catch (error) {
        console.warn("API-Football live feed unavailable:", error.message);
      }

      try {
        const openLigaMatches = await fetchOpenLigaLiveMatches();
        if (openLigaMatches.length > 0) return openLigaMatches;
      } catch (error) {
        console.warn("OpenLigaDB live feed unavailable:", error.message);
      }

      const client = await getSupabaseClient();
      if (!client) {
        return DEMO_MATCHES.map((m) => ({
          ...m,
          category: m.competition.includes("Champions League") ? "continental" : "domestic_league",
          status: m.status === "live" ? "second_half" : m.status
        }));
      }

      const { data, error } = await client
        .from("matches")
        .select(`
          id,
          match_date,
          kickoff_at,
          status,
          elapsed_minutes,
          competitions(name_en, type, countries(name_en)),
          home_team:teams!matches_home_team_id_fkey(name_en, short_name),
          away_team:teams!matches_away_team_id_fkey(name_en, short_name),
          match_scores(home_current_score, away_current_score, home_fulltime, away_fulltime)
        `)
        .in("status", ["first_half", "halftime", "second_half", "extra_time", "penalty_shootout", "live"])
        .limit(200);

      if (error || !data || data.length === 0) {
        return DEMO_MATCHES.map((m) => ({
          ...m,
          category: m.competition.includes("Champions League") ? "continental" : "domestic_league",
          status: m.status === "live" ? "second_half" : m.status
        }));
      }

      return data.map((row) => {
        const scoreObj = Array.isArray(row.match_scores) ? row.match_scores[0] : row.match_scores;
        return {
          id: row.id,
          country: row.competitions?.countries?.name_en || "International",
          competition: row.competitions?.name_en || "Competition",
          category: row.competitions?.type || "domestic_league",
          home: row.home_team?.name_en || "Home",
          away: row.away_team?.name_en || "Away",
          homeCode: (row.home_team?.short_name || row.home_team?.name_en || "HOM").slice(0, 3).toUpperCase(),
          awayCode: (row.away_team?.short_name || row.away_team?.name_en || "AWY").slice(0, 3).toUpperCase(),
          homeScore: scoreObj?.home_current_score ?? scoreObj?.home_fulltime ?? null,
          awayScore: scoreObj?.away_current_score ?? scoreObj?.away_fulltime ?? null,
          status: normalizeMatchStatus(row.status),
          minute: row.elapsed_minutes ? `${row.elapsed_minutes}'` : "",
          kickoffAt: row.kickoff_at,
          time: "",
          isDemo: false
        };
      });
    },
    ttlMs
  );
}

export async function subscribeToLiveMatchUpdates(onUpdate, onConnectionState) {
  const client = await getSupabaseClient();
  if (!client) {
    onConnectionState?.("demo-polling");
    return () => {};
  }

  let reconnectAttempts = 0;
  let reconnectTimer = null;
  let activeChannel = null;
  let disposed = false;

  const connect = () => {
    if (disposed) return;
    onConnectionState?.("connecting");

    activeChannel = client
      .channel(`live-match-scores-${Date.now()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_scores" },
        (payload) => onUpdate?.(payload)
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          reconnectAttempts = 0;
          onConnectionState?.("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          onConnectionState?.("reconnecting");
          const delay = Math.min(30000, 1000 * 2 ** reconnectAttempts);
          reconnectAttempts += 1;
          reconnectTimer = setTimeout(() => {
            if (activeChannel) client.removeChannel(activeChannel);
            connect();
          }, delay);
        }
      });
  };

  connect();

  return () => {
    disposed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (activeChannel) client.removeChannel(activeChannel);
  };
}