import { fetchProviderData } from "./provider-data-service.js";
import { safeTeamLogoUrl } from "./history-team-images.js";

function normalizeStatus(state) {
  const value = String(state || "").toUpperCase().replace(/[\s-]+/g, "_");
  if (/^(FT|AET|FT_PEN|FINISHED|AFTER_EXTRA_TIME|AFTER_PENALTIES)/.test(value)) return "finished";
  if (/^(HT|HALF_TIME|HALFTIME|BREAK_TIME)/.test(value)) return "halftime";
  if (/^(INPLAY|LIVE|1ST_HALF|2ND_HALF|EXTRA_TIME|ET|PENALTY_SHOOTOUT|PEN)/.test(value)) {
    if (value.includes("EXTRA_TIME")) return "extra_time";
    if (value.includes("PENALTY")) return "penalty_shootout";
    if (value.includes("1ST_HALF")) return "first_half";
    if (value.includes("2ND_HALF")) return "second_half";
    return "live";
  }
  if (/^(NS|NOT_STARTED|SCHEDULED|TBD)/.test(value)) return "scheduled";
  if (/^(PST|POSTPONED)/.test(value)) return "postponed";
  if (/^(CANC|CANCELLED|CANCELED)/.test(value)) return "cancelled";
  if (/^(SUSP|SUSPENDED)/.test(value)) return "suspended";
  if (/^(ABD|ABANDONED)/.test(value)) return "abandoned";
  if (/^(AWD|AWARDED|WO)/.test(value)) return "awarded";
  return "unknown";
}

function normalizeScore(scores, participant) {
  const current = scores.find((entry) =>
    entry?.description === "CURRENT" && entry.score?.participant === participant
  );
  const value = current?.score?.goals;
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function getKickoff(row) {
  const timestamp = Number(row.starting_at_timestamp);
  if (Number.isSafeInteger(timestamp) && timestamp > 0) {
    return new Date(timestamp * 1000).toISOString();
  }
  if (typeof row.starting_at !== "string") return null;
  const parsed = Date.parse(`${row.starting_at.replace(" ", "T")}Z`);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function getMinute(periods) {
  if (!Array.isArray(periods)) return "";
  const current = periods.find((period) => period?.ticking === true);
  const minute = Number(current?.minutes);
  return Number.isSafeInteger(minute) && minute >= 0 ? `${minute}'` : "";
}

export function normalizeSportmonksMatches(payload) {
  if (!Array.isArray(payload?.data)) throw new Error("Sportmonks returned an invalid fixture list");

  return payload.data.flatMap((row) => {
    const participants = Array.isArray(row?.participants) ? row.participants : [];
    const home = participants.find((team) => team?.meta?.location === "home");
    const away = participants.find((team) => team?.meta?.location === "away");
    const kickoffAt = getKickoff(row || {});
    if (!Number.isSafeInteger(row?.id) || row.id < 1 ||
        typeof home?.name !== "string" || !home.name.trim() ||
        typeof away?.name !== "string" || !away.name.trim() || !kickoffAt) {
      return [];
    }

    const status = normalizeStatus(row.state?.developer_name || row.state?.short_name || row.state?.name);
    const currentScores = Array.isArray(row.scores) ? row.scores : [];
    const matchDate = kickoffAt.slice(0, 10);
    return [{
      id: `sportmonks-${row.id}`,
      country: row.league?.country?.name || row.country?.name || "International",
      competition: row.league?.name || "Competition",
      home: home.name,
      away: away.name,
      homeCode: home.short_code || home.name.slice(0, 3).toUpperCase(),
      awayCode: away.short_code || away.name.slice(0, 3).toUpperCase(),
      homeLogo: safeTeamLogoUrl(home.image_path),
      awayLogo: safeTeamLogoUrl(away.image_path),
      homeScore: normalizeScore(currentScores, "home"),
      awayScore: normalizeScore(currentScores, "away"),
      status,
      minute: getMinute(row.periods),
      kickoffAt,
      matchDate,
      time: "",
      isDemo: false,
      source: "Sportmonks"
    }];
  });
}

export async function fetchSportmonksMatches({ date, includeLive = false } = {}) {
  const fixtures = await fetchProviderData({
    provider: "sportmonks",
    resource: "fixtures",
    ...(date ? { date } : {})
  });
  const matches = normalizeSportmonksMatches(fixtures);
  const today = new Date().toISOString().slice(0, 10);
  if (!includeLive || (date && date !== today)) return matches;

  try {
    const live = await fetchProviderData({ provider: "sportmonks", resource: "live" });
    return [...normalizeSportmonksMatches(live), ...matches];
  } catch (error) {
    console.warn("Sportmonks live matches unavailable:", error);
    return matches;
  }
}
