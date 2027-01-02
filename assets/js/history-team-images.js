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

const LOGO_HOSTS = new Set([
  "a.espncdn.com",
  "assets.dfb.de",
  "cdn.sportmonks.com",
  "crests.football-data.org",
  "highlightly.net",
  "i.imgur.com",
  "img.thesports.com",
  "media.api-sports.io",
  "upload.wikimedia.org"
]);

export function safeTeamLogoUrl(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && LOGO_HOSTS.has(url.hostname)
      ? url.href : "";
  } catch {
    return "";
  }
}

export async function loadTeamBadgeDirectory() {
  const response = await fetch(new URL("../data/team-badges.json", import.meta.url));
  if (!response.ok) throw new Error(`Team badge directory HTTP ${response.status}`);
  const directory = await response.json();
  if (!directory.countries || typeof directory.countries !== "object" || Array.isArray(directory.countries)) {
    throw new Error("Invalid team badge directory");
  }
  return directory;
}

export async function loadClubDirectory() {
  const response = await fetch(new URL("../data/team-directory.json", import.meta.url));
  if (!response.ok) throw new Error(`Club directory HTTP ${response.status}`);
  const directory = await response.json();
  if (!directory.countries || typeof directory.countries !== "object" || Array.isArray(directory.countries)) {
    throw new Error("Invalid club directory");
  }
  return directory;
}

function normalizedName(value) {
  return String(value || "").trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

function teamBadgeKey(name, country, competition) {
  const parts = [name, country, competition].map(normalizedName);
  if (parts.some((part) => !part || part.startsWith("unknown "))) return "";
  return JSON.stringify(parts);
}

export function buildMatchBadgeIndex(matches) {
  const index = new Map();
  for (const match of matches) {
    for (const side of ["home", "away"]) {
      const key = teamBadgeKey(match[side], match.country, match.competition);
      const logo = safeTeamLogoUrl(match[`${side}Logo`]);
      if (!key || !logo) continue;
      if (!index.has(key)) index.set(key, logo);
      else if (index.get(key) !== logo) index.set(key, "");
    }
  }
  return index;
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

export function getTeamImageUrls(directory, { name, country, competition, logo, badgeIndex } = {}) {
  return [...new Set([
    safeTeamLogoUrl(logo),
    badgeIndex?.get(teamBadgeKey(name, country, competition)) || "",
    findNationalFlag(competition, name),
    findClubBadge(directory, country, name)
  ].filter(Boolean))];
}

export function getTeamImageUrl(directory, team = {}) {
  return getTeamImageUrls(directory, team)[0] || "";
}

export function advanceTeamImageFallback(image) {
  const alternatives = JSON.parse(image.dataset.fallbackSrc || "[]");
  if (alternatives.length) {
    image.dataset.fallbackSrc = JSON.stringify(alternatives.slice(1));
    image.src = alternatives[0];
    return;
  }
  image.hidden = true;
  const fallback = image.nextElementSibling;
  if (fallback?.hasAttribute("data-badge-fallback")) fallback.hidden = false;
}
