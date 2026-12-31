const ESPN_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer";

const LEAGUES = [
  ["England", ["Premier League", "English Premier League"], "eng.1"],
  ["Spain", ["Primera Division", "La Liga", "Spanish LALIGA"], "esp.1"],
  ["Germany", ["Bundesliga", "German Bundesliga"], "ger.1"],
  ["Italy", ["Serie A", "Italian Serie A"], "ita.1"],
  ["France", ["Ligue 1", "French Ligue 1"], "fra.1"],
  ["Portugal", ["Primeira Liga", "Portuguese Primeira Liga"], "por.1"],
  ["Netherlands", ["Eredivisie", "Dutch Eredivisie"], "ned.1"],
  ["Australia", ["Australian A-League Men"], "aus.1"],
  ["Japan", ["Japanese J.League"], "jpn.1"],
  ["Saudi Arabia", ["Saudi Pro League"], "ksa.1"],
  ["China", ["Chinese Super League"], "chn.1"],
  ["India", ["Indian Super League"], "ind.1"],
  ["Thailand", ["Thai League 1"], "tha.1"],
  ["Asia", ["AFC Champions League Elite"], "afc.champions"],
  ["United States", ["Major League Soccer"], "usa.1"],
  ["Mexico", ["Mexican Liga BBVA MX"], "mex.1"],
  ["Costa Rica", ["Costa Rican Primera Division"], "crc.1"],
  ["Honduras", ["Honduran Liga Nacional"], "hon.1"],
  ["Guatemala", ["Guatemalan Liga Nacional"], "gua.1"],
  ["El Salvador", ["Salvadoran Primera Division"], "slv.1"],
  ["CONCACAF", ["Concacaf Champions Cup"], "concacaf.champions"]
];

function normalizeTeamName(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").filter((word) => !["fc", "afc", "cf"].includes(word)).join("");
}

function getLeague(match) {
  if (match.espnLeague) return match.espnLeague;
  const competition = String(match.competition || "").toLowerCase();
  return LEAGUES.find(([country, names]) =>
    country.toLowerCase() === String(match.country || "").toLowerCase() &&
    names.some((name) => name.toLowerCase() === competition)
  )?.[2] || null;
}

export function findEspnEvent(events, match) {
  const date = match.kickoffAt?.slice(0, 10) || match.matchDate;
  if (!date) return null;
  const homeName = normalizeTeamName(match.home);
  const awayName = normalizeTeamName(match.away);
  if (!homeName || !awayName) return null;

  const candidates = events.filter((event) => {
    const competitors = event.competitions?.[0]?.competitors || [];
    const home = competitors.find((team) => team.homeAway === "home")?.team;
    const away = competitors.find((team) => team.homeAway === "away")?.team;
    const eventTime = Date.parse(event.date);
    const matchTime = Date.parse(match.kickoffAt);
    const sameTime = Number.isFinite(matchTime)
      ? Number.isFinite(eventTime) && Math.abs(eventTime - matchTime) <= 2 * 60 * 60 * 1000
      : event.date?.slice(0, 10) === date;
    const sameTeam = (team, name) =>
      [team?.displayName, team?.shortDisplayName, team?.name].some((value) => normalizeTeamName(value) === name);
    return sameTime && sameTeam(home, homeName) && sameTeam(away, awayName);
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function normalizeEspnDetails(payload) {
  const teams = payload.boxscore?.teams || [];
  const home = teams.find((team) => team.homeAway === "home")?.statistics || [];
  const away = teams.find((team) => team.homeAway === "away")?.statistics || [];
  const stats = new Map();
  for (const [side, rows] of [["home", home], ["away", away]]) {
    for (const row of rows) {
      if (!row.name) continue;
      const current = stats.get(row.name) || { name: row.label || row.name, home: null, away: null };
      const ratio = row.label?.includes("%") && row.displayValue != null && row.displayValue !== ""
        ? Number(row.displayValue)
        : NaN;
      current[side] = Number.isFinite(ratio) && ratio >= 0 && ratio <= 1
        ? String(Math.round(ratio * 1000) / 10)
        : row.displayValue ?? null;
      stats.set(row.name, current);
    }
  }
  const officials = payload.gameInfo?.officials || payload.header?.competitions?.[0]?.officials || [];
  return {
    stadium: payload.gameInfo?.venue?.fullName || null,
    attendance: payload.gameInfo?.attendance ?? null,
    referee: officials.find((official) => /referee/i.test(official.type?.text || official.position?.name || ""))?.displayName || null,
    events: (payload.keyEvents || []).filter((event) => event.text).map((event) => ({
      time: event.clock?.displayValue || "",
      text: event.text
    })),
    statistics: [...stats.values()],
    lineups: (payload.rosters || []).map((team) => ({
      name: team.team?.displayName || "Team",
      formation: team.formation || null,
      starters: (team.roster || []).filter((player) => player.starter).map((player) => player.athlete?.displayName).filter(Boolean),
      substitutes: (team.roster || []).filter((player) => !player.starter).map((player) => player.athlete?.displayName).filter(Boolean)
    })).filter((team) => team.starters.length || team.substitutes.length)
  };
}

export async function fetchMatchDetails(match) {
  const league = getLeague(match);
  if (!league) return null;
  let eventId = match.id?.startsWith("espn-") ? match.id.slice(5) : null;
  if (!eventId) {
    const date = match.kickoffAt?.slice(0, 10) || match.matchDate;
    if (!date) return null;
    const query = new URLSearchParams({ dates: date.replace(/-/g, ""), limit: "1000" });
    const response = await fetch(`${ESPN_URL}/${league}/scoreboard?${query}`);
    if (!response.ok) throw new Error(`Match lookup failed (HTTP ${response.status}).`);
    const payload = await response.json();
    if (!Array.isArray(payload.events)) throw new Error("Match lookup returned an invalid response.");
    eventId = findEspnEvent(payload.events, match)?.id;
  }
  if (!eventId) return null;
  const query = new URLSearchParams({ event: eventId });
  const response = await fetch(`${ESPN_URL}/${league}/summary?${query}`);
  if (!response.ok) throw new Error(`Match details failed to load (HTTP ${response.status}).`);
  return normalizeEspnDetails(await response.json());
}
