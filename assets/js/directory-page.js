import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { escapeHtml, groupLeaguesByCountry } from "./utils.js?v=leagues-group-v1";

const CONFEDERATIONS = [
  { code: "UEFA", region: "Europe" },
  { code: "AFC", region: "Asia" },
  { code: "CAF", region: "Africa" },
  { code: "CONMEBOL", region: "South America" },
  { code: "CONCACAF", region: "North & Central America / Caribbean" },
  { code: "OFC", region: "Oceania" }
];

const SUPABASE_FUNCTIONS_URL = "https://nwxqwsoquzwybtkuyhjz.supabase.co/functions/v1/football-feed";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr";

const UEFA_COUNTRIES = new Set([
  "Albania", "Andorra", "Armenia", "Austria", "Azerbaijan", "Belarus", "Belgium",
  "Bosnia and Herzegovina", "Bulgaria", "Croatia", "Cyprus", "Czech Republic",
  "Czechia", "Denmark", "England", "Estonia", "Faroe Islands", "Finland", "France", "Georgia",
  "Germany", "Gibraltar", "Greece", "Hungary", "Iceland", "Ireland", "Israel",
  "Italy", "Kosovo", "Latvia", "Lithuania", "Luxembourg", "Malta", "Moldova",
  "Montenegro", "Netherlands", "North Macedonia", "Northern Ireland", "Norway", "Republic of Ireland",
  "Poland", "Portugal", "Romania", "Russia", "San Marino", "Scotland", "Serbia",
  "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "Turkey", "Turkiye", "Türkiye", "Ukraine", "Wales"
]);
const AFC_COUNTRIES = new Set([
  "Australia", "Bahrain", "Bangladesh", "Cambodia", "China", "Hong Kong", "India",
  "Indonesia", "Iraq", "Iran", "Japan", "Jordan", "Korea Republic", "Korea DPR",
  "Kuwait", "Lebanon", "Malaysia", "Oman", "Qatar", "Saudi Arabia", "Singapore",
  "Thailand", "United Arab Emirates", "Uzbekistan", "Vietnam"
]);
const CAF_COUNTRIES = new Set([
  "Algeria", "Angola", "Benin", "Burkina Faso", "Cameroon", "Congo", "Congo-DR",
  "Egypt", "Gambia", "Ghana", "Guinea", "Ivory Coast", "Kenya", "Morocco",
  "Nigeria", "Rwanda", "Senegal", "South Africa", "Sudan", "Tanzania", "Tunisia",
  "Uganda", "Zambia"
]);
const CONMEBOL_COUNTRIES = new Set([
  "Argentina", "Bolivia", "Brazil", "Chile", "Colombia", "Ecuador", "Paraguay",
  "Peru", "Uruguay", "Venezuela"
]);
const CONCACAF_COUNTRIES = new Set([
  "Canada", "Costa Rica", "El Salvador", "Guatemala", "Honduras", "Jamaica",
  "Mexico", "Panama", "Trinidad and Tobago", "United States", "USA"
]);
const OFC_COUNTRIES = new Set(["New Zealand", "Fiji", "Papua New Guinea", "Solomon Islands"]);

const COUNTRY_CONFEDERATIONS = [
  ["UEFA", UEFA_COUNTRIES],
  ["AFC", AFC_COUNTRIES],
  ["CAF", CAF_COUNTRIES],
  ["CONMEBOL", CONMEBOL_COUNTRIES],
  ["CONCACAF", CONCACAF_COUNTRIES],
  ["OFC", OFC_COUNTRIES]
].map(([code, names]) => [code, new Set([...names].map((name) => name.toLowerCase()))]);

export function groupCountriesByConfederation(names) {
  const sections = [
    ...CONFEDERATIONS.map((confederation) => ({ ...confederation, names: [] })),
    { code: "OTHER", region: "Other / international areas", names: [] }
  ];
  const unique = new Map();
  for (const name of names) {
    if (typeof name !== "string" || !name.trim()) continue;
    const trimmed = name.trim();
    const key = trimmed.toLowerCase();
    if (!unique.has(key)) unique.set(key, trimmed);
  }
  for (const [key, name] of [...unique].sort((a, b) => a[1].localeCompare(b[1]))) {
    const code = COUNTRY_CONFEDERATIONS.find(([, countries]) => countries.has(key))?.[0] || "OTHER";
    sections.find((section) => section.code === code).names.push(name);
  }
  return sections;
}

async function fetchApiFootball(mode) {
  const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?mode=${mode}`, {
    headers: {
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      apikey: SUPABASE_PUBLISHABLE_KEY
    }
  });
  if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
  const payload = await response.json();
  if ((Array.isArray(payload.errors) && payload.errors.length) ||
      (payload.errors && typeof payload.errors === "object" && Object.keys(payload.errors).length)) {
    throw new Error("API-Football reported a provider error");
  }
  if (!Array.isArray(payload.response)) throw new Error("API-Football returned an invalid response");
  return payload.response;
}

async function fetchSportApiLeagues() {
  const response = await fetch(`${APP_CONFIG.supabaseUrl}/functions/v1/sportapi-feed?mode=leagues`, {
    headers: {
      Authorization: `Bearer ${APP_CONFIG.supabaseAnonKey}`,
      apikey: APP_CONFIG.supabaseAnonKey
    }
  });
  const payload = await response.json();
  if (!response.ok || !Array.isArray(payload.leagues)) {
    throw new Error(payload.error || `SportAPI HTTP ${response.status}`);
  }
  if (!payload.leagues.length) throw new Error("SportAPI returned no leagues");
  return payload;
}

export async function fetchCountryDirectory() {
  try {
    const rows = await fetchApiFootball("countries");
    const names = rows.map((row) => row.name).filter((name) => typeof name === "string" && name.trim());
    if (!names.length) throw new Error("API-Football returned no countries");
    return {
      names,
      note: "Data provided by API-Football."
    };
  } catch (apiError) {
    try {
      const result = await fetchSportApiLeagues();
      const names = result.leagues.map((league) => league.country).filter((name) => typeof name === "string" && name.trim());
      if (!names.length) throw new Error("SportAPI returned no countries or areas");
      return {
        names,
        note: `Countries and areas represented in the SportAPI competition directory; coverage may be incomplete. API-Football unavailable: ${apiError.message}.${result.warning ? ` ${result.warning}` : ""}`
      };
    } catch (sportApiError) {
      throw new Error(`SportAPI: ${sportApiError.message}; API-Football: ${apiError.message}`);
    }
  }
}

async function renderCountries() {
  const container = document.getElementById("countriesList");
  if (!container) return;

  let directory;
  try {
    directory = await fetchCountryDirectory();
  } catch (error) {
    container.innerHTML = `<div class="panel" style="color:var(--text-secondary);"></div>`;
    container.firstElementChild.textContent = `Countries unavailable: ${error.message}`;
    return;
  }

  const sections = groupCountriesByConfederation(directory.names)
    .filter((section) => section.code !== "OTHER" || section.names.length);
  container.innerHTML = `<p style="color:var(--text-secondary);margin-bottom:14px;">${escapeHtml(directory.note)}</p>` +
    sections.map((section) => `
      <section class="panel" style="margin-bottom:14px;">
        <h2 class="panel-title">${escapeHtml(section.region)}${section.code === "OTHER" ? "" : ` — ${section.code}`}</h2>
        ${section.names.length ? `<ul style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;list-style:none;padding:0;margin:0;">
          ${section.names.map((name) => `<li>${escapeHtml(name)}</li>`).join("")}
        </ul>` : `<p style="color:var(--text-secondary);">No countries listed by this source.</p>`}
      </section>`
    ).join("");
}

async function renderLeagues() {
  const container = document.getElementById("leaguesList");
  if (!container) return;

  let leagues;
  let note;
  try {
    const result = await fetchSportApiLeagues();
    leagues = result.leagues;
    note = result.warning || "Data provided by SportAPI.";
  } catch (sportApiError) {
    try {
      const rows = await fetchApiFootball("leagues");
      leagues = rows.filter((row) => row.league?.name).map((row) => ({
        name: row.league.name,
        country: row.country?.name || "International"
      }));
      note = `SportAPI unavailable: ${sportApiError.message}. Data provided by API-Football.`;
    } catch (apiError) {
      container.innerHTML = `<div class="panel" style="color:var(--text-secondary);"></div>`;
      container.firstElementChild.textContent =
        `Leagues unavailable: ${sportApiError.message}; ${apiError.message}.`;
      return;
    }
  }

  if (!leagues.length) {
    container.innerHTML = `<div class="panel" style="color:var(--text-secondary);">No leagues are currently available.</div>`;
    return;
  }
  const groups = groupLeaguesByCountry(leagues);
  container.innerHTML = `<p style="color:var(--text-secondary);margin-bottom:14px;">${leagues.length} competitions · ${escapeHtml(note)}</p>` +
    Array.from(groups, ([country, countryLeagues], index) => `
      <section class="panel" style="margin-bottom:14px;" aria-labelledby="league-group-${index}">
        <h2 class="panel-title" id="league-group-${index}">
          <span>${escapeHtml(country)}</span>
          <span style="color:var(--text-secondary);font-size:0.85rem;">${countryLeagues.length} ${countryLeagues.length === 1 ? "competition" : "competitions"}</span>
        </h2>
        <ul style="list-style:none;padding:0;margin:0;">
          ${countryLeagues.map((league) => `
            <li style="padding:10px 0;border-top:1px solid var(--border-color);">${escapeHtml(league.name)}</li>
          `).join("")}
        </ul>
      </section>`
    ).join("");
}

if (typeof document !== "undefined") {
  initTheme(APP_CONFIG.defaultTheme);
  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  renderCountries();
  renderLeagues();
}