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

export async function fetchPremierLeagueStandings() {
  const season = getPremierLeagueSeason();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`https://api.openligadb.de/getbltable/pl/${season}`, {
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`OpenLigaDB standings HTTP ${response.status}`);
    const data = normalizeStandings(await response.json());
    return { data, season, retrievedAt: Date.now() };
  } finally {
    clearTimeout(timeout);
  }
}
