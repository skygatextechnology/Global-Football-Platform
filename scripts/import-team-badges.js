import { writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const LEAGUES = {
  England: ["eng.1", "eng.2"],
  Spain: ["esp.1", "esp.2"],
  Italy: ["ita.1", "ita.2"],
  Germany: ["ger.1", "ger.2"],
  France: ["fra.1", "fra.2"],
  Netherlands: ["ned.1"],
  Portugal: ["por.1"],
  Turkey: ["tur.1"],
  "Saudi Arabia": ["ksa.1"],
  Australia: ["aus.1"],
  Brazil: ["bra.1"],
  Argentina: ["arg.1"],
  Mexico: ["mex.1"],
  "United States": ["usa.1"],
  Scotland: ["sco.1"],
  Belgium: ["bel.1"],
  Austria: ["aut.1"],
  Switzerland: ["sui.1"],
  Greece: ["gre.1"],
  Japan: ["jpn.1"]
};

async function fetchLeague(code) {
  const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/teams?limit=100`);
  if (!response.ok) throw new Error(`ESPN ${code}: HTTP ${response.status}`);
  const data = await response.json();
  const teams = data.sports?.[0]?.leagues?.[0]?.teams;
  if (!Array.isArray(teams) || !teams.length) throw new Error(`ESPN ${code}: invalid or empty team list`);
  return teams.map(({ team }) => ({
    id: team.id,
    names: [...new Set([team.displayName, team.name].filter((name) => typeof name === "string" && name.trim()))],
    logo: team.logos?.find((logo) => /^https:\/\/a\.espncdn\.com\//.test(logo.href))?.href
  })).filter((team) => team.id && team.names.length && team.logo);
}

async function run() {
  const countries = await Promise.all(Object.entries(LEAGUES).map(async ([country, leagues]) => {
    const groups = await Promise.all(leagues.map(fetchLeague));
    const teams = new Map();
    for (const team of groups.flat()) {
      const previous = teams.get(team.id);
      if (previous) {
        previous.names = [...new Set([...previous.names, ...team.names])];
      } else {
        teams.set(team.id, team);
      }
    }
    return [country, [...teams.values()]];
  }));
  const output = fileURLToPath(new URL("../assets/data/team-badges.json", import.meta.url));
  await writeFile(output, `${JSON.stringify({ source: "ESPN", countries: Object.fromEntries(countries) })}\n`);
  console.log(`Updated team badges for ${countries.length} countries.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error("Unable to update team badges:", error);
    process.exitCode = 1;
  });
}
