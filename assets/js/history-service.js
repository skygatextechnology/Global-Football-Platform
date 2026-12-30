import { APP_CONFIG } from "./config.js";
import { getSupabaseClient } from "./supabase-client.js";

export function buildDecades(startYear = APP_CONFIG.historyStartYear) {
  const currentYear = new Date().getFullYear();
  const list = [];
  for (let y = startYear; y <= currentYear; y += 10) {
    list.push({ label: `${y}–${y + 9}`, start: y, end: y + 9 });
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

  return {
    records: filtered,
    coverageNote: filtered.length === 0 ? "Data unavailable for selected filters." : `${filtered.length} recorded matches shown.`,
    source: "supabase"
  };
}