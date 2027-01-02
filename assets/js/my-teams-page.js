import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { escapeHtml, formatKickoffTime, formatMatchDate, formatNumber, formatScore } from "./utils.js?v=arabic-all-results-v1";
import {
  getLocalizedCompetitionName,
  getLocalizedCountryName,
  getLocalizedTeamName
} from "./team-name-localization.js?v=arabic-all-results-v1";
import { fetchSportScoreTeam, searchSportScoreTeams } from "./sportscore-service.js?v=persistent-provider-cache-v1";
import { fetchHighlightlyMatches } from "./highlightly-service.js?v=my-teams-source-fallback-v1";
import { loadClubDirectory, safeTeamLogoUrl } from "./history-team-images.js?v=my-teams-v3";
import { MAX_FAVORITES, readFavorites, saveFavorites, splitTeamMatches } from "./favorites-service.js?v=my-teams-live-status-v1";
import { fetchPremierLeagueStandings } from "./standings-service.js?v=persistent-provider-cache-v1";
import { dedupedFetch } from "./cache-service.js";
import { buildDecades, fetchHistoricalRecords } from "./history-service.js";

let favorites = [];
let selectedSlug = "";
let profile = null;
let standing = null;
let standingError = false;
let profileStatus = "";
let searchStatus = "";
let storageAvailable = true;
let searchRequest = 0;
let profileRequest = 0;
let teamDirectory = null;
let historyRequest = 0;
let historyDecade = "";
let teamHistory = null;
const localProviderSlugs = new Map();
const TRANSLATION_VERSION = "my-teams-source-fallback-v1";

const text = (key, fallback) => escapeHtml(t(key, fallback));

function badge(url) {
  return url ? `<img class="team-image" src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : "";
}

function renderSearch() {
  document.getElementById("searchStatus").textContent = searchStatus;
}

function renderCountryOptions() {
  const select = document.getElementById("teamCountry");
  const current = select.value;
  const countries = Object.keys(teamDirectory?.countries || {})
    .filter((country) => Array.isArray(teamDirectory.countries[country]) && teamDirectory.countries[country].length)
    .sort((a, b) => a.localeCompare(b));
  select.innerHTML = `<option value="">${text("my_teams_choose_country", "Choose a country")}</option>` +
    countries.map((country) =>
      `<option value="${escapeHtml(country)}">${escapeHtml(getLocalizedCountryName(country, document.documentElement.lang))}</option>`
    ).join("");
  select.disabled = !countries.length;
  select.value = countries.includes(current) ? current : "";
  renderClubOptions();
}

function renderClubOptions() {
  const country = document.getElementById("teamCountry").value;
  const select = document.getElementById("teamClub");
  const clubNames = new Map();
  for (const club of teamDirectory?.countries?.[country] || []) {
    for (const name of Array.isArray(club.names) ? club.names : []) {
      if (typeof name === "string" && name.trim() && !clubNames.has(name.trim())) {
        clubNames.set(name.trim(), { name: name.trim(), logo: club.logo || "" });
      }
    }
  }
  const clubs = [...clubNames.values()].sort((a, b) => a.name.localeCompare(b.name));
  select.innerHTML = `<option value="">${text("my_teams_choose_club", "Choose a club")}</option>` +
    clubs.map((club) =>
      `<option value="${escapeHtml(club.name)}">${escapeHtml(getLocalizedTeamName(club.name, document.documentElement.lang))}</option>`
    ).join("");
  select.disabled = !country || !clubs.length;
  document.getElementById("addClubButton").disabled = !select.value || !storageAvailable;
}

function renderFavorites() {
  const container = document.getElementById("favoriteTeams");
  if (!favorites.length) {
    container.innerHTML = `<p class="my-teams-note">${text("my_teams_empty", "Search for a club or national team to add it here.")}</p>`;
    return;
  }
  container.innerHTML = favorites.map((team) =>
    `<button type="button" class="btn ${team.slug === selectedSlug ? "btn-primary" : ""}" data-select="${escapeHtml(team.slug)}" aria-pressed="${team.slug === selectedSlug}">${escapeHtml(getLocalizedTeamName(team.name, document.documentElement.lang))}</button>`
  ).join("");
}

function matchList(matches, empty, dateOnly = false) {
  const lang = document.documentElement.lang || "en";
  const items = matches.slice(0, 10).map((match) => {
    const historyDate = dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(match.matchDate || "")
      ? `${match.matchDate}T12:00:00`
      : match.matchDate;
    const date = dateOnly
      ? formatMatchDate(historyDate, lang)
      : `${formatMatchDate(match.kickoffAt, lang)} · ${formatKickoffTime(match.kickoffAt, lang)}`;
    const location = match.country ? `${getLocalizedCountryName(match.country, lang)} — ` : "";
    return `<div class="match-card">
      <div class="match-status"><span>${escapeHtml(date)}</span><span>${escapeHtml(`${location}${getLocalizedCompetitionName(match.competition, lang)}`)}</span></div>
      <div class="team home"><span>${escapeHtml(getLocalizedTeamName(match.home, lang))}</span>${badge(match.homeLogo)}</div>
      <div class="match-score">${escapeHtml(formatScore(match.homeScore, match.awayScore, match.status, lang))}</div>
      <div class="team away">${badge(match.awayLogo)}<span>${escapeHtml(getLocalizedTeamName(match.away, lang))}</span></div>
      <div class="match-actions"><a class="btn" href="./pages/match/index.html?id=${encodeURIComponent(match.id)}">${text("btn_details", "Details")}</a></div>
    </div>`;
  }).join("");
  return items ? `<div class="league-group">${items}</div>` : `<div class="panel">${empty}</div>`;
}

function matchSection(title, matches, empty, dateOnly = false) {
  return `<section class="my-teams-section"><h3>${title}</h3>${matchList(matches, empty, dateOnly)}</section>`;
}

function historyTeamName(record, side) {
  const team = record[side];
  return typeof team === "string" ? team : team?.name_en || "";
}

function historicalMatch(record) {
  const score = Array.isArray(record.match_scores) ? record.match_scores[0] || {} : {};
  return {
    id: record.id,
    matchDate: record.match_date,
    status: record.status,
    country: record.competitions?.countries?.name_en || "",
    competition: record.competitions?.name_en || "",
    home: historyTeamName(record, "home_team"),
    away: historyTeamName(record, "away_team"),
    homeScore: score.home_fulltime ?? null,
    awayScore: score.away_fulltime ?? null
  };
}

function matchIdentity(match) {
  return [
    (match.matchDate || match.kickoffAt || "").slice(0, 10),
    normalizeClubName(match.home || ""),
    normalizeClubName(match.away || "")
  ].join("|");
}

function historySection(matches) {
  const decades = buildDecades();
  const currentDecade = decades[decades.length - 1]?.label || "";
  if (!historyDecade || !decades.some((decade) => decade.label === historyDecade)) {
    historyDecade = currentDecade;
  }
  const currentHistory = teamHistory?.slug === selectedSlug && teamHistory.decade === historyDecade
    ? teamHistory
    : null;
  const options = decades.slice().reverse().map((decade) =>
    `<option value="${escapeHtml(decade.label)}" ${decade.label === historyDecade ? "selected" : ""}>${escapeHtml(
      decade.label.split("–").map((year) => formatNumber(Number(year), document.documentElement.lang)).join("–")
    )}</option>`
  ).join("");
  const status = currentHistory?.status === "loading"
    ? text("my_teams_history_loading", "Loading archived matches...")
    : currentHistory?.status === "error"
      ? text("my_teams_history_failed", "Team history couldn't be loaded. Please try again.")
      : currentHistory?.status === "success"
        ? matches.length
          ? escapeHtml(t("my_teams_history_count", "Showing {count} archived matches for {period}.")
            .replace("{count}", formatNumber(matches.length, document.documentElement.lang))
            .replace("{period}", historyDecade.split("–")
              .map((year) => formatNumber(Number(year), document.documentElement.lang)).join("–")))
          : text("my_teams_history_empty", "No archived matches found for this team in this period.")
        : text("my_teams_history_prompt", "Choose a period to view archived matches for this team.");
  const buttonDisabled = currentHistory?.status === "loading" ? "disabled" : "";
  const results = currentHistory?.status === "success"
    ? `<div class="my-teams-history-results">${matchList(
      matches,
      text("my_teams_history_empty", "No archived matches found for this team in this period."),
      true
    )}</div>`
    : "";
  return `<section class="my-teams-section my-teams-history">
    <h3>${text("my_teams_history", "Historical matches")}</h3>
    <form id="teamHistoryForm" class="my-teams-history-form">
      <label for="teamHistoryDecade"><span>${text("my_teams_history_period", "History period")}</span>
        <select id="teamHistoryDecade" class="search-input">${options}</select>
      </label>
      <button class="btn btn-primary" type="submit" ${buttonDisabled}>${text("my_teams_load_history", "Load history")}</button>
    </form>
    <p class="my-teams-note" role="status">${status}</p>
    ${results}
  </section>`;
}

function renderProfile() {
  const container = document.getElementById("teamContent");
  if (!selectedSlug) {
    container.innerHTML = "";
    return;
  }
  if (!profile) {
    container.innerHTML = `<p class="panel">${escapeHtml(profileStatus || t("my_teams_loading", "Loading team..."))}</p>`;
    return;
  }
  const { team, matches, squad } = profile;
  const squadOpen = container.querySelector?.(".my-teams-squad")?.open;
  const groups = splitTeamMatches(matches);
  const liveEmpty = text("my_teams_no_live", "No live matches right now.");
  const recentMatches = groups.recent;
  const recentIdentities = new Set(recentMatches.map(matchIdentity));
  const historicalTeamKey = normalizeClubName(team.name);
  const historyMatches = (teamHistory?.slug === selectedSlug && teamHistory.decade === historyDecade
    ? teamHistory.matches
    : []).filter((match) =>
    normalizeClubName(match.home) === historicalTeamKey || normalizeClubName(match.away) === historicalTeamKey
  ).filter((match) => !recentIdentities.has(matchIdentity(match)));
  const squadItems = squad.map((player) =>
    `<li>${escapeHtml(player.name)}${player.position ? ` — ${escapeHtml(player.position)}` : ""}</li>`
  ).join("");
  container.innerHTML = `<div class="my-teams-content">
    <div class="my-teams-profile">
      <div class="my-teams-profile-info">${badge(team.logo)}<div><h2>${escapeHtml(getLocalizedTeamName(team.name, document.documentElement.lang))}</h2>
        <p class="my-teams-note">${escapeHtml(team.country ? getLocalizedCountryName(team.country, document.documentElement.lang) : t("my_teams_country_unknown", "Country unavailable"))}</p></div></div>
      <button class="btn" type="button" id="removeTeam">${text("my_teams_remove", "Remove favorite")}</button>
    </div>
    ${standing ? `<p class="panel">${text("my_teams_standing", "Premier League standing")}: #${formatNumber(standing.position, document.documentElement.lang)} · ${text("standings_played", "P")}: ${formatNumber(standing.played, document.documentElement.lang)} · ${text("standings_points", "Pts")}: ${formatNumber(standing.points, document.documentElement.lang)}</p>` : ""}
    ${standingError ? `<p class="my-teams-note">${text("my_teams_standings_partial", "Standings are unavailable or delayed.")}</p>` : ""}
    <p class="my-teams-note">${escapeHtml(profileStatus || t("my_teams_coverage", "SportScore supplies up to 50 team matches. Coverage and updates may vary."))}</p>
    ${matchSection(text("my_teams_live", "Live matches"), groups.live, liveEmpty)}
    ${matchSection(text("filter_upcoming", "Upcoming"), groups.upcoming, text("my_teams_no_upcoming", "No upcoming matches available."))}
    ${matchSection(text("my_teams_finished", "Finished matches"), groups.recent, text("my_teams_no_results", "No recent results available."))}
    ${historySection(historyMatches)}
    <details class="panel my-teams-squad" ${squadOpen ? "open" : ""}><summary>${text("my_teams_squad", "Squad")}</summary>
      ${squadItems ? `<ul>${squadItems}</ul>` : `<p class="my-teams-note">${text("my_teams_no_squad", "Squad information is unavailable.")}</p>`}
    </details>
  </div>`;
}

function normalizeCountryName(name) {
  const normalized = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return ({
    usa: "united states",
    "united states of america": "united states",
    turkiye: "turkey"
  })[normalized] || normalized;
}

function normalizeClubName(name) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((part) => !["afc", "cf", "club", "fc", "football", "sc", "sporting"].includes(part))
    .join(" ");
}

function localFavoriteSlug(country, club) {
  const identity = `${country}\u0000${club}`;
  let hash = 2166136261;
  for (let index = 0; index < identity.length; index += 1) {
    hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619) >>> 0;
  }
  const readable = `${country}-${club}`.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
  return `local-${readable || "team"}-${hash.toString(36)}`;
}

function addLocalFavorite(country, name) {
  const clubKey = normalizeClubName(name);
  const countryKey = normalizeCountryName(country);
  const existing = favorites.find((team) =>
    normalizeClubName(team.name) === clubKey && normalizeCountryName(team.country) === countryKey
  );
  if (existing) {
    searchStatus = t("my_teams_already_saved", "This club is already in your favorites.");
    renderSearch();
    loadTeam(existing.slug);
    return;
  }

  const directoryClub = teamDirectory?.countries?.[country]
    ?.find((club) => Array.isArray(club.names) && club.names.includes(name));
  const team = {
    name,
    slug: localFavoriteSlug(country, name),
    country,
    logo: safeTeamLogoUrl(directoryClub?.logo)
  };
  if (!updateFavorites([...favorites, team])) return;
  selectedSlug = team.slug;
  profile = { team, matches: [], squad: [] };
  standing = null;
  standingError = false;
  profileStatus = t(
    "my_teams_local_saved",
    "Saved in this browser. Live team details are temporarily unavailable from SportScore."
  );
  searchStatus = profileStatus;
  document.getElementById("teamClub").value = "";
  document.getElementById("addClubButton").disabled = true;
  renderSearch();
  renderFavorites();
  renderProfile();
  const request = ++profileRequest;
  loadAlternateTeamProfile(team, request, team.slug).then((alternate) => {
    if (!alternate || request !== profileRequest || selectedSlug !== team.slug) return;
    profile = alternate.profile;
    profileStatus = alternate.status;
    renderProfile();
  });
}

function storageError(error) {
  console.error("Unable to use saved favorites:", error);
  const status = document.getElementById("storageStatus");
  status.hidden = false;
  status.textContent = t("my_teams_storage_error", "Favorites could not be saved or loaded in this browser.");
}

function updateFavorites(next) {
  try {
    saveFavorites(localStorage, next);
    favorites = next;
    return true;
  } catch (error) {
    storageError(error);
    return false;
  }
}

async function resolveLocalFavorite(team, request, slug) {
  const expectedName = normalizeClubName(team.name);
  const expectedCountry = normalizeCountryName(team.country);
  const search = await searchSportScoreTeams(team.name);
  if (request !== profileRequest || selectedSlug !== slug) return null;

  const candidates = search.data.filter((candidate) =>
    normalizeClubName(candidate.name) === expectedName &&
    (!candidate.country || normalizeCountryName(candidate.country) === expectedCountry)
  );
  const verified = [];
  const verificationErrors = [];
  for (const candidate of candidates) {
    try {
      const result = await fetchSportScoreTeam(candidate.slug);
      if (request !== profileRequest || selectedSlug !== slug) return null;
      const actual = result.data.team;
      if (!actual.country || normalizeCountryName(actual.country) !== expectedCountry ||
          normalizeClubName(actual.name) !== expectedName) continue;
      verified.push(result);
    } catch (error) {
      verificationErrors.push(error);
    }
  }
  if (verificationErrors.length) throw verificationErrors[0];
  return verified.length === 1 ? verified[0] : null;
}

async function loadAlternateTeamProfile(team, request, slug) {
  try {
    const result = await fetchHighlightlyMatches();
    if (request !== profileRequest || selectedSlug !== slug) return null;
    const teamKey = normalizeClubName(team.name);
    const matches = result.matches.filter((match) =>
      normalizeClubName(match.home) === teamKey || normalizeClubName(match.away) === teamKey
    );
    if (!matches.length) return null;
    return {
      profile: { team, matches, squad: [] },
      status: t(
        "my_teams_alternate_source",
        "Showing available team matches from Highlightly; coverage and refresh timing may vary."
      )
    };
  } catch (error) {
    if (request === profileRequest && selectedSlug === slug) {
      console.error("Unable to load alternate match data for team:", error);
    }
    return null;
  }
}

async function loadTeam(slug, refresh = false) {
  if (selectedSlug !== slug) {
    historyRequest += 1;
    teamHistory = null;
  }
  if (slug.startsWith("local-")) {
    const team = favorites.find((favorite) => favorite.slug === slug);
    if (!team) return;
    const request = ++profileRequest;
    selectedSlug = slug;
    if (!refresh || !profile) {
      profile = { team, matches: [], squad: [] };
      profileStatus = t(
        "my_teams_local_saved",
        "Saved in this browser. Live team details are temporarily unavailable from SportScore."
      );
    }
    standing = null;
    standingError = false;
    renderFavorites();
    renderProfile();
    let result = null;
    try {
      const providerSlug = localProviderSlugs.get(slug);
      result = providerSlug
        ? await fetchSportScoreTeam(providerSlug)
        : await resolveLocalFavorite(team, request, slug);
    } catch (error) {
      if (request !== profileRequest || selectedSlug !== slug) return;
      console.error("Unable to load provider data for saved team:", error);
    }
    if (request !== profileRequest || selectedSlug !== slug) return;
    const alternate = !result || result.stale || result.data.invalid || !result.data.matches.length
      ? await loadAlternateTeamProfile(team, request, slug)
      : null;
    if (request !== profileRequest || selectedSlug !== slug) return;
    if (alternate) {
      profile = alternate.profile;
      profileStatus = alternate.status;
    } else if (result) {
      profile = result.data;
      localProviderSlugs.set(slug, result.data.team.slug);
      profileStatus = result.stale || result.data.invalid || !result.data.matches.length
        ? t("my_teams_partial", "Some team data may be delayed or incomplete.")
        : "";
    } else {
      profileStatus = t(
        "my_teams_local_data_unavailable",
        "This team is saved locally, but no verified live or fixture profile was found. Try again later."
      );
    }
    renderProfile();
    return;
  }
  const request = ++profileRequest;
  selectedSlug = slug;
  if (!refresh) {
    profile = null;
    standing = null;
    standingError = false;
    profileStatus = t("my_teams_loading", "Loading team...");
  }
  renderFavorites();
  renderProfile();
  try {
    const result = await fetchSportScoreTeam(slug);
    if (request !== profileRequest) return;
    if (result.stale || result.data.invalid || !result.data.matches.length) {
      const alternate = await loadAlternateTeamProfile(result.data.team, request, slug);
      if (request !== profileRequest) return;
      if (alternate) {
        profile = alternate.profile;
        standing = null;
        standingError = false;
        profileStatus = alternate.status;
        renderProfile();
        return;
      }
    }
    profile = result.data;
    profileStatus = result.stale || result.data.invalid || !result.data.matches.length
      ? t("my_teams_partial", "Some team data may be delayed or incomplete.")
      : "";
    if (profile.team.country === "England" && profile.matches.some((match) => match.competition === "English Premier League")) {
      try {
        const table = await dedupedFetch("my_teams_premier_standings", fetchPremierLeagueStandings, 60 * 1000);
        if (request !== profileRequest) return;
        const name = profile.team.name.trim().toLocaleLowerCase("en");
        standing = table.data.data.find((row) => row.team.trim().toLocaleLowerCase("en") === name) || null;
        standingError = table.stale;
      } catch (error) {
        if (request !== profileRequest) return;
        console.error("Unable to load team standings:", error);
        standingError = true;
      }
    } else {
      standing = null;
      standingError = false;
    }
  } catch (error) {
    if (request !== profileRequest) return;
    console.error("Unable to load team:", error);
    const favorite = favorites.find((team) => team.slug === slug);
    const alternate = favorite ? await loadAlternateTeamProfile(favorite, request, slug) : null;
    if (request !== profileRequest) return;
    if (alternate) {
      profile = alternate.profile;
      standing = null;
      standingError = false;
      profileStatus = alternate.status;
    } else {
      profileStatus = t("my_teams_load_error", "Team data could not be loaded. Please try again.");
    }
  }
  renderProfile();
}

async function loadTeamHistory() {
  if (!profile || !selectedSlug || !historyDecade) return;
  const request = ++historyRequest;
  const slug = selectedSlug;
  const decade = historyDecade;
  const teamName = profile.team.name;
  teamHistory = { slug, decade, status: "loading", matches: [] };
  renderProfile();
  try {
    const result = await fetchHistoricalRecords({ decade, team: teamName });
    if (request !== historyRequest || selectedSlug !== slug || historyDecade !== decade) return;
    const teamKey = normalizeClubName(teamName);
    const recentIdentities = new Set(splitTeamMatches(profile.matches).recent.map(matchIdentity));
    const matches = result.records.map(historicalMatch)
      .filter((match) => normalizeClubName(match.home) === teamKey || normalizeClubName(match.away) === teamKey)
      .filter((match) => !recentIdentities.has(matchIdentity(match)));
    teamHistory = { slug, decade, status: "success", matches };
  } catch (error) {
    if (request !== historyRequest || selectedSlug !== slug || historyDecade !== decade) return;
    console.error("Unable to load historical team matches:", error);
    teamHistory = { slug, decade, status: "error", matches: [] };
  }
  renderProfile();
}

async function bootstrap() {
  const language = document.getElementById("languageSelect");
  document.getElementById("teamCountry").disabled = true;
  try {
    initTheme("dark");
    language.value = getSavedLanguage("en");
  } catch (error) {
    storageAvailable = false;
    language.value = "en";
    storageError(error);
  }
  const [languageResult, directoryResult] = await Promise.allSettled([
    loadLanguage(language.value, { version: TRANSLATION_VERSION }),
    loadClubDirectory()
  ]);
  if (languageResult.status === "rejected") throw languageResult.reason;
  if (directoryResult.status === "fulfilled") {
    teamDirectory = directoryResult.value;
    renderCountryOptions();
  } else {
    console.error("Unable to load the country and club directory:", directoryResult.reason);
    const countrySelect = document.getElementById("teamCountry");
    countrySelect.innerHTML = `<option value="">${text("my_teams_directory_error", "The club directory could not be loaded. Please try again later.")}</option>`;
    searchStatus = t("my_teams_directory_error", "The club directory could not be loaded. Please try again later.");
    renderSearch();
  }
  try {
    if (storageAvailable) favorites = readFavorites(localStorage);
  } catch (error) {
    storageAvailable = false;
    storageError(error);
  }
  renderFavorites();
  if (favorites.length) loadTeam(favorites[0].slug);

  document.getElementById("themeToggleBtn").addEventListener("click", toggleTheme);
  language.addEventListener("change", async () => {
    await loadLanguage(language.value, { version: TRANSLATION_VERSION });
    renderCountryOptions();
    renderFavorites();
    renderSearch();
    renderProfile();
  });
  document.getElementById("teamCountry").addEventListener("change", () => {
    renderClubOptions();
    searchStatus = "";
    renderSearch();
  });
  document.getElementById("teamClub").addEventListener("change", () => {
    document.getElementById("addClubButton").disabled =
      !document.getElementById("teamClub").value || !storageAvailable;
    searchStatus = "";
    renderSearch();
  });
  document.getElementById("teamSearchForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const request = ++searchRequest;
    const country = document.getElementById("teamCountry").value;
    const club = document.getElementById("teamClub").value;
    if (!country || !club) return;
    if (favorites.length >= MAX_FAVORITES) {
      searchStatus = t("my_teams_limit", "You can save up to 25 teams.");
      renderSearch();
      return;
    }
    const selectedClubKey = normalizeClubName(club);
    const existing = favorites.find((team) =>
      normalizeClubName(team.name) === selectedClubKey &&
      normalizeCountryName(team.country) === normalizeCountryName(country)
    );
    if (existing) {
      searchStatus = t("my_teams_already_saved", "This club is already in your favorites.");
      renderSearch();
      loadTeam(existing.slug);
      return;
    }
    searchStatus = t("my_teams_searching", "Searching for the selected club...");
    renderSearch();
    try {
      const result = await searchSportScoreTeams(club);
      if (request !== searchRequest) return;
      const clubKey = normalizeClubName(club);
      const candidates = result.data.filter((team) => normalizeClubName(team.name) === clubKey &&
        (!team.country || normalizeCountryName(team.country) === normalizeCountryName(country)));
      const unique = [...new Map(candidates.map((team) => [team.slug, team])).values()];
      if (!unique.length) {
        addLocalFavorite(country, club);
        return;
      }
      const verifiedCandidates = [];
      const verificationErrors = [];
      for (const candidate of unique) {
        try {
          const result = await fetchSportScoreTeam(candidate.slug);
          if (request !== searchRequest) return;
          const actualCountry = result.data.team.country;
          if (!actualCountry) continue;
          if (normalizeCountryName(actualCountry) !== normalizeCountryName(country)) continue;
          if (normalizeClubName(result.data.team.name) !== clubKey) continue;
          verifiedCandidates.push({ candidate, team: result.data.team });
        } catch (error) {
          verificationErrors.push(error);
        }
      }
      if (verificationErrors.length) {
        throw verificationErrors[0];
      }
      if (verifiedCandidates.length !== 1) {
        addLocalFavorite(country, club);
        return;
      }
      const { candidate, team: verifiedTeam } = verifiedCandidates[0];
      const team = {
        ...candidate,
        name: verifiedTeam.name,
        country: verifiedTeam.country,
        logo: verifiedTeam.logo || candidate.logo
      };
      if (favorites.some((favorite) => favorite.slug === team.slug)) {
        searchStatus = t("my_teams_already_saved", "This club is already in your favorites.");
        renderSearch();
        return;
      }
      if (!updateFavorites([...favorites, team])) return;
      searchStatus = t("my_teams_added_to_favorites", "Club added to your favorite teams.");
      renderSearch();
      renderFavorites();
      document.getElementById("teamClub").value = "";
      document.getElementById("addClubButton").disabled = true;
      loadTeam(team.slug);
    } catch (error) {
      if (request !== searchRequest) return;
      console.error("Unable to search teams:", error);
      addLocalFavorite(country, club);
    }
    renderSearch();
  });
  document.getElementById("favoriteTeams").addEventListener("click", (event) => {
    const slug = event.target.closest("[data-select]")?.dataset.select;
    if (favorites.some((team) => team.slug === slug)) loadTeam(slug);
  });
  document.getElementById("teamContent").addEventListener("click", (event) => {
    if (!event.target.closest("#removeTeam")) return;
    if (!updateFavorites(favorites.filter((team) => team.slug !== selectedSlug))) return;
    profileRequest += 1;
    selectedSlug = "";
    profile = null;
    renderSearch();
    renderFavorites();
    renderProfile();
    if (favorites.length) loadTeam(favorites[0].slug);
  });
  document.getElementById("teamContent").addEventListener("change", (event) => {
    if (event.target.id !== "teamHistoryDecade") return;
    historyDecade = event.target.value;
    historyRequest += 1;
    teamHistory = null;
    renderProfile();
  });
  document.getElementById("teamContent").addEventListener("submit", (event) => {
    if (event.target.id !== "teamHistoryForm") return;
    event.preventDefault();
    loadTeamHistory();
  });
  document.addEventListener("error", (event) => {
    if (event.target instanceof HTMLImageElement && event.target.classList.contains("team-image")) event.target.hidden = true;
  }, true);
  setInterval(() => {
    if (selectedSlug && !document.hidden) loadTeam(selectedSlug, true);
  }, 60 * 1000);
}

bootstrap();
