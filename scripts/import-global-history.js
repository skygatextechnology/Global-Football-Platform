import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const START_YEAR = 2000;
const END_YEAR = new Date().getUTCFullYear();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = path.join(ROOT, "assets", "data", "global-history");
const SOURCES = [
  { repository: "world", format: "text", defaultCountry: "International" },
  { repository: "south-america", format: "text", defaultCountry: "South America" },
  { repository: "england", format: "text", defaultCountry: "England", maxStartYear: 2009 },
  { repository: "football.json", format: "json", defaultCountry: "International" }
];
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
const COUNTRY_CODES = new Map([
  ["ar", "Argentina"], ["at", "Austria"], ["au", "Australia"], ["be", "Belgium"],
  ["br", "Brazil"], ["ca", "Canada"], ["cn", "China"], ["co", "Colombia"],
  ["de", "Germany"], ["dz", "Algeria"], ["eg", "Egypt"], ["en", "England"],
  ["es", "Spain"], ["fr", "France"], ["gr", "Greece"], ["in", "India"],
  ["ir", "Iran"], ["it", "Italy"], ["jp", "Japan"], ["kr", "South Korea"],
  ["ma", "Morocco"], ["mx", "Mexico"], ["nl", "Netherlands"], ["pt", "Portugal"],
  ["sco", "Scotland"], ["tr", "Turkey"], ["uefa", "International"],
  ["us", "United States"], ["za", "South Africa"]
]);

function stripSeasonSuffix(value) {
  return String(value || "")
    .replace(/\s+(?:19|20)\d{2}(?:\s*[/-]\s*(?:\d{2}|(?:19|20)\d{2}))?\s*$/i, "")
    .trim();
}

export function getSeasonBounds(filePath) {
  const match = String(filePath).match(/(?:^|\/)((?:19|20)\d{2})(?:[-_](\d{2}|\d{4}))?(?=[/_.-]|$)/);
  if (!match) return null;

  const startYear = Number(match[1]);
  if (!match[2]) return { startYear, endYear: startYear };
  const suffix = Number(match[2]);
  let endYear = match[2].length === 4 ? suffix : Math.floor(startYear / 100) * 100 + suffix;
  if (endYear < startYear) endYear += 100;
  return { startYear, endYear };
}

function getFootballDate(line, currentYear, previousMonth) {
  const weekday = "(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[,]?\\s+)?";
  const monthFirst = line.match(new RegExp(`^\\s*${weekday}([A-Za-z]+)\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?(?:\\s+.*)?$`, "i"));
  const dayFirst = line.match(new RegExp(`^\\s*${weekday}(\\d{1,2})\\s+([A-Za-z]+)(?:,?\\s+(\\d{4}))?(?:\\s+.*)?$`, "i"));
  const parts = monthFirst
    ? { month: monthFirst[1], day: monthFirst[2], year: monthFirst[3] }
    : dayFirst
      ? { month: dayFirst[2], day: dayFirst[1], year: dayFirst[3] }
      : null;
  if (!parts) return null;

  const month = MONTHS.get(parts.month.toLowerCase());
  if (month === undefined) return null;
  let year = parts.year ? Number(parts.year) : currentYear;
  if (!parts.year && previousMonth !== null && month < previousMonth) year += 1;
  const date = new Date(Date.UTC(year, month, Number(parts.day)));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== Number(parts.day)) return null;
  return {
    date: date.toISOString().slice(0, 10),
    year,
    month,
    remaining: line.replace(new RegExp(`^\\s*${weekday}(?:[A-Za-z]+\\s+\\d{1,2}|\\d{1,2}\\s+[A-Za-z]+)(?:,?\\s+\\d{4})?\\s*`, "i"), "")
  };
}

function createHistoryRecord({ id, date, home, away, homeScore, awayScore, competition, country }) {
  if (!date || !home || !away || !competition || !country) return null;
  return {
    id,
    match_date: date,
    status: "finished",
    competitions: { name_en: competition, countries: { name_en: country } },
    home_team: { name_en: home.trim() },
    away_team: { name_en: away.trim() },
    match_scores: [{ home_fulltime: Number(homeScore), away_fulltime: Number(awayScore) }]
  };
}

function parseFootballTextMatch(line, date, competition, country, id) {
  const score = line.match(/(\d+)\s*[-–]\s*(\d+)\b/);
  if (!score) return null;
  const homeSide = line.slice(0, score.index).replace(/^\s*\d{1,2}:\d{2}\s*/, "").trim();
  const awaySide = line.slice(score.index + score[0].length)
    .replace(/^\s*\(\d+\s*[-–]\s*\d+\)\s*/, "")
    .split(/[@#[]/)[0]
    .trim();
  const teams = homeSide.split(/\s+v(?:s\.?)?\s+/i);
  const home = teams[0];
  const away = teams.length > 1 ? `${teams.slice(1).join(" v ")} ${awaySide}`.trim() : awaySide;
  return createHistoryRecord({
    id,
    date,
    home,
    away,
    homeScore: score[1],
    awayScore: score[2],
    competition,
    country
  });
}

export function parseFootballText({ text, filePath, defaultCountry }) {
  const season = getSeasonBounds(filePath);
  if (!season) return [];
  const header = text.split(/\r?\n/).find((line) => /^\s*=/.test(line))?.replace(/^\s*=\s*/, "") || "";
  const headerParts = header.split("|").map((part) => part.trim());
  const pathCountry = filePath.split("/")[0].replace(/[_-]+/g, " ");
  const country = headerParts.length > 1
    ? headerParts[0]
    : defaultCountry === "South America"
      ? filePath.split("/")[0].startsWith("copa-")
        ? "International"
        : filePath.split("/")[0].replace(/\b\w/g, (letter) => letter.toUpperCase())
      : defaultCountry || pathCountry;
  const competition = stripSeasonSuffix(headerParts.at(-1)) ||
    stripSeasonSuffix(path.basename(filePath, path.extname(filePath)).replace(/[_-]+/g, " "));
  let currentYear = season.startYear;
  let previousMonth = null;
  let currentDate = null;
  const records = [];

  for (const [lineIndex, line] of text.split(/\r?\n/).entries()) {
    if (/^\s*[#=]/.test(line)) continue;
    const dated = getFootballDate(line, currentYear, previousMonth);
    if (dated) {
      currentDate = dated.date;
      currentYear = dated.year;
      previousMonth = dated.month;
      const record = parseFootballTextMatch(
        dated.remaining,
        currentDate,
        competition,
        country,
        `openfootball-${encodeURIComponent(filePath)}-${lineIndex}`
      );
      if (record) records.push(record);
      continue;
    }

    if (!currentDate) continue;
    const record = parseFootballTextMatch(
      line,
      currentDate,
      competition,
      country,
      `openfootball-${encodeURIComponent(filePath)}-${lineIndex}`
    );
    if (record) records.push(record);
  }
  return records;
}

export function parseFootballJson({ data, filePath }) {
  const countryCode = path.basename(filePath).split(".")[0].toLowerCase();
  const country = COUNTRY_CODES.get(countryCode) || "International";
  const competition = stripSeasonSuffix(data.name) || path.basename(filePath, ".json");
  return (data.matches || []).flatMap((match, index) => {
    const score = match.score?.ft;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(match.date || "") ||
        !Array.isArray(score) || score.length !== 2 ||
        !score.every((value) => Number.isInteger(value) && value >= 0)) {
      return [];
    }
    return [createHistoryRecord({
      id: `openfootball-${encodeURIComponent(filePath)}-${index}`,
      date: match.date,
      home: match.team1,
      away: match.team2,
      homeScore: score[0],
      awayScore: score[1],
      competition,
      country
    })].filter(Boolean);
  });
}

async function fetchGitHubJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Global-Football-Platform-history-importer"
    }
  });
  if (!response.ok) throw new Error(`GitHub request failed (${response.status}): ${url}`);
  return response.json();
}

async function fetchRawText(url) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await fetch(url);
    if (response.ok) return response.text();
    if (attempt === 3 || (response.status < 500 && response.status !== 429)) {
      throw new Error(`OpenFootball download failed (${response.status}): ${url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
  throw new Error(`OpenFootball download failed: ${url}`);
}

function isRelevantFile(filePath, source) {
  const season = getSeasonBounds(filePath);
  if (!season || season.endYear < START_YEAR || season.startYear > END_YEAR) return false;
  if (source.maxStartYear && season.startYear > source.maxStartYear) return false;
  return source.format === "json" ? /\.json$/i.test(filePath) : /\.txt$/i.test(filePath);
}

async function mapWithLimit(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

async function fetchSourceRecords(source) {
  const treePayload = await fetchGitHubJson(
    `https://api.github.com/repos/openfootball/${source.repository}/git/trees/master?recursive=1`
  );
  if (treePayload.truncated) {
    throw new Error(`OpenFootball ${source.repository} file tree was truncated; refusing incomplete import.`);
  }
  const files = treePayload.tree.filter((item) =>
    item.type === "blob" && isRelevantFile(item.path, source)
  );
  const results = await mapWithLimit(files, 8, async (file) => {
    const rawPath = file.path.split("/").map(encodeURIComponent).join("/");
    const url = `https://raw.githubusercontent.com/openfootball/${source.repository}/master/${rawPath}`;
    if (source.format === "json") {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`OpenFootball download failed (${response.status}): ${url}`);
      return parseFootballJson({ data: await response.json(), filePath: file.path });
    }
    const text = await fetchRawText(url);
    return parseFootballText({
      text,
      filePath: file.path,
      defaultCountry: source.defaultCountry
    });
  });
  return results.flat();
}

function getRecordKey(record) {
  return [
    record.match_date,
    record.home_team.name_en.toLowerCase(),
    record.away_team.name_en.toLowerCase(),
    record.competitions.name_en.toLowerCase()
  ].join("|");
}

async function run() {
  const allRecords = [];
  for (const source of SOURCES) {
    const records = await fetchSourceRecords(source);
    for (const record of records) allRecords.push(record);
    console.log(`[history:global] ${source.repository}: parsed ${records.length} finished matches.`);
  }

  const recordsByYear = new Map();
  for (const record of allRecords) {
    const year = Number(record.match_date.slice(0, 4));
    if (year < START_YEAR || year > END_YEAR) continue;
    if (!recordsByYear.has(year)) recordsByYear.set(year, new Map());
    const yearRecords = recordsByYear.get(year);
    const key = getRecordKey(record);
    if (!yearRecords.has(key)) yearRecords.set(key, record);
  }

  const totalRecords = [...recordsByYear.values()].reduce((total, records) => total + records.size, 0);
  if (totalRecords === 0) throw new Error("No global football results were parsed; refusing to replace the archive.");
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  for (let year = START_YEAR; year <= END_YEAR; year += 1) {
    const records = [...(recordsByYear.get(year)?.values() || [])]
      .sort((a, b) => a.match_date.localeCompare(b.match_date));
    const output = {
      license: "CC0-1.0",
      source: "OpenFootball",
      sourceRepositories: SOURCES.map(({ repository }) => `https://github.com/openfootball/${repository}`),
      year,
      records
    };
    fs.writeFileSync(
      path.join(OUTPUT_DIR, `${year}.json.gz`),
      gzipSync(Buffer.from(`${JSON.stringify(output)}\n`, "utf8"), { level: 9 })
    );
  }

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "index.json"),
    `${JSON.stringify({
      license: "CC0-1.0",
      source: "OpenFootball",
      format: "gzip",
      sourceRepositories: SOURCES.map(({ repository }) => `https://github.com/openfootball/${repository}`),
      years: Array.from({ length: END_YEAR - START_YEAR + 1 }, (_, index) => START_YEAR + index)
    })}\n`,
    "utf8"
  );
  for (const filename of fs.readdirSync(OUTPUT_DIR)) {
    if (/^\d{4}\.json$/.test(filename)) fs.unlinkSync(path.join(OUTPUT_DIR, filename));
  }
  console.log(`[history:global] Wrote ${totalRecords} finished results for ${START_YEAR}-${END_YEAR}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error("[history:global] Import failed:", error.message);
    process.exitCode = 1;
  });
}
