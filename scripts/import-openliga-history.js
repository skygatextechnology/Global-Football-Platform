import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = path.join(ROOT, "assets", "data", "openliga-history");
const USER_AGENT = "Global-Football-Platform/1.0 (+https://github.com/skygatextechnology/Global-Football-Platform)";

export function normalizeOpenLigaHistory(rows, now = new Date()) {
  const records = [];
  for (const match of rows) {
    if (match.matchIsFinished !== true) continue;
    const kickoff = Date.parse(match.matchDateTimeUTC);
    const score = match.matchResults?.find((result) =>
      result.resultTypeID === 2 || result.resultTypeKind === "After90Minutes" || result.resultName === "Endergebnis"
    );
    if (!Number.isInteger(match.matchID) || !Number.isFinite(kickoff) || kickoff > now.getTime() ||
      !match.team1?.teamName || !match.team2?.teamName || !match.leagueName ||
      !Number.isInteger(score?.pointsTeam1) || !Number.isInteger(score?.pointsTeam2)) {
      console.warn(`Skipping incomplete OpenLigaDB finished match ${match.matchID ?? "(unknown)"}.`);
      continue;
    }
    records.push({
      id: `openligadb-${match.matchID}`,
      match_date: new Date(kickoff).toISOString().slice(0, 10),
      status: "finished",
      competitions: { name_en: match.leagueName, countries: { name_en: "Germany" } },
      home_team: { name_en: match.team1.teamName },
      away_team: { name_en: match.team2.teamName },
      match_scores: [{ home_fulltime: score.pointsTeam1, away_fulltime: score.pointsTeam2 }]
    });
  }
  return records;
}

export function mergeOpenLigaHistory(existing, incoming) {
  const records = new Map(existing.map((record) => [record.id, record]));
  for (const record of incoming) records.set(record.id, record);
  return [...records.values()].sort((a, b) =>
    b.match_date.localeCompare(a.match_date) || a.id.localeCompare(b.id)
  );
}

async function readArchive(file, year) {
  let contents;
  try {
    contents = await readFile(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const archive = JSON.parse(contents);
  if (archive.year !== year || !Array.isArray(archive.records)) {
    throw new Error(`Invalid OpenLigaDB archive for ${year}.`);
  }
  return archive.records;
}

async function run() {
  const now = new Date();
  const season = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const response = await fetch(`https://api.openligadb.de/getmatchdata/bl1/${season}`, {
    headers: { "User-Agent": USER_AGENT }
  });
  if (!response.ok) throw new Error(`OpenLigaDB returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (!Array.isArray(payload)) throw new Error("OpenLigaDB returned an invalid match list.");
  const records = normalizeOpenLigaHistory(payload, now);
  await mkdir(OUTPUT_DIR, { recursive: true });

  const years = [...new Set(records.map((record) => Number(record.match_date.slice(0, 4))))];
  for (const year of years) {
    const file = path.join(OUTPUT_DIR, `${year}.json`);
    const existing = await readArchive(file, year);
    const incoming = records.filter((record) => record.match_date.startsWith(String(year)));
    const merged = mergeOpenLigaHistory(existing, incoming);
    await writeFile(file, `${JSON.stringify({ year, records: merged })}\n`);
  }
  const files = await readdir(OUTPUT_DIR);
  const archiveYears = files.filter((file) => /^\d{4}\.json$/.test(file))
    .map((file) => Number(file.slice(0, 4))).sort((a, b) => a - b);
  await writeFile(path.join(OUTPUT_DIR, "index.json"), `${JSON.stringify({ years: archiveYears })}\n`);
  console.log(`Archived ${records.length} finished OpenLigaDB results from season ${season}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  run().catch((error) => {
    console.error("OpenLigaDB history import failed:", error);
    process.exitCode = 1;
  });
}
