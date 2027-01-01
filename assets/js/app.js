import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { initializeHeaderAuth } from "./header-auth.js?v=dashboard-header-auth-v1";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import { fetchMatches, fetchUpcomingMatches, getUpcomingWindow, isUpcomingMatch, mergeMatchSources } from "./match-service.js?v=spanish-league-live-fallback-v1";
import { subscribeToLiveMatchUpdates } from "./live-service.js?v=live-refresh-20s-v2";
import { escapeHtml, formatDigits, formatKickoffTime, formatMatchDate, formatNumber, formatScore, groupMatchesByCompetition } from "./utils.js?v=arabic-all-results-v1";
import { getRouteParams, syncUrlParams } from "./router.js";
import { fetchStandingsForLeague } from "./standings-service.js?v=multi-provider-standings-v1";
import { fetchLeagueDirectory } from "./league-directory-service.js?v=world-league-directory-v1";
import { advanceTeamImageFallback, buildMatchBadgeIndex, getTeamImageUrl, getTeamImageUrls, loadTeamBadgeDirectory } from "./history-team-images.js?v=provider-badges-v1";
import { getLocalizedCompetitionName, getLocalizedCountryName, getLocalizedTeamName } from "./team-name-localization.js?v=arabic-all-results-v1";
import { fetchSportScoreMatches } from "./sportscore-service.js?v=persistent-provider-cache-v1";
import { fetchHighlightlyMatches } from "./highlightly-service.js?v=highlightly-v1";

let allMatches = [];
let currentFilter = "finished";
let searchQuery = "";
let selectedConfederation = "all";
let selectedCountry = "";
let lastUpdatedAt = null;
let unsubscribeRealtime = null;
let refreshTimer = null;
let refreshInProgress = false;
let hasVerifiedMatches = false;
let standingsTimer = null;
let standingsResult = null;
let standingsFailed = false;
let standingsDirectoryFailed = false;
let standingsLeagues = [];
let standingsDirectoryNote = "";
let selectedStandingsCountry = "England";
let selectedStandingsLeague = "Premier League";
let standingsRequestId = 0;
let badgeDirectory = null;
let upcomingMatches = [];
let upcomingLoading = false;
let upcomingAvailable = null;
let upcomingHasErrors = false;
let nextUpcomingRefresh = 0;
let sportScoreMatches = [];
let sportScoreResult = null;
let sportScoreRefreshInProgress = false;
let sportScoreTimer = null;
let highlightlyMatches = [];
let highlightlyResult = null;
let highlightlyRefreshInProgress = false;
let highlightlyTimer = null;
let matchBadgeIndex = new Map();
const MATCH_PAGE_SIZE = 100;
let visibleMatchLimit = MATCH_PAGE_SIZE;

initializeHeaderAuth();

function renderTeamBadge(name, code, country, competition, logo) {
  const urls = getTeamImageUrls(badgeDirectory, { name, country, competition, logo, badgeIndex: matchBadgeIndex });
  const fallback = `<span class="team-badge" data-badge-fallback${urls.length ? " hidden" : ""}>${escapeHtml(code)}</span>`;
  return urls.length
    ? `<img class="team-image" src="${escapeHtml(urls[0])}" data-fallback-src="${escapeHtml(JSON.stringify(urls.slice(1)))}" alt="" loading="lazy" referrerpolicy="no-referrer" />${fallback}`
    : fallback;
}

function handleTeamImageError(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.classList.contains("team-image")) return;
  advanceTeamImageFallback(image);
}

const COUNTRY_CONFEDERATIONS = {
  "Albania": "UEFA", "Andorra": "UEFA", "Armenia": "UEFA", "Austria": "UEFA",
  "Azerbaijan": "UEFA", "Belarus": "UEFA", "Belgium": "UEFA", "Bosnia and Herzegovina": "UEFA",
  "Bulgaria": "UEFA", "Croatia": "UEFA", "Cyprus": "UEFA", "Czech Republic": "UEFA",
  "Denmark": "UEFA", "England": "UEFA", "Estonia": "UEFA", "Finland": "UEFA",
  "France": "UEFA", "Georgia": "UEFA", "Germany": "UEFA", "Greece": "UEFA",
  "Hungary": "UEFA", "Iceland": "UEFA", "Ireland": "UEFA", "Italy": "UEFA",
  "Kazakhstan": "UEFA", "Kosovo": "UEFA", "Latvia": "UEFA", "Lithuania": "UEFA",
  "Luxembourg": "UEFA", "Malta": "UEFA", "Moldova": "UEFA", "Montenegro": "UEFA",
  "Netherlands": "UEFA", "North Macedonia": "UEFA", "Northern Ireland": "UEFA",
  "Norway": "UEFA", "Poland": "UEFA", "Portugal": "UEFA", "Romania": "UEFA",
  "Russia": "UEFA", "San Marino": "UEFA", "Scotland": "UEFA", "Serbia": "UEFA",
  "Slovakia": "UEFA", "Slovenia": "UEFA", "Spain": "UEFA", "Sweden": "UEFA",
  "Switzerland": "UEFA", "Turkey": "UEFA", "Ukraine": "UEFA", "Wales": "UEFA",
  "Argentina": "CONMEBOL", "Bolivia": "CONMEBOL", "Brazil": "CONMEBOL",
  "Chile": "CONMEBOL", "Colombia": "CONMEBOL", "Ecuador": "CONMEBOL",
  "Paraguay": "CONMEBOL", "Peru": "CONMEBOL", "Uruguay": "CONMEBOL", "Venezuela": "CONMEBOL",
  "Asia": "AFC", "China": "AFC", "India": "AFC", "Iran": "AFC",
  "Iraq": "AFC", "Japan": "AFC", "Jordan": "AFC", "Korea Republic": "AFC",
  "Korea South": "AFC", "Lebanon": "AFC", "Qatar": "AFC", "Saudi Arabia": "AFC",
  "Thailand": "AFC", "United Arab Emirates": "AFC",
  "Egypt": "CAF", "Ghana": "CAF", "Morocco": "CAF", "Nigeria": "CAF",
  "Senegal": "CAF", "South Africa": "CAF", "Tunisia": "CAF",
  "Canada": "CONCACAF", "CONCACAF": "CONCACAF", "Costa Rica": "CONCACAF",
  "El Salvador": "CONCACAF", "Guatemala": "CONCACAF", "Honduras": "CONCACAF", "Jamaica": "CONCACAF",
  "Mexico": "CONCACAF", "Panama": "CONCACAF", "United States": "CONCACAF",
  "New Zealand": "OFC"
};
const COUNTRY_PICKER_REGIONS = [
  { code: "UEFA", icon: "🌍", label: "sidebar_europe", fallback: "Europe" },
  { code: "AFC", icon: "🌏", label: "sidebar_asia", fallback: "Asia" },
  { code: "CAF", icon: "🌍", label: "sidebar_africa", fallback: "Africa" },
  { code: "CONMEBOL", icon: "🌎", label: "sidebar_americas", fallback: "Americas" },
  { code: "CONCACAF", icon: "🌎", label: "sidebar_north_america", fallback: "North America" },
  { code: "OFC", icon: "🌏", label: "sidebar_oceania", fallback: "Oceania" }
];

function getMatchConfederation(match) {
  const country = String(match.country || "").trim();
  const aliases = {
    "USA": "United States",
    "United-States": "United States",
    "Northern-Ireland": "Northern Ireland",
    "South Korea": "Korea Republic",
    "Korea DPR": "Korea Republic",
    "Saudi-Arabia": "Saudi Arabia",
    "United-Arab-Emirates": "United Arab Emirates",
    "Hong-Kong": "China",
    "Trinidad-And-Tobago": "Trinidad and Tobago",
    "Czechia": "Czech Republic",
    "Türkiye": "Turkey",
    "Congo-DR": "DR Congo",
    "Ivory Coast": "Ivory Coast",
    "Côte d'Ivoire": "Ivory Coast"
  };
  const normalized = aliases[country] || country;
  if (COUNTRY_CONFEDERATIONS[normalized]) return COUNTRY_CONFEDERATIONS[normalized];
  if (["Algeria", "Cameroon", "Congo", "DR Congo", "Egypt", "Gambia", "Mauritania",
    "Morocco", "Rwanda", "Sudan", "Tanzania", "Uganda", "Zambia", "Ivory Coast"].includes(normalized)) return "CAF";
  if (["Cambodia", "China", "Hong Kong", "Iraq", "Jordan", "Malaysia",
    "Oman", "Saudi Arabia", "Thailand", "United Arab Emirates"].includes(normalized)) return "AFC";
  if (["Trinidad and Tobago"].includes(normalized)) return "CONCACAF";
  if (["Israel"].includes(normalized)) return "UEFA";
  if (normalized === "CAF") return "CAF";
  return "other";
}

function renderCountryPickers() {
  const lang = document.documentElement.getAttribute("lang") || "en";
  const countries = new Set([
    ...Object.keys(COUNTRY_CONFEDERATIONS),
    ...allMatches.map((match) => match.country),
    ...sportScoreMatches.map((match) => match.country),
    ...highlightlyMatches.map((match) => match.country),
    ...standingsLeagues.map((league) => league.country),
    selectedCountry
  ].filter(Boolean));
  const nonCountryLabels = new Set(["Asia", "CAF", "CONCACAF", "CONMEBOL", "OFC", "UEFA"]);

  for (const region of COUNTRY_PICKER_REGIONS) {
    const select = document.getElementById(`countryPicker-${region.code}`);
    if (!select) continue;
    const regionName = t(region.label, region.fallback);
    const regionCountries = [...countries]
      .filter((country) => {
        if (nonCountryLabels.has(country)) return false;
        return COUNTRY_CONFEDERATIONS[country] === region.code ||
          getMatchConfederation({ country }) === region.code;
      })
      .sort((a, b) => a.localeCompare(b));
    select.innerHTML = `<option value="">${escapeHtml(`${region.icon} ${regionName} (${region.code})`)}</option>` +
      `<option value="__all__">${escapeHtml(`All ${regionName} (${region.code})`)}</option>` +
      regionCountries.map((country) =>
        `<option value="${escapeHtml(country)}">${escapeHtml(getLocalizedCountryName(country, lang))}</option>`
      ).join("");

    if (selectedCountry && regionCountries.includes(selectedCountry)) {
      select.value = selectedCountry;
    } else {
      select.value = selectedConfederation === region.code ? "__all__" : "";
    }
  }
}

function syncCountryFilterButtons() {
  document.querySelectorAll("[data-confederation], [data-country]").forEach((button) => {
    const selected = button.hasAttribute("data-country")
      ? button.getAttribute("data-country") === selectedCountry
      : selectedConfederation === button.getAttribute("data-confederation") && !selectedCountry;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function renderCurrentDate() {
  const el = document.getElementById("currentDateLabel");
  if (!el) return;
  const lang = document.documentElement.getAttribute("lang") || "en";
  const dateLocale = lang === "ar" ? "ar-u-nu-arab" : lang;
  el.textContent = new Intl.DateTimeFormat(dateLocale, {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(new Date());
}

function renderSyncStatus() {
  const el = document.getElementById("syncStatusLabel");
  if (!el || !lastUpdatedAt) return;
  const utcTime = new Date(lastUpdatedAt).toISOString().slice(11, 19);
  el.textContent = `Updated ${utcTime} UTC`;
}

function renderSourceBanner() {
  const banner = document.getElementById("demoBanner");
  if (!banner) return;
  const hasUpcoming = currentFilter === "upcoming" && upcomingMatches.length > 0;
  const hasSportScore = sportScoreMatches.length > 0;
  const hasHighlightly = highlightlyMatches.length > 0;
  banner.style.display = hasVerifiedMatches || hasUpcoming || hasSportScore || hasHighlightly ? "none" : "block";
  if (!hasVerifiedMatches && !hasUpcoming && !hasSportScore && !hasHighlightly) {
    banner.textContent = t("demo_notice", "No verified live-source data is currently available.");
  }
}

function renderUpcomingNotice() {
  const notice = document.getElementById("upcomingNotice");
  if (!notice) return;
  notice.hidden = currentFilter !== "upcoming";
  if (notice.hidden) return;
  const range = t("upcoming_range", "Next 7 days from now. Coverage varies by competition.");
  const status = upcomingLoading
    ? t("upcoming_loading", "Loading additional fixtures...")
    : upcomingAvailable === false
      ? t("upcoming_unavailable", "Additional fixture sources are unavailable or delayed.")
      : upcomingHasErrors
        ? t("upcoming_partial", "Some fixture sources are unavailable or delayed.")
        : "";
  notice.textContent = [range, status].filter(Boolean).join(" ");
}

function renderSportScoreNotice() {
  const notice = document.getElementById("sportScoreNotice");
  if (!notice) return;
  const messages = [];
  if (sportScoreResult && !sportScoreResult.available) {
    messages.push(t("sportscore_unavailable", "SportScore is unavailable; other sources are still shown."));
  } else if (sportScoreResult?.errors) {
    messages.push(t("sportscore_partial", "Some SportScore data is unavailable or delayed."));
  }
  if (sportScoreResult?.truncated) {
    messages.push(t("sportscore_limit", "SportScore coverage may be incomplete on busy dates (200-match limit)."));
  }
  notice.textContent = messages.join(" ");
  notice.hidden = messages.length === 0;
}

function renderHighlightlyNotice() {
  const notice = document.getElementById("highlightlyNotice");
  if (!notice) return;
  const messages = [];
  if (highlightlyResult && !highlightlyResult.available) {
    messages.push(t("highlightly_unavailable", "Highlightly is unavailable; other sources are still shown."));
  } else if (highlightlyResult?.errors) {
    messages.push(t("highlightly_partial", "Some Highlightly data is unavailable, delayed or restricted."));
  }
  if (highlightlyResult?.truncated) {
    messages.push(t("highlightly_limit", "Highlightly coverage may be incomplete on busy dates (200-match limit)."));
  }
  if (currentFilter === "live" && highlightlyResult?.available) {
    messages.push(t("highlightly_live_delay", "Highlightly live scores refresh at most once per hour."));
  }
  notice.textContent = messages.join(" ");
  notice.hidden = messages.length === 0;
}

function renderMatches() {
  const container = document.getElementById("matchesContainer");
  if (!container) return;

  const lang = document.documentElement.getAttribute("lang") || "en";
  const liveStatuses = new Set(["live", "first_half", "halftime", "second_half", "extra_time", "penalty_shootout"]);
  const finishedStatuses = new Set(["finished", "ft", "awarded"]);
  const window = getUpcomingWindow();
  const matches = currentFilter === "upcoming"
    ? mergeMatchSources(allMatches, upcomingMatches, sportScoreMatches, highlightlyMatches)
    : mergeMatchSources(allMatches, sportScoreMatches, highlightlyMatches);
  const filtered = matches.filter((m) => {
    const locationMatch = selectedCountry
      ? m.country === selectedCountry
      : selectedConfederation === "all" || getMatchConfederation(m) === selectedConfederation;
    const matchesFilter =
      (currentFilter === "finished" && finishedStatuses.has(m.status)) ||
      (currentFilter === "live" && liveStatuses.has(m.status)) ||
      (currentFilter === "upcoming" && isUpcomingMatch(m, window));
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.home.toLowerCase().includes(q) ||
      m.away.toLowerCase().includes(q) ||
      m.competition.toLowerCase().includes(q) ||
      m.country.toLowerCase().includes(q);
    return locationMatch && matchesFilter && matchesSearch;
  }).sort((a, b) => {
    const aTime = a.kickoffAt ? Date.parse(a.kickoffAt) : Number.NaN;
    const bTime = b.kickoffAt ? Date.parse(b.kickoffAt) : Number.NaN;
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    if (currentFilter === "upcoming") return aTime - bTime;
    return bTime - aTime;
  });

  if (filtered.length === 0) {
    const isEmptyRegion = selectedConfederation !== "all" || Boolean(selectedCountry);
    const message = currentFilter === "upcoming" && upcomingLoading
      ? t("upcoming_loading", "Loading additional fixtures...")
      : isEmptyRegion
        ? t("matches_empty_region", "No data available.")
        : t("matches_empty", "No matches found.");
    container.innerHTML = `<div class="panel" style="text-align:center;color:var(--text-secondary);">${escapeHtml(message)}</div>`;
    return;
  }

  const grouped = groupMatchesByCompetition(filtered.slice(0, visibleMatchLimit));

  container.innerHTML = Object.entries(grouped)
    .map(([groupTitle, matches]) => {
      const separator = groupTitle.indexOf(" — ");
      const localizedGroupTitle = separator === -1
        ? groupTitle
        : `${getLocalizedCountryName(groupTitle.slice(0, separator), lang)} — ${getLocalizedCompetitionName(groupTitle.slice(separator + 3), lang)}`;
      return `
      <div class="league-group">
        <div class="league-header">
          <span>${escapeHtml(localizedGroupTitle)}</span>
          <span style="color:var(--text-muted);font-weight:500;">${formatNumber(matches.length, lang)}</span>
        </div>
        ${matches
          .map((m) => {
            const kickoffLabel = m.kickoffAt ? formatKickoffTime(m.kickoffAt, lang) : m.time || "";
            const kickoffDate = m.kickoffAt
              ? formatMatchDate(m.kickoffAt, lang)
              : m.matchDate
                ? formatMatchDate(`${m.matchDate}T00:00:00Z`, lang)
                : "";
            const matchDateTime = kickoffDate
              ? `${kickoffDate}${kickoffLabel ? ` · ${kickoffLabel}` : ""}`
              : kickoffLabel || "--:--";
            const scoreText = formatScore(m.homeScore, m.awayScore, m.status, lang);
            const detailDate = m.id.startsWith("highlightly-") && m.kickoffAt
              ? `&amp;date=${encodeURIComponent(m.kickoffAt.slice(0, 10))}` : "";
            return `
          <div class="match-card">
            <div class="match-status">
              ${
                m.status === "live"
                  ? `<span class="badge-live">${t("status_live", "LIVE")} ${escapeHtml(formatDigits(m.minute, lang))}</span>`
                  : m.status === "finished"
                  ? `<strong>${t("status_ft", "FT")}</strong>`
                  : `<span>${t("status_ns", "Scheduled")}</span>`
              }
              <span>${escapeHtml(matchDateTime)}</span>
            </div>
            <div class="team home">
              <span>${escapeHtml(getLocalizedTeamName(m.home, lang))}</span>
              ${renderTeamBadge(m.home, m.homeCode, m.country, m.competition, m.homeLogo)}
            </div>
            <div class="match-score">${escapeHtml(scoreText)}</div>
            <div class="team away">
              ${renderTeamBadge(m.away, m.awayCode, m.country, m.competition, m.awayLogo)}
              <span>${escapeHtml(getLocalizedTeamName(m.away, lang))}</span>
            </div>
            <div class="match-actions">
              <a class="btn" href="./pages/match/index.html?id=${encodeURIComponent(m.id)}${detailDate}">${t("btn_details", "Details")}</a>
            </div>
          </div>`;
          })
          .join("")}
      </div>`
    })
    .join("");

  if (filtered.length > visibleMatchLimit) {
    const count = t("matches_showing", "Showing {shown} of {total} matches.")
      .replace("{shown}", formatNumber(visibleMatchLimit, lang))
      .replace("{total}", formatNumber(filtered.length, lang));
    container.insertAdjacentHTML("beforeend", `<div class="panel" style="text-align:center;">
      <p>${escapeHtml(count)}</p>
      <button id="showMoreMatches" class="btn" type="button">${escapeHtml(t("matches_show_more", "Show more matches"))}</button>
    </div>`);
    document.getElementById("showMoreMatches").addEventListener("click", () => {
      visibleMatchLimit += MATCH_PAGE_SIZE;
      renderMatches();
    });
  }
}

async function refreshHighlightlyMatches() {
  if (highlightlyRefreshInProgress) return;
  highlightlyRefreshInProgress = true;
  try {
    const result = await fetchHighlightlyMatches();
    highlightlyMatches = result.matches;
    matchBadgeIndex = buildMatchBadgeIndex([...sportScoreMatches, ...highlightlyMatches]);
    highlightlyResult = { ...result, available: true };
  } catch (error) {
    console.error("Unable to load Highlightly matches:", error);
    highlightlyResult = { available: false, errors: true, truncated: false };
  } finally {
    highlightlyRefreshInProgress = false;
    renderCountryPickers();
    renderHighlightlyNotice();
    renderSourceBanner();
    renderMatches();
  }
}

async function refreshSportScoreMatches() {
  if (sportScoreRefreshInProgress) return;
  sportScoreRefreshInProgress = true;
  try {
    sportScoreResult = await fetchSportScoreMatches();
    sportScoreMatches = sportScoreResult.matches;
    matchBadgeIndex = buildMatchBadgeIndex([...sportScoreMatches, ...highlightlyMatches]);
  } catch (error) {
    console.error("Unable to load SportScore matches:", error);
    sportScoreResult = { available: false, errors: 1, truncated: false };
  } finally {
    sportScoreRefreshInProgress = false;
    renderCountryPickers();
    renderSportScoreNotice();
    renderSourceBanner();
    renderMatches();
  }
}

async function refreshUpcomingMatches() {
  if (upcomingLoading || Date.now() < nextUpcomingRefresh) return;
  upcomingLoading = true;
  renderUpcomingNotice();
  if (currentFilter === "upcoming") renderMatches();
  try {
    const result = await fetchUpcomingMatches();
    upcomingMatches = result.matches;
    upcomingAvailable = result.available;
    upcomingHasErrors = result.errors.length > 0;
    nextUpcomingRefresh = Date.now() + (result.errors.length ? 60 * 1000 : 5 * 60 * 1000);
  } catch (error) {
    console.error("Unable to load upcoming fixtures:", error);
    upcomingAvailable = false;
    nextUpcomingRefresh = Date.now() + 60 * 1000;
  } finally {
    upcomingLoading = false;
    renderSourceBanner();
    renderUpcomingNotice();
    if (currentFilter === "upcoming") renderMatches();
  }
}

async function refreshMatches() {
  if (refreshInProgress) return;
  refreshInProgress = true;
  try {
    const result = await fetchMatches();
    allMatches = result.matches;
    lastUpdatedAt = result.lastUpdated;

    hasVerifiedMatches = result.source !== "demo" && result.source !== "demo-fallback";
    renderCountryPickers();
    renderSourceBanner();
    renderSyncStatus();
    renderMatches();
    if (currentFilter === "upcoming") refreshUpcomingMatches();
  } catch (error) {
    console.error("Unable to refresh homepage matches:", error);
  } finally {
    refreshInProgress = false;
  }
}

function renderStandingsDirectory() {
  const countrySelect = document.getElementById("standingsCountrySelect");
  const leagueSelect = document.getElementById("standingsLeagueSelect");
  const note = document.getElementById("standingsDirectoryNote");
  if (!countrySelect || !leagueSelect) return;

  if (!standingsLeagues.length) {
    countrySelect.disabled = true;
    leagueSelect.disabled = true;
    return;
  }

  const lang = document.documentElement.getAttribute("lang") || "en";
  const countries = [...new Set(standingsLeagues.map((league) => league.country))]
    .sort((a, b) => a.localeCompare(b));
  countrySelect.innerHTML = countries.map((country) =>
    `<option value="${escapeHtml(country)}">${escapeHtml(getLocalizedCountryName(country, lang))}</option>`
  ).join("");
  if (!countries.includes(selectedStandingsCountry)) {
    selectedStandingsCountry = countries.includes("England") ? "England" : countries[0];
  }
  countrySelect.value = selectedStandingsCountry;
  countrySelect.disabled = false;

  const leagues = standingsLeagues.filter((league) => league.country === selectedStandingsCountry);
  leagueSelect.innerHTML = leagues.map((league) =>
    `<option value="${escapeHtml(league.name)}">${escapeHtml(getLocalizedCompetitionName(league.name, lang))}</option>`
  ).join("");
  if (!leagues.some((league) => league.name === selectedStandingsLeague)) {
    selectedStandingsLeague = leagues[0]?.name || "";
  }
  leagueSelect.value = selectedStandingsLeague;
  leagueSelect.disabled = leagues.length === 0;

  if (note && standingsDirectoryNote) note.textContent = standingsDirectoryNote;
}

async function loadStandingsDirectory() {
  try {
    const directory = await fetchLeagueDirectory();
    standingsLeagues = directory.leagues;
    standingsDirectoryNote = directory.note;
    standingsDirectoryFailed = false;
    renderCountryPickers();
    const previousSelection = `${selectedStandingsCountry}\u0000${selectedStandingsLeague}`;
    renderStandingsDirectory();
    const currentSelection = `${selectedStandingsCountry}\u0000${selectedStandingsLeague}`;
    if (previousSelection !== currentSelection) {
      standingsResult = null;
      standingsFailed = false;
      renderStandings();
      refreshStandings();
    } else {
      renderStandings();
    }
  } catch (error) {
    standingsDirectoryFailed = true;
    console.error("Unable to load worldwide league directory:", error);
    const countrySelect = document.getElementById("standingsCountrySelect");
    const leagueSelect = document.getElementById("standingsLeagueSelect");
    const note = document.getElementById("standingsDirectoryNote");
    if (countrySelect) countrySelect.disabled = true;
    if (leagueSelect) leagueSelect.disabled = true;
    if (note) note.textContent = t(
      "standings_directory_unavailable",
      "Countries and leagues are unavailable. Please try again later."
    );
    renderStandings();
  }
}

function renderStandings() {
  const status = document.getElementById("standingsStatus");
  const table = document.getElementById("standingsTable");
  const body = document.getElementById("standingsRows");
  const title = document.getElementById("standingsTitle");
  const sources = document.getElementById("standingsSourceLinks");
  if (!status || !table || !body || !title) return;

  const titleTemplate = t("standings_title_template", "{league} Standings");
  const lang = document.documentElement.getAttribute("lang") || "en";
  title.textContent = titleTemplate.replace(
    "{league}",
    getLocalizedCompetitionName(selectedStandingsLeague || t("sidebar_standings", "Standings"), lang)
  );
  if (sources) {
    const sourceLinks = {
      "OpenLigaDB": '<a href="https://www.openligadb.de/">OpenLigaDB</a>',
      "API-Football": '<a href="https://www.api-football.com/">API-Football</a>'
    };
    const selectedSource = standingsResult?.source;
    sources.innerHTML = selectedSource
      ? sourceLinks[selectedSource] || `${sourceLinks.OpenLigaDB} / ${sourceLinks["API-Football"]}`
      : `${sourceLinks.OpenLigaDB} / ${sourceLinks["API-Football"]}`;
  }
  const rows = standingsResult?.data || [];
  table.hidden = rows.length === 0;
  body.innerHTML = rows.map((row) => {
    const url = getTeamImageUrl(badgeDirectory, {
      name: row.team,
      country: standingsResult?.country || "",
      competition: standingsResult?.competition || ""
    });
    return `
      <tr>
        <td>${formatNumber(row.position, lang)}</td>
        <td><span class="standings-team">${url ? `<img class="team-image" src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ""}<span>${escapeHtml(getLocalizedTeamName(row.team, lang))}</span></span></td>
        <td>${formatNumber(row.played, lang)}</td>
        <td>${formatNumber(row.points, lang)}</td>
      </tr>`;
  }).join("");

  if (!rows.length) {
    status.textContent = standingsDirectoryFailed
      ? t("standings_directory_unavailable", "Countries and leagues are unavailable. Please try again later.")
      : !selectedStandingsLeague
        ? t("standings_no_leagues", "No leagues are available for this country.")
        : standingsResult?.available === false
          ? t("standings_competition_unavailable", "Standings are unavailable for this competition.")
          : standingsFailed
            ? t("standings_unavailable", "Standings are unavailable. Please try again later.")
            : standingsResult
              ? t("standings_empty", "No standings are available for this season.")
              : t("standings_loading", "Loading standings...");
  } else {
    const season = standingsResult.season;
    const dateLocale = lang === "ar" ? "ar-u-nu-arab" : lang;
    const time = new Intl.DateTimeFormat(dateLocale, {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC"
    }).format(new Date(standingsResult.retrievedAt));
    const seasonLabel = `${formatNumber(season, lang)}/${formatNumber(String(season + 1).slice(-2), lang)}`;
    status.textContent = `${seasonLabel} · ${t("standings_retrieved", "Retrieved")} ${time} UTC · ${t("standings_delayed", "Provider data may be delayed.")}${standingsFailed ? ` ${t("standings_refresh_failed", "Refresh failed; showing the last available table.")}` : ""}`;
  }
}

async function refreshStandings() {
  const requestId = ++standingsRequestId;
  const country = selectedStandingsCountry;
  const competition = selectedStandingsLeague;
  if (!country || !competition) {
    standingsResult = null;
    standingsFailed = false;
    renderStandings();
    return;
  }
  try {
    const result = await fetchStandingsForLeague(country, competition);
    if (requestId !== standingsRequestId) return;
    standingsResult = result;
    standingsFailed = false;
  } catch (error) {
    if (requestId !== standingsRequestId) return;
    standingsFailed = true;
    console.error(`Unable to load ${competition} standings:`, error);
  } finally {
    if (requestId === standingsRequestId) renderStandings();
  }
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  document.getElementById("matchesContainer")?.addEventListener("error", handleTeamImageError, true);
  document.getElementById("standingsRows")?.addEventListener("error", handleTeamImageError, true);
  loadTeamBadgeDirectory()
    .then((directory) => {
      badgeDirectory = directory;
      if (allMatches.length || sportScoreMatches.length || highlightlyMatches.length) renderMatches();
      if (standingsResult) renderStandings();
    })
    .catch((error) => {
      console.error("Unable to load team badges:", error);
      const status = document.getElementById("teamImageStatus");
      if (status) status.textContent = "Some team badges are unavailable.";
    });

  const route = getRouteParams();
  currentFilter = route.filter === "all" ? "finished" : route.filter;
  if (!["finished", "live", "upcoming"].includes(currentFilter)) currentFilter = "finished";
  searchQuery = route.q;

  const searchInput = document.getElementById("matchSearchInput");
  if (searchInput) searchInput.value = searchQuery;

  const langSelect = document.getElementById("languageSelect");
  const initialLang = getSavedLanguage(APP_CONFIG.defaultLanguage);
  if (langSelect) langSelect.value = initialLang;

  await loadLanguage(initialLang, { version: "arabic-all-results-v1" });
  renderCountryPickers();
  renderCurrentDate();
  renderStandingsDirectory();
  renderStandings();
  refreshStandings();
  loadStandingsDirectory();
  standingsTimer = setInterval(refreshStandings, 60 * 1000);

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);

  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value, { version: "arabic-all-results-v1" });
    renderCountryPickers();
    renderCurrentDate();
    renderMatches();
    renderStandingsDirectory();
    renderStandings();
    renderSourceBanner();
    renderUpcomingNotice();
    renderSportScoreNotice();
    renderHighlightlyNotice();
  });

  document.querySelectorAll("[data-filter]").forEach((btn) => {
    const filterVal = btn.getAttribute("data-filter");
    btn.classList.toggle("btn-primary", filterVal === currentFilter);
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-filter]").forEach((b) => b.classList.remove("btn-primary"));
      btn.classList.add("btn-primary");
      currentFilter = filterVal;
      visibleMatchLimit = MATCH_PAGE_SIZE;
      syncUrlParams({ filter: currentFilter, q: searchQuery });
      renderSourceBanner();
      renderUpcomingNotice();
      renderHighlightlyNotice();
      renderMatches();
      if (currentFilter === "upcoming") refreshUpcomingMatches();
    });
  });

  document.querySelectorAll("[data-confederation], [data-country]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedConfederation = btn.getAttribute("data-confederation") || "all";
      selectedCountry = btn.getAttribute("data-country") || "";
      renderCountryPickers();
      syncCountryFilterButtons();
      visibleMatchLimit = MATCH_PAGE_SIZE;
      renderMatches();
    });
  });

  document.querySelectorAll("[data-country-picker]").forEach((select) => {
    select.addEventListener("change", () => {
      const region = select.getAttribute("data-country-picker");
      if (select.value === "__all__") {
        selectedConfederation = region;
        selectedCountry = "";
      } else {
        selectedConfederation = "all";
        selectedCountry = select.value;
      }
      renderCountryPickers();
      syncCountryFilterButtons();
      visibleMatchLimit = MATCH_PAGE_SIZE;
      renderMatches();
    });
  });

  const standingsCountrySelect = document.getElementById("standingsCountrySelect");
  standingsCountrySelect?.addEventListener("change", () => {
    selectedStandingsCountry = standingsCountrySelect.value;
    selectedStandingsLeague = "";
    renderStandingsDirectory();
    standingsResult = null;
    standingsFailed = false;
    renderStandings();
    refreshStandings();
  });

  const standingsLeagueSelect = document.getElementById("standingsLeagueSelect");
  standingsLeagueSelect?.addEventListener("change", () => {
    selectedStandingsLeague = standingsLeagueSelect.value;
    standingsResult = null;
    standingsFailed = false;
    renderStandings();
    refreshStandings();
  });

  searchInput?.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    visibleMatchLimit = MATCH_PAGE_SIZE;
    syncUrlParams({ filter: currentFilter, q: searchQuery });
    renderMatches();
  });

  renderUpcomingNotice();
  refreshSportScoreMatches();
  sportScoreTimer = setInterval(refreshSportScoreMatches, 60 * 1000);
  refreshHighlightlyMatches();
  highlightlyTimer = setInterval(refreshHighlightlyMatches, 10 * 60 * 1000);
  if (currentFilter === "upcoming") refreshUpcomingMatches();
  await refreshMatches();
  unsubscribeRealtime = await subscribeToLiveMatchUpdates(() => {
    refreshMatches();
  });
  refreshTimer = setInterval(refreshMatches, APP_CONFIG.matchRefreshIntervalMs);
}

window.addEventListener("beforeunload", () => {
  if (refreshTimer) clearInterval(refreshTimer);
  if (standingsTimer) clearInterval(standingsTimer);
  if (sportScoreTimer) clearInterval(sportScoreTimer);
  if (highlightlyTimer) clearInterval(highlightlyTimer);
  unsubscribeRealtime?.();
});

bootstrap();