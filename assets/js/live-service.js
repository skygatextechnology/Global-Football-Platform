import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { dedupedFetch } from "./cache-service.js";
import { getSupabaseClient } from "./supabase-client.js";
import { DEMO_MATCHES, fetchMatches } from "./match-service.js?v=spanish-league-live-fallback-v1";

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
  return ["live", "first_half", "halftime", "second_half", "extra_time", "penalty_shootout"].includes(status);
}

export async function fetchLiveMatches({ ttlMs = APP_CONFIG.liveRefreshIntervalMs } = {}) {
  return dedupedFetch(
    "live_matches_feed",
    async () => {
      try {
        const result = await fetchMatches({ includeLive: true });
        const liveMatches = result.matches
          .filter((match) => isLiveStatus(match.status))
          .map((match) => ({
            ...match,
            category: match.category || "domestic_league"
          }));
        if (liveMatches.length > 0) return liveMatches;

        if (result.source === "demo" || result.source === "demo-fallback") {
          return DEMO_MATCHES.map((match) => ({
            ...match,
            category: match.competition.includes("Champions League") ? "continental" : "domestic_league",
            status: match.status === "live" ? "second_half" : match.status
          }));
        }
        return [];
      } catch (error) {
        console.error("Unable to refresh live matches:", error);
        throw error;
      }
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