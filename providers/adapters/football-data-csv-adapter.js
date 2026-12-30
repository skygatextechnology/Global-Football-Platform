import { FootballDataProvider } from "../base-provider.js";

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const character = text[i];
    if (character === "\"") {
      if (quoted && text[i + 1] === "\"") {
        value += "\"";
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[i + 1] === "\n") i += 1;
      row.push(value);
      if (row.some((item) => item.length > 0)) rows.push(row);
      row = [];
      value = "";
    } else {
      value += character;
    }
  }

  if (value.length > 0 || row.length > 0) {
    row.push(value);
    rows.push(row);
  }

  return rows;
}

function parseBritishDate(value) {
  const parts = value?.split("/") || [];
  if (parts.length !== 3) return null;
  const [day, month, year] = parts;
  const fullYear = year.length === 2 ? `20${year}` : year;
  return `${fullYear}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export class FootballDataCsvAdapter extends FootballDataProvider {
  constructor(options = {}) {
    super({
      name: "football-data.co.uk",
      priority: options.priority ?? 20,
      enabled: options.enabled ?? true,
      rateLimitPerMinute: options.rateLimitPerMinute ?? 30
    });
    this.baseUrl = options.baseUrl || "https://www.football-data.co.uk/mmz4281";
    this.leagueCode = options.leagueCode || "E0";
  }

  getSeasonCode(date = new Date()) {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const seasonStartYear = month >= 8 ? year : year - 1;
    return `${String(seasonStartYear).slice(-2)}${String(seasonStartYear + 1).slice(-2)}`;
  }

  async getFixtures({ date, seasonCode } = {}) {
    const code = seasonCode || this.getSeasonCode();
    const response = await fetch(`${this.baseUrl}/${code}/${encodeURIComponent(this.leagueCode)}.csv`);
    if (!response.ok) {
      throw new Error(`football-data.co.uk HTTP ${response.status}`);
    }

    const rows = parseCsv(await response.text());
    const headers = rows.shift() || [];
    const index = (name) => headers.indexOf(name);
    const dateIndex = index("Date");
    const homeIndex = index("HomeTeam");
    const awayIndex = index("AwayTeam");
    const homeScoreIndex = index("FTHG");
    const awayScoreIndex = index("FTAG");

    if ([dateIndex, homeIndex, awayIndex].some((item) => item < 0)) {
      throw new Error("football-data.co.uk CSV columns are unavailable");
    }

    const matches = rows.map((row, rowIndex) => {
      const matchDate = parseBritishDate(row[dateIndex]);
      const homeScore = homeScoreIndex >= 0 && row[homeScoreIndex] !== "" ? Number(row[homeScoreIndex]) : null;
      const awayScore = awayScoreIndex >= 0 && row[awayScoreIndex] !== "" ? Number(row[awayScoreIndex]) : null;
      const completed = Number.isFinite(homeScore) && Number.isFinite(awayScore);

      return {
        externalId: `${code}-${this.leagueCode}-${rowIndex + 1}`,
        provider: this.name,
        country: "England",
        competition: this.leagueCode,
        homeTeam: row[homeIndex] || "TBD",
        awayTeam: row[awayIndex] || "TBD",
        homeCode: (row[homeIndex] || "HOM").slice(0, 3).toUpperCase(),
        awayCode: (row[awayIndex] || "AWY").slice(0, 3).toUpperCase(),
        matchDate,
        kickoffAt: null,
        status: completed ? "finished" : "scheduled",
        minute: null,
        homeScore,
        awayScore
      };
    });

    if (!date) return matches;
    return matches.filter((match) => match.matchDate === date);
  }

  async getLiveMatches() {
    return [];
  }
}
