import { APP_CONFIG } from "./config.js";
import { getSupabaseClient } from "./supabase-client.js";

async function fetchOpenLigaHistory({ decade, year }) {
  const [startStr, endStr] = String(decade || "").split("–");
  const startYear = year ? Number(year) : Number(startStr);
  const endYear = year ? Number(year) : Number(endStr);
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return [];

  const currentYear = new Date().getUTCFullYear();
  const firstSeason = Math.max(2007, startYear);
  const lastSeason = Math.min(currentYear, endYear);
  const seasons = [];
  for (let season = firstSeason; season <= lastSeason; season += 1) seasons.push(season);

  const responses = await Promise.all(
    seasons.map(async (season) => {
      const response = await fetch(`https://api.openligadb.de/getmatchdata/bl1/${season}`);
      if (!response.ok) return [];
      const rows = await response.json();
      return Array.isArray(rows) ? rows : [];
    })
  );

  return responses.flat().map((match) => {
    const result = match.matchResults?.find((item) => item.resultName === "Endergebnis") ||
      match.matchResults?.[0];
    const kickoffAt = match.matchDateTimeUTC || match.matchDateTime || null;
    return {
      id: `openligadb-${match.matchID}`,
      match_date: kickoffAt ? kickoffAt.slice(0, 10) : null,
      status: match.matchIsFinished ? "finished" : "scheduled",
      competitions: {
        name_en: match.leagueName || "Bundesliga",
        countries: { name_en: "Germany" }
      },
      home_team: { name_en: match.team1?.teamName || "TBD" },
      away_team: { name_en: match.team2?.teamName || "TBD" },
      match_scores: [{
        home_fulltime: result?.pointsTeam1 ?? null,
        away_fulltime: result?.pointsTeam2 ?? null
      }]
    };
  });
}

export function buildDecades(startYear = APP_CONFIG.historyStartYear) {
  const currentYear = new Date().getFullYear();
  const list = [];
  for (let y = startYear; y <= currentYear; y += 10) {
    const end = Math.min(y + 9, currentYear);
    list.push({ label: `${y}–${end}`, start: y, end });
  }
  return list;
}

export async function fetchHistoricalRecords({ decade, year, country, competition, team } = {}) {
  const client = await getSupabaseClient();
  if (!client) {
    return {
      records: [],
      coverageNote: "Data unavailable - connect Supabase and import verified historical seasons (1960-present).",
      source: "unconfigured"
    };
  }

  let query = client
    .from("matches")
    .select(`
      id,
      match_date,
      status,
      competitions(name_en, countries(name_en)),
      home_team:teams!matches_home_team_id_fkey(name_en),
      away_team:teams!matches_away_team_id_fkey(name_en),
      match_scores(home_fulltime, away_fulltime, home_extra_time, away_extra_time, home_penalties, away_penalties)
    `)
    .order("match_date", { ascending: false })
    .limit(100);

  if (year) {
    query = query.gte("match_date", `${year}-01-01`).lte("match_date", `${year}-12-31`);
  } else if (decade) {
    const [startStr, endStr] = String(decade).split("–");
    const start = Number(startStr);
    const end = Number(endStr);
    if (!Number.isNaN(start) && !Number.isNaN(end)) {
      query = query.gte("match_date", `${start}-01-01`).lte("match_date", `${end}-12-31`);
    }
  }

  const { data, error } = await query;
  if (error || !data) {
    const openLigaRecords = await fetchOpenLigaHistory({ decade, year });
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.`,
        source: "openligadb"
      };
    }
    return {
      records: [],
      coverageNote: `Data unavailable: ${error?.message || "the historical archive query failed"}.`,
      source: "error"
    };
  }

  const filtered = data.filter((row) => {
    const cName = row.competitions?.countries?.name_en || "";
    const compName = row.competitions?.name_en || "";
    const home = row.home_team?.name_en || "";
    const away = row.away_team?.name_en || "";
    if (country && !cName.toLowerCase().includes(country.toLowerCase())) return false;
    if (competition && !compName.toLowerCase().includes(competition.toLowerCase())) return false;
    if (team && !home.toLowerCase().includes(team.toLowerCase()) && !away.toLowerCase().includes(team.toLowerCase())) {
      return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    const openLigaRecords = await fetchOpenLigaHistory({ decade, year });
    if (openLigaRecords.length > 0) {
      return {
        records: openLigaRecords,
        coverageNote: `OpenLigaDB: ${openLigaRecords.length} Bundesliga records shown.`,
        source: "openligadb"
      };
    }
  }

  return {
    records: filtered,
    coverageNote: filtered.length === 0 ? "Data unavailable for selected filters." : `${filtered.length} recorded matches shown.`,
    source: "supabase"
  };
}