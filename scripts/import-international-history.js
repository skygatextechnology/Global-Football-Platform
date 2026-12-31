import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const START_YEAR = 1960;
const END_YEAR = 1999;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_PATH = path.join(ROOT, "assets", "data", "major-tournaments-1960-1999.json");
const MONTHS = new Map([
  ["jan", 0], ["january", 0],
  ["feb", 1], ["february", 1],
  ["mar", 2], ["march", 2],
  ["apr", 3], ["april", 3],
  ["may", 4],
  ["jun", 5], ["june", 5],
  ["jul", 6], ["july", 6],
  ["aug", 7], ["august", 7],
  ["sep", 8], ["september", 8],
  ["oct", 9], ["october", 9],
  ["nov", 10], ["november", 10],
  ["dec", 11], ["december", 11]
]);

const SOURCES = [
  {
    repository: "worldcup",
    filename: "cup.txt",
    competition: "FIFA World Cup"
  },
  {
    repository: "euro",
    filename: "euro.txt",
    competition: "UEFA European Championship"
  }
];

function getMatchDate(year, monthName, day) {
  const month = MONTHS.get(monthName.toLowerCase());
  if (month === undefined) return null;
  return new Date(Date.UTC(year, month, Number(day))).toISOString().slice(0, 10);
}

function createRecord({ year, month, day, home, away, homeScore, awayScore, competition, hostCountry, index }) {
  const matchDate = getMatchDate(year, month, day);
  if (!matchDate || !home || !away) return null;

  return {
    id: `openfootball-${year}-${competition.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${index}`,
    match_date: matchDate,
    status: "finished",
    competitions: {
      name_en: competition,
      countries: { name_en: hostCountry }
    },
    home_team: { name_en: home.trim() },
    away_team: { name_en: away.trim() },
    match_scores: [{
      home_fulltime: Number(homeScore),
      away_fulltime: Number(awayScore)
    }]
  };
}

function extractDate(line) {
  const dayFirst = line.match(/^\s*(\d{1,2})\s+([A-Za-z]+)\s+(.*)$/);
  if (dayFirst && MONTHS.has(dayFirst[2].toLowerCase())) {
    return { day: dayFirst[1], month: dayFirst[2], remaining: dayFirst[3] };
  }

  const monthFirst = line.match(/^\s*([A-Za-z]+)\s+(\d{1,2})(?:\s+(.*))?$/);
  if (monthFirst && MONTHS.has(monthFirst[1].toLowerCase())) {
    return { day: monthFirst[2], month: monthFirst[1], remaining: monthFirst[3] || "" };
  }
  return null;
}

function parseMatchLine(line, date, year, competition, hostCountry, index) {
  if (!date) return null;
  const score = line.match(/(\d+)\s*-\s*(\d+)(?:\s+a\.e\.t\.)?(?:,\s*\d+\s*-\s*\d+\s+pen\.)?/i);
  if (!score) return null;

  const left = line.slice(0, score.index).replace(/^\s*\d{1,2}:\d{2}\s+/, "").trim();
  const right = line.slice(score.index + score[0].length).split("@")[0].trim();
  const teams = left.split(/\s+v\s+/i);
  const home = teams.length > 1 ? teams[0] : left;
  const away = (teams.length > 1 ? `${teams.slice(1).join(" v ")} ${right}`.trim() : right)
    .replace(/\s+a\.e\.t\.\s*$/i, "");

  return createRecord({
    year,
    day: date.day,
    month: date.month,
    home,
    away,
    homeScore: score[1],
    awayScore: score[2],
    competition,
    hostCountry,
    index
  });
}

export function parseTournamentFile({ text, year, competition, hostCountry }) {
  let currentDate = null;
  const records = [];

  for (const line of text.split(/\r?\n/)) {
    const datedLine = extractDate(line);
    if (datedLine) {
      currentDate = { month: datedLine.month, day: datedLine.day };
      if (!datedLine.remaining.trim()) continue;
      const record = parseMatchLine(
        datedLine.remaining, currentDate, year, competition, hostCountry, records.length + 1
      );
      if (record) records.push(record);
      continue;
    }

    const record = parseMatchLine(line, currentDate, year, competition, hostCountry, records.length + 1);
    if (record) records.push(record);
  }

  return records;
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`);
  return response.text();
}

function getHostCountry(directoryName) {
  return directoryName.split("--")[1]
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function fetchTournamentRecords(source) {
  const rootUrl = `https://api.github.com/repos/openfootball/${source.repository}/contents`;
  const directories = await fetchJson(rootUrl);
  const tournaments = directories
    .filter((entry) => entry.type === "dir" && /^\d{4}--/.test(entry.name))
    .map((entry) => ({ ...entry, year: Number(entry.name.slice(0, 4)) }))
    .filter((entry) => entry.year >= START_YEAR && entry.year <= END_YEAR);

  const records = [];
  for (const tournament of tournaments) {
    const url = `https://raw.githubusercontent.com/openfootball/${source.repository}/master/${tournament.name}/${source.filename}`;
    const text = await fetchText(url);
    records.push(...parseTournamentFile({
      text,
      year: tournament.year,
      competition: source.competition,
      hostCountry: getHostCountry(tournament.name)
    }));
  }
  return records;
}

async function run() {
  const records = [];
  for (const source of SOURCES) {
    records.push(...await fetchTournamentRecords(source));
  }

  if (records.length === 0) throw new Error("No historical tournament matches were parsed; refusing to replace the archive.");
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify({
    license: "CC0-1.0",
    source: "OpenFootball",
    sourceRepositories: SOURCES.map(({ repository }) => `https://github.com/openfootball/${repository}`),
    years: [START_YEAR, END_YEAR],
    records
  }, null, 2)}\n`, "utf8");
  console.log(`[history:international] Wrote ${records.length} matches to ${path.relative(ROOT, OUTPUT_PATH)}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error("[history:international] Import failed:", error.message);
    process.exitCode = 1;
  });
}
