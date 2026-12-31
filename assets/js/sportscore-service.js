import { dedupedFetch } from "./cache-service.js";
import { safeTeamLogoUrl } from "./history-team-images.js?v=sportscore-v1";

const API_URL = "https://sportscore.com/api/v1";
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_LIMIT = 200;
const CACHE_MS = 30 * 60 * 1000;
let nextRequestAt = 0;
let rateLimitedUntil = 0;

async function fetchJson(url) {
  const now = Date.now();
  const wait = Math.max(0, nextRequestAt - now);
  nextRequestAt = now + wait + 150;
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  if (Date.now() < rateLimitedUntil) throw new Error("SportScore rate limit cooldown is active");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    if (response.status === 429) {
      const retryAfter = response.headers?.get("retry-after");
      const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : 0;
      const retryDate = retryAfter && !seconds ? Date.parse(retryAfter) : 0;
      rateLimitedUntil = Math.max(Date.now() + 60000,
        Number.isFinite(seconds) ? Date.now() + seconds * 1000 : 0,
        Number.isFinite(retryDate) ? retryDate : 0);
    }
    if (!response.ok) throw new Error(`SportScore HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function parseScore(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null;
  const score = Number(value);
  return Number.isSafeInteger(score) && score >= 0 ? score : null;
}

export function normalizeSportScoreMatch(row) {
  if (!row || typeof row !== "object") return null;
  const id = typeof row.id === "string" ? row.id : String(row.url || "").match(/\/([a-z0-9]+)\/?$/i)?.[1];
  if (!id || !/^[a-z0-9]+$/i.test(id) || typeof row.home !== "string" || !row.home.trim() ||
      typeof row.away !== "string" || !row.away.trim() || typeof row.time !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.time) ||
      !Number.isFinite(Date.parse(row.time))) return null;

  const rawStatus = typeof row.status === "string" ? row.status.toLowerCase() : "";
  const status = rawStatus === "upcoming" ? "scheduled" :
    ["finished", "live"].includes(rawStatus) ? rawStatus : "unknown";
  return {
    id: `sportscore-${id}`,
    country: typeof row.country === "string" && row.country.trim() ? row.country : "Unknown country",
    competition: typeof row.competition === "string" && row.competition.trim() ? row.competition : "Unknown competition",
    home: row.home,
    away: row.away,
    homeCode: row.home.trim().slice(0, 3).toUpperCase(),
    awayCode: row.away.trim().slice(0, 3).toUpperCase(),
    homeLogo: safeTeamLogoUrl(row.home_logo),
    awayLogo: safeTeamLogoUrl(row.away_logo),
    homeScore: parseScore(row.home_score),
    awayScore: parseScore(row.away_score),
    status,
    minute: row.live_minute == null ? "" : String(row.live_minute),
    kickoffAt: row.time,
    time: "",
    stadium: typeof row.venue === "string" ? row.venue : null,
    referee: typeof row.referee === "string" ? row.referee : null,
    isDemo: false,
    source: "SportScore"
  };
}

export function getSportScoreDates(now = new Date()) {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const last = now.getTime() + 7 * DAY_MS - 1;
  const dates = [];
  for (let day = start - 10 * DAY_MS; day <= last; day += DAY_MS) {
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}

function normalizeList(payload, limited) {
  if (!payload || !Array.isArray(payload.matches)) throw new Error("SportScore returned an invalid match list");
  const matches = payload.matches.map(normalizeSportScoreMatch);
  const invalid = matches.filter((match) => !match).length;
  if (invalid) console.warn(`SportScore returned ${invalid} invalid match records.`);
  return {
    matches: matches.filter(Boolean),
    truncated: limited && payload.matches.length >= DAY_LIMIT,
    invalid
  };
}

function fetchDay(date, today) {
  const url = new URL(`${API_URL}/fixtures/`);
  url.search = new URLSearchParams({ sport: "football", date, limit: String(DAY_LIMIT) });
  return dedupedFetch(`sportscore_day_${date}`, async () => normalizeList(await fetchJson(url), true),
    date === today ? 60000 : CACHE_MS);
}

function fetchLive() {
  return dedupedFetch("sportscore_live", async () =>
    normalizeList(await fetchJson(`${API_URL}/football/live/`), false), 60000);
}

export async function fetchSportScoreMatches(now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const dates = getSportScoreDates(now);
  const requests = [...dates.map((date) => ({ name: date, fetch: () => fetchDay(date, today) })),
    { name: "live", fetch: fetchLive }];
  const results = await Promise.allSettled(requests.map((request) => request.fetch()));
  const matches = [];
  let errors = 0;
  let truncated = false;
  let successes = 0;
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      errors += 1;
      console.warn(`SportScore ${requests[index].name} unavailable:`, result.reason);
      return;
    }
    successes += 1;
    if (result.value.stale || result.value.data.invalid) {
      errors += 1;
      console.warn(`SportScore ${requests[index].name} is delayed or contains invalid records:`, result.value.error || "cached or invalid data");
    }
    truncated ||= result.value.data.truncated;
    matches.push(...result.value.data.matches.filter((match) =>
      match.status !== "finished" || Date.parse(match.kickoffAt) <= now.getTime()
    ));
  });
  return { matches, errors, truncated, available: successes > 0 };
}

export async function fetchSportScoreMatch(id) {
  if (!/^[a-z0-9]+$/i.test(id)) throw new Error("Invalid SportScore match ID");
  const url = new URL(`${API_URL}/match/`);
  url.search = new URLSearchParams({ sport: "football", id });
  const result = await dedupedFetch(`sportscore_match_${id}`, async () => {
    const payload = await fetchJson(url);
    const match = normalizeSportScoreMatch(payload?.match);
    if (!match || match.id !== `sportscore-${id}`) throw new Error("SportScore returned an invalid match");
    return match;
  }, 60000);
  if (result.stale) throw result.error || new Error("SportScore match data is out of date");
  return result.data;
}
