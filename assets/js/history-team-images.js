const COUNTRY_ALIASES = {
  usa: "United States",
  "united states of america": "United States",
  türkiye: "Turkey",
  turkiye: "Turkey"
};

const FLAG_ALIASES = {
  england: "gb-eng",
  scotland: "gb-sct",
  wales: "gb-wls",
  "south korea": "kr",
  "north korea": "kp",
  "united states": "us",
  usa: "us"
};

function normalizedName(value) {
  return String(value || "").trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

export function findClubBadge(directory, country, name) {
  const countryName = COUNTRY_ALIASES[normalizedName(country)] || country;
  const teams = Object.entries(directory?.countries || {})
    .find(([key]) => normalizedName(key) === normalizedName(countryName))?.[1] || [];
  const matches = teams.filter((team) => team.names.some((candidate) => normalizedName(candidate) === normalizedName(name)));
  if (matches.length !== 1) return "";
  const url = matches[0].logo;
  return typeof url === "string" && /^https:\/\/a\.espncdn\.com\//.test(url) ? url : "";
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const countryCodes = new Map();
for (let first = 65; first <= 90; first += 1) {
  for (let second = 65; second <= 90; second += 1) {
    const code = String.fromCharCode(first, second);
    const name = regionNames.of(code);
    if (name) countryCodes.set(normalizedName(name), code.toLowerCase());
  }
}

export function findNationalFlag(competition, name) {
  if (/club/i.test(competition || "") ||
      !/(world cup|european championship|uefa euro|copa am[eé]rica|africa cup of nations|asian cup)/i.test(competition || "")) {
    return "";
  }
  const key = normalizedName(name);
  const code = FLAG_ALIASES[key] || countryCodes.get(key);
  return code ? `https://flagcdn.com/w40/${code}.png` : "";
}
