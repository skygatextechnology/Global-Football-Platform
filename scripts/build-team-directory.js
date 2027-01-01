import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HISTORY_DIR = path.join(ROOT, "assets", "data", "global-history");
const BADGES_PATH = path.join(ROOT, "assets", "data", "team-badges.json");
const OUTPUT_PATH = path.join(ROOT, "assets", "data", "team-directory.json");
const NON_CLUB_COMPETITION = /\b(?:world cup|european championship|uefa euro|copa am[eé]rica|africa cup of nations|afcon|asian cup|nations league|olympic|world championship|qualif(?:ier|ying)|international friendly|friendly|gold cup|u-?\d{2})\b/i;
const NON_COUNTRIES = new Set(["international", "south america"]);

function normalizedName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

export function buildTeamDirectory(historyArchives, badgeDirectory = { countries: {} }) {
  const countries = new Map();
  function add(country, names, badge = {}) {
    if (typeof country !== "string" || !country.trim() ||
        NON_COUNTRIES.has(normalizedName(country))) return;
    const countryName = country.trim();
    const countryKey = normalizedName(countryName);
    if (!countries.has(countryKey)) countries.set(countryKey, { name: countryName, clubs: new Map() });
    const countryEntry = countries.get(countryKey);
    for (const name of names) {
      if (typeof name !== "string" || !name.trim() || name.trim().length < 2 ||
          /^(?:tbd|unknown|n\/a)$/i.test(name.trim())) continue;
      const clubName = name.trim();
      const clubKey = normalizedName(clubName);
      if (!countryEntry.clubs.has(clubKey)) {
        countryEntry.clubs.set(clubKey, { names: [], logo: "" });
      }
      const club = countryEntry.clubs.get(clubKey);
      if (!club.names.some((alias) => normalizedName(alias) === clubKey)) club.names.push(clubName);
      if (badge.logo && !club.logo) club.logo = badge.logo;
      if (badge.id && !club.id) club.id = badge.id;
      for (const alias of badge.names || []) {
        if (typeof alias === "string" && alias.trim() &&
            !club.names.some((existing) => normalizedName(existing) === normalizedName(alias))) {
          club.names.push(alias.trim());
        }
      }
    }
  }

  for (const archive of historyArchives) {
    for (const row of archive.records || []) {
      if (row.status !== "finished" || NON_CLUB_COMPETITION.test(row.competitions?.name_en || "")) continue;
      const country = row.competitions?.countries?.name_en;
      add(country, [row.home_team?.name_en, row.away_team?.name_en]);
    }
  }
  for (const [country, teams] of Object.entries(badgeDirectory.countries || {})) {
    if (!Array.isArray(teams)) continue;
    for (const team of teams) {
      if (!Array.isArray(team.names)) continue;
      add(country, team.names, team);
    }
  }

  return {
    source: "OpenFootball and ESPN",
    countries: Object.fromEntries([...countries.values()]
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .map(({ name, clubs }) => [name, [...clubs.values()]
        .sort((a, b) => a.names[0].localeCompare(b.names[0], "en"))]))
  };
}

function run() {
  const manifest = JSON.parse(fs.readFileSync(path.join(HISTORY_DIR, "index.json"), "utf8"));
  if (!Array.isArray(manifest.years)) throw new Error("Global history manifest has an invalid format.");
  const archives = manifest.years.map((year) => {
    const archivePath = path.join(HISTORY_DIR, `${year}.json.gz`);
    const archive = JSON.parse(gunzipSync(fs.readFileSync(archivePath)));
    if (archive.year !== year || !Array.isArray(archive.records)) {
      throw new Error(`Global history archive ${year} has an invalid format.`);
    }
    return archive;
  });
  const badges = JSON.parse(fs.readFileSync(BADGES_PATH, "utf8"));
  if (!badges.countries || typeof badges.countries !== "object") {
    throw new Error("Team badge directory has an invalid format.");
  }
  const directory = buildTeamDirectory(archives, badges);
  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(directory)}\n`, "utf8");
  const clubCount = Object.values(directory.countries).reduce((total, clubs) => total + clubs.length, 0);
  console.log(`Wrote ${clubCount} club entries across ${Object.keys(directory.countries).length} countries.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    run();
  } catch (error) {
    console.error("Unable to build team directory:", error);
    process.exitCode = 1;
  }
}
