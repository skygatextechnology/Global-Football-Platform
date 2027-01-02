import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { dedupedFetch } from "./cache-service.js";
import { getSupabaseClient } from "./supabase-client.js";
import { fetchMatches, mergeMatchSources } from "./match-service.js?v=spanish-league-live-fallback-v1";
import { fetchHighlightlyMatches } from "./highlightly-service.js?v=my-teams-source-fallback-v1";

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

export function selectLiveMatches(primaryResult, alternateMatches = []) {
  const primaryMatches = ["demo", "demo-fallback"].includes(primaryResult?.source)
    ? []
    : primaryResult?.matches || [];
  return mergeMatchSources(primaryMatches, alternateMatches)
    .filter((match) => isLiveStatus(match.status));
}

export async function fetchLiveMatches({ ttlMs = APP_CONFIG.liveRefreshIntervalMs } = {}) {
  return dedupedFetch(
    "live_matches_feed",
    async () => {
      try {
        const result = await fetchMatches({ includeLive: true });
        let alternateMatches = [];
        try {
          const today = new Date().toISOString().slice(0, 10);
          const alternate = await fetchHighlightlyMatches(today);
          alternateMatches = alternate.matches;
          if (alternate.errors || alternate.truncated) {
            console.warn("Highlightly live fixtures may be delayed or incomplete.");
          }
        } catch (error) {
          console.warn("Highlightly live fixtures unavailable:", error);
        }
        return selectLiveMatches(result, alternateMatches)
          .map((match) => ({
            ...match,
            category: match.category || "domestic_league"
          }));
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