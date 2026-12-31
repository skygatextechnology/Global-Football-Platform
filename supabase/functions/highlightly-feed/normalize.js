const STATUS = {
  "not started": "scheduled",
  "first half": "live",
  "second half": "live",
  "half time": "halftime",
  "extra time": "live",
  "break time": "live",
  "penalties": "live",
  "in progress": "live",
  "finished": "finished",
  "finished after penalties": "finished",
  "finished after extra time": "finished",
  "awarded": "awarded",
  "postponed": "postponed",
  "suspended": "suspended",
  "interrupted": "suspended",
  "cancelled": "cancelled",
  "abandoned": "abandoned",
  "to be announced": "unknown",
  "unknown": "unknown"
};

function imageUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function normalizeHighlightlyMatches(rows) {
  if (!Array.isArray(rows)) throw new Error("Highlightly returned an invalid match list");
  let invalid = 0;
  const matches = [];
  for (const row of rows) {
    const home = row?.homeTeam?.name;
    const away = row?.awayTeam?.name;
    const kickoff = typeof row?.date === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.date)
      ? Date.parse(row.date) : NaN;
    const status = STATUS[String(row?.state?.description || "").toLowerCase()];
    if (!Number.isSafeInteger(row?.id) || row.id < 1 || typeof home !== "string" || !home.trim() ||
        typeof away !== "string" || !away.trim() || !Number.isFinite(kickoff) || !status) {
      invalid += 1;
      continue;
    }
    const score = typeof row.state.score?.current === "string"
      ? row.state.score.current.match(/^\s*(\d+)\s*-\s*(\d+)\s*$/) : null;
    const homeScore = score ? Number(score[1]) : null;
    const awayScore = score ? Number(score[2]) : null;
    matches.push({
      id: `highlightly-${row.id}`,
      country: typeof row.country?.name === "string" && row.country.name.trim() ? row.country.name : "Unknown country",
      competition: typeof row.league?.name === "string" && row.league.name.trim() ? row.league.name : "Unknown competition",
      home,
      away,
      homeCode: home.trim().slice(0, 3).toUpperCase(),
      awayCode: away.trim().slice(0, 3).toUpperCase(),
      homeLogo: imageUrl(row.homeTeam.logo),
      awayLogo: imageUrl(row.awayTeam.logo),
      homeScore: Number.isSafeInteger(homeScore) ? homeScore : null,
      awayScore: Number.isSafeInteger(awayScore) ? awayScore : null,
      status,
      minute: Number.isSafeInteger(row.state.clock) && row.state.clock >= 0 ? `${row.state.clock}'` : "",
      kickoffAt: new Date(kickoff).toISOString(),
      matchDate: new Date(kickoff).toISOString().slice(0, 10),
      time: "",
      isDemo: false,
      source: "Highlightly"
    });
  }
  return { matches, invalid };
}
