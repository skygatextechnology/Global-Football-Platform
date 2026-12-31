import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";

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
  "Denmark", "England", "Estonia", "Faroe Islands", "Finland", "France", "Georgia",
  "Germany", "Gibraltar", "Greece", "Hungary", "Iceland", "Ireland", "Israel",
  "Italy", "Kosovo", "Latvia", "Lithuania", "Luxembourg", "Malta", "Moldova",
  "Montenegro", "Netherlands", "North Macedonia", "Northern Ireland", "Norway",
  "Poland", "Portugal", "Romania", "Russia", "San Marino", "Scotland", "Serbia",
  "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "Turkey", "Ukraine", "Wales"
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
  "Mexico", "Panama", "Trinidad and Tobago", "United States"
]);
const OFC_COUNTRIES = new Set(["New Zealand", "Fiji", "Papua New Guinea", "Solomon Islands"]);

const COUNTRY_CONFEDERATION = (country) => {
  if (UEFA_COUNTRIES.has(country)) return "UEFA";
  if (AFC_COUNTRIES.has(country)) return "AFC";
  if (CAF_COUNTRIES.has(country)) return "CAF";
  if (CONMEBOL_COUNTRIES.has(country)) return "CONMEBOL";
  if (CONCACAF_COUNTRIES.has(country)) return "CONCACAF";
  if (OFC_COUNTRIES.has(country)) return "OFC";
  return "Other";
};

async function fetchApiFootball(mode) {
  const response = await fetch(`${SUPABASE_FUNCTIONS_URL}?mode=${mode}`, {
    headers: {
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      apikey: SUPABASE_PUBLISHABLE_KEY
    }
  });
  if (!response.ok) throw new Error(`API-Football HTTP ${response.status}`);
  const payload = await response.json();
  return Array.isArray(payload.response) ? payload.response : [];
}

async function renderCountries() {
  const container = document.getElementById("countriesList");
  if (!container) return;

  let rows = [];
  try {
    rows = await fetchApiFootball("countries");
  } catch (error) {
    container.innerHTML = `<div class="panel" style="color:var(--text-secondary);">Countries unavailable: ${error.message}</div>`;
    return;
  }

  container.innerHTML = CONFEDERATIONS.map(
    (c) => `
    <section class="panel" style="margin-bottom:14px;">
      <h2 class="panel-title">${c.region} — ${c.code}</h2>
      <p style="color:var(--text-secondary);font-size:0.85rem;">
        ${rows.filter((row) => COUNTRY_CONFEDERATION(row.name) === c.code).length} API-Football countries
      </p>
    </section>`
  ).join("");
}

async function renderLeagues() {
  const container = document.getElementById("leaguesList");
  if (!container) return;

  let rows = [];
  try {
    rows = await fetchApiFootball("leagues");
  } catch (error) {
    container.innerHTML = `<div class="panel" style="color:var(--text-secondary);">Leagues unavailable: ${error.message}</div>`;
    return;
  }

  container.innerHTML = rows
    .filter((row) => row.league?.name)
    .map(
      (row) => `
      <div class="panel" style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
        <strong>${row.league.name}</strong>
        <span style="color:var(--text-secondary);font-size:0.85rem;">${row.country?.name || "International"} · ${row.league.type || "league"}</span>
      </div>`
    )
    .join("");
}

initTheme(APP_CONFIG.defaultTheme);
document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
renderCountries();
renderLeagues();