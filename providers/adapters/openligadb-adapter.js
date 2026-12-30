import { FootballDataProvider } from "../base-provider.js";

export class OpenLigaDbAdapter extends FootballDataProvider {
  constructor(options = {}) {
    super({
      name: "openligadb",
      priority: options.priority ?? 10,
      enabled: options.enabled ?? true,
      rateLimitPerMinute: options.rateLimitPerMinute ?? 60
    });
    this.baseUrl = options.baseUrl || "https://api.openligadb.de";
  }

  async request(path) {
    const response = await fetch(`${this.baseUrl}${path}`);
    if (!response.ok) {
      throw new Error(`OpenLigaDB HTTP ${response.status}`);
    }
    return response.json();
  }

  async getFixtures({ date, league = "bl1", season } = {}) {
    const targetSeason = season || String(new Date().getUTCFullYear());
    const data = await this.request(`/getmatchdata/${encodeURIComponent(league)}/${encodeURIComponent(targetSeason)}`);
    const matches = data.map((match) => {
      const kickoffAt = match.matchDateTimeUTC || match.matchDateTime || null;
      const goals = match.matchResults?.find((result) => result.resultName === "Endergebnis") ||
        match.matchResults?.find((result) => result.resultName === "Final") ||
        match.matchResults?.[0];

      return {
        externalId: String(match.matchID),
        provider: this.name,
        country: "Germany",
        competition: match.leagueName || league,
        homeTeam: match.team1?.teamName || "TBD",
        awayTeam: match.team2?.teamName || "TBD",
        homeCode: (match.team1?.teamName || "HOM").slice(0, 3).toUpperCase(),
        awayCode: (match.team2?.teamName || "AWY").slice(0, 3).toUpperCase(),
        matchDate: kickoffAt ? kickoffAt.slice(0, 10) : null,
        kickoffAt,
        status: match.matchIsFinished ? "finished" : "scheduled",
        minute: null,
        homeScore: goals?.pointsTeam1 ?? null,
        awayScore: goals?.pointsTeam2 ?? null
      };
    });

    if (!date) return matches;
    return matches.filter((match) => match.matchDate === date);
  }

  async getLiveMatches() {
    const matches = await this.getFixtures();
    const now = Date.now();
    return matches.filter((match) => {
      if (!match.kickoffAt || match.status === "finished") return false;
      const kickoff = Date.parse(match.kickoffAt);
      return Number.isFinite(kickoff) && kickoff <= now && now - kickoff < 3 * 60 * 60 * 1000;
    }).map((match) => ({ ...match, status: "live" }));
  }
}
