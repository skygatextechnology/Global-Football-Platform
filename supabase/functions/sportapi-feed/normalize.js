const STATUS = {
  SCHEDULED: "scheduled",
  LIVE: "live",
  HT: "halftime",
  FT: "finished",
  AET: "finished",
  PENS: "finished",
  POSTPONED: "postponed",
  CANCELLED: "cancelled",
  SUSPENDED: "suspended"
};

export function normalizeSportApiLeagues(groups) {
  if (!Array.isArray(groups)) throw new Error("SportAPI returned an invalid league list");
  return groups.flatMap((group) => {
    if (typeof group.country !== "string" || !Array.isArray(group.leagues)) {
      throw new Error("SportAPI returned an invalid league group");
    }
    return group.leagues.map((league) => {
      if (!Number.isSafeInteger(league.id) || typeof league.name !== "string" || !league.name.trim()) {
        throw new Error("SportAPI returned an invalid league");
      }
      return { id: league.id, name: league.name, country: group.country || "International" };
    });
  });
}

export function normalizeSportApiMatches(rows) {
  if (!Array.isArray(rows)) throw new Error("SportAPI returned an invalid fixture list");
  return rows.map((row) => {
    if (!Number.isSafeInteger(row.id) || !row.home_team || !row.away_team || !row.date) {
      throw new Error("SportAPI returned an invalid fixture");
    }
    return {
      id: `sportapi-${row.id}`,
      country: row.league_zone || "International",
      competition: row.league_name || "Competition",
      home: row.home_team,
      away: row.away_team,
      homeCode: (row.home_short || row.home_team).slice(0, 3).toUpperCase(),
      awayCode: (row.away_short || row.away_team).slice(0, 3).toUpperCase(),
      homeScore: typeof row.home_score === "number" ? row.home_score : null,
      awayScore: typeof row.away_score === "number" ? row.away_score : null,
      status: STATUS[String(row.status || "").toUpperCase()] || "unknown",
      minute: row.minute == null ? "" : String(row.minute),
      kickoffAt: row.kickoff_utc || null,
      matchDate: row.kickoff_utc?.slice(0, 10) || row.date,
      time: "",
      isDemo: false,
      source: "SportAPI"
    };
  });
}
