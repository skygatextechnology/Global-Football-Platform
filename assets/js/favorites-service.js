import { safeTeamLogoUrl } from "./history-team-images.js?v=provider-badges-v1";

const STORAGE_KEY = "gfp_favorite_teams";
export const MAX_FAVORITES = 25;

const LIVE_STATUSES = new Set([
  "live",
  "first_half",
  "halftime",
  "second_half",
  "extra_time",
  "penalty_shootout"
]);

export function readFavorites(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length > MAX_FAVORITES) throw new Error("Invalid favorites");
  const seen = new Set();
  return entries.map((team) => {
    if (typeof team?.name !== "string" || !team.name.trim() || team.name.length > 200 ||
        typeof team.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(team.slug) ||
        seen.has(team.slug)) throw new Error("Invalid favorite team");
    seen.add(team.slug);
    return {
      name: team.name.trim(),
      slug: team.slug,
      country: typeof team.country === "string" && team.country.length <= 100 ? team.country.trim() : "",
      logo: safeTeamLogoUrl(team.logo)
    };
  });
}

export function saveFavorites(storage, teams) {
  if (teams.length > MAX_FAVORITES) throw new Error("Too many favorite teams");
  storage.setItem(STORAGE_KEY, JSON.stringify(teams));
}

export function splitTeamMatches(matches, now = Date.now()) {
  const recent = [];
  const upcoming = [];
  const live = [];
  for (const match of matches) {
    const time = Date.parse(match.kickoffAt);
    if (!Number.isFinite(time)) continue;
    if (LIVE_STATUSES.has(match.status)) live.push(match);
    else if (match.status === "finished" && time <= now) recent.push(match);
    else if (match.status === "scheduled" && time >= now) upcoming.push(match);
  }
  recent.sort((a, b) => Date.parse(b.kickoffAt) - Date.parse(a.kickoffAt));
  upcoming.sort((a, b) => Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt));
  live.sort((a, b) => Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt));
  return { live, recent, upcoming };
}
