import { fetchProviderData } from "./provider-data-service.js?v=persistent-provider-cache-v1";

export function getPremierLeagueSeason(now = new Date()) {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() >= 7 ? year : year - 1;
}

export function normalizeStandings(rows) {
  if (!Array.isArray(rows)) throw new Error("OpenLigaDB returned an invalid standings table");
  return rows.map((row, index) => {
    if (typeof row.teamName !== "string" || !row.teamName.trim() ||
        !Number.isInteger(row.matches) || row.matches < 0 || !Number.isInteger(row.points)) {
      throw new Error("OpenLigaDB returned an invalid standings row");
    }
    return { position: index + 1, team: row.teamName, played: row.matches, points: row.points };
  });
}

const STANDINGS_SOURCES = [
  { countries: ["england"], names: ["premier league", "english premier league"], leagueShortcut: "pl" },
  {
    countries: ["germany"],
    names: ["bundesliga", "german bundesliga", "1. fussball-bundesliga", "1. bundesliga"],
    leagueShortcut: "bl1"
  },
  { countries: ["europe"], names: ["uefa champions league", "champions league"], leagueShortcut: "ucl" },
  { countries: ["netherlands"], names: ["eredivisie", "dutch eredivisie"], leagueShortcut: "ere" }
];

const STANDINGS_COMPETITIONS = {
  premier_league: { country: "England", competition: "Premier League" },
  la_liga: { country: "Spain", competition: "La Liga" },
  bundesliga: { country: "Germany", competition: "Bundesliga" },
  champions_league: { country: "Europe", competition: "UEFA Champions League" },
  world_cup: { country: "International", competition: "FIFA World Cup" }
};

function normalizeName(name) {
  return String(name || "").toLocaleLowerCase("en").normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .trim();
}

export function getStandingsCompetition(key) {
  return Object.prototype.hasOwnProperty.call(STANDINGS_COMPETITIONS, key)
    ? STANDINGS_COMPETITIONS[key]
    : null;
}

export async function fetchStandingsForLeague(country, competitionName, now = new Date()) {
  const season = getPremierLeagueSeason(now);
  const normalizedCountry = normalizeName(country);
  const normalizedName = normalizeName(competitionName);
  const source = STANDINGS_SOURCES.find((entry) =>
    entry.countries.includes(normalizedCountry) && entry.names.includes(normalizedName)
  );
  if (!source) {
    return {
      data: [],
      season,
      retrievedAt: Date.now(),
      country,
      competition: competitionName,
      available: false
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const rows = await fetchProviderData({
      provider: "openligadb",
      resource: "standings",
      shortcut: source.leagueShortcut,
      season
    }, { signal: controller.signal });
    const data = normalizeStandings(rows);
    return {
      data,
      season,
      retrievedAt: Date.now(),
      country,
      competition: competitionName,
      available: data.length > 0
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchCompetitionStandings(key, now = new Date()) {
  const competition = getStandingsCompetition(key);
  if (!competition) throw new Error(`Unknown standings competition: ${key}`);
  return fetchStandingsForLeague(competition.country, competition.competition, now);
}

export async function fetchPremierLeagueStandings(now = new Date()) {
  return fetchCompetitionStandings("premier_league", now);
}
