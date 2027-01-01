import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import { escapeHtml } from "./utils.js?v=sportapi-v1";
import { getTeamImageUrl, loadTeamBadgeDirectory } from "./history-team-images.js?v=dashboard-images-v1";
import {
  buildDecades,
  buildHistoryFilterOptions,
  fetchHistoricalRecords,
  sortHistoricalRecords
} from "./history-service.js?v=history-complete-pagination-v2";

let activeDecade = "";
let archiveRecords = [];
let currentPage = 1;
let latestRequest = 0;
let latestOptionsRequest = 0;
let pendingOptions = null;
let optionRecords = [];
let optionStatus = { loading: true, note: "" };
let badgeDirectory = null;
const RESULTS_PER_PAGE = 100;
const CUSTOM_VALUE = "__other__";

function filterValue(name) {
  const select = document.getElementById(`${name}Filter`);
  return select.value === CUSTOM_VALUE
    ? document.getElementById(`${name}Custom`).value.trim()
    : select.value;
}

function updateCustomField(name) {
  const custom = document.getElementById(`${name}Filter`).value === CUSTOM_VALUE;
  document.getElementById(`${name}CustomLabel`).hidden = !custom;
  document.getElementById(`${name}Custom`).required = custom;
}

function setFilterOptions(name, values, allLabel) {
  const select = document.getElementById(`${name}Filter`);
  const current = select.value;
  const options = [...values];
  if (current && current !== CUSTOM_VALUE && !options.includes(current)) options.push(current);
  select.innerHTML = `<option value="">${escapeHtml(allLabel)}</option>` +
    options.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("") +
    `<option value="${CUSTOM_VALUE}">${escapeHtml(t("history_filter_other", "Other..."))}</option>`;
  select.value = current;
  updateCustomField(name);
}

function renderFilterOptions() {
  const options = buildHistoryFilterOptions(optionRecords, filterValue("country"));
  setFilterOptions("country", options.countries, t("history_filter_all_countries", "All countries"));
  setFilterOptions("competition", options.competitions, t("history_filter_all_competitions", "All competitions"));
  setFilterOptions("team", options.teams, t("history_filter_all_teams", "All clubs and teams"));
}

function updateCountryOptions() {
  for (const dependent of ["competition", "team"]) {
    document.getElementById(`${dependent}Filter`).value = "";
    document.getElementById(`${dependent}Custom`).value = "";
  }
  renderFilterOptions();
}

function renderYearOptions() {
  const select = document.getElementById("yearFilter");
  const current = select.value;
  const decade = buildDecades(APP_CONFIG.historyStartYear).find((item) => item.label === activeDecade);
  const years = [];
  for (let year = decade.end; year >= decade.start; year--) years.push(year);
  select.innerHTML = `<option value="">${escapeHtml(t("history_filter_all_years", "All years"))}</option>` +
    years.map((year) => `<option value="${year}">${year}</option>`).join("");
  select.value = years.includes(Number(current)) ? current : "";
}

function renderOptionStatus() {
  const status = document.getElementById("filterOptionsStatus");
  status.textContent = optionStatus.loading
    ? t("history_filter_loading", "Loading filter options...")
    : `${t("history_filter_coverage", "Options are based on available records and may be incomplete.")} ${optionStatus.note}`;
}

function getOptionResult(decade, year) {
  const key = `${decade}:${year}`;
  if (pendingOptions?.key === key) return pendingOptions.promise;
  const promise = fetchHistoricalRecords({ decade, year });
  pendingOptions = { key, promise };
  const clear = () => { if (pendingOptions?.promise === promise) pendingOptions = null; };
  promise.then(clear, clear);
  return promise;
}

async function loadFilterOptions() {
  const request = ++latestOptionsRequest;
  const decade = activeDecade;
  const year = document.getElementById("yearFilter").value;
  optionRecords = [];
  optionStatus = { loading: true, note: "" };
  renderFilterOptions();
  renderOptionStatus();
  try {
    const result = await getOptionResult(decade, year);
    if (request !== latestOptionsRequest) return;
    optionRecords = result.records;
    optionStatus = { loading: false, note: result.coverageNote };
    renderFilterOptions();
    renderOptionStatus();
  } catch (error) {
    console.error("Unable to load history filter options:", error);
    if (request !== latestOptionsRequest) return;
    optionStatus = { loading: false, note: t("history_filter_error", "Filter options could not be loaded. Use Other to search.") };
    renderOptionStatus();
  }
}

function teamImage(team, competition) {
  const name = team?.name_en || "";
  const url = getTeamImageUrl(badgeDirectory, { name, competition: competition?.name_en, country: competition?.countries?.name_en });
  return url ? `<img class="team-image" src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : "";
}

function renderDecadeButtons() {
  const container = document.getElementById("archiveDecades");
  if (!container) return;

  const decades = buildDecades(APP_CONFIG.historyStartYear).reverse();
  const yearFilter = document.getElementById("yearFilter");
  container.innerHTML = decades
    .map(
      (d) => `
      <button class="btn ${activeDecade === d.label ? "btn-primary" : ""}" data-decade="${d.label}" aria-pressed="${activeDecade === d.label}" type="button">
        ${d.label}
      </button>`
    )
    .join("");

  container.querySelectorAll("[data-decade]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const selectedDecade = btn.getAttribute("data-decade");
      if (selectedDecade !== activeDecade && yearFilter) yearFilter.value = "";
      activeDecade = selectedDecade;
      renderYearOptions();
      renderDecadeButtons();
      loadFilterOptions();
      loadArchive();
    });
  });
}

async function loadArchive() {
  const request = ++latestRequest;
  archiveRecords = [];
  const year = document.getElementById("yearFilter")?.value || "";
  const country = filterValue("country");
  const competition = filterValue("competition");
  const team = filterValue("team");
  const noteEl = document.getElementById("coverageNote");
  const listEl = document.getElementById("archiveResults");
  if (noteEl) noteEl.textContent = "Loading historical results...";
  if (listEl) listEl.textContent = "";
  try {
    const result = country || competition || team
      ? await fetchHistoricalRecords({
          decade: activeDecade, year, country, competition, team,
          exactCountry: document.getElementById("countryFilter").value !== CUSTOM_VALUE,
          exactCompetition: document.getElementById("competitionFilter").value !== CUSTOM_VALUE,
          exactTeam: document.getElementById("teamFilter").value !== CUSTOM_VALUE
        })
      : await getOptionResult(activeDecade, year);
    if (request !== latestRequest) return;
    archiveRecords = sortHistoricalRecords(result.records);
    currentPage = 1;
    if (noteEl) noteEl.textContent = result.coverageNote;
    renderArchiveResults();
  } catch (error) {
    console.error("Unable to load historical results:", error);
    if (request !== latestRequest) return;
    if (noteEl) noteEl.textContent = "Historical results could not be loaded. Please try again.";
  }
}

function renderArchiveResults() {
  const listEl = document.getElementById("archiveResults");
  if (!listEl) return;

  if (archiveRecords.length === 0) {
    listEl.innerHTML = `<div class="panel" style="color:var(--text-secondary);">No verified matches available for this selection.</div>`;
    return;
  }

  const totalPages = Math.ceil(archiveRecords.length / RESULTS_PER_PAGE);
  currentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIndex = (currentPage - 1) * RESULTS_PER_PAGE;
  const records = archiveRecords.slice(startIndex, startIndex + RESULTS_PER_PAGE);
  const matchCards = records
    .map((r) => {
      const scoreObj = Array.isArray(r.match_scores) ? r.match_scores[0] : r.match_scores;
      const ft =
        scoreObj?.home_fulltime !== null && scoreObj?.home_fulltime !== undefined
          ? `${scoreObj.home_fulltime} - ${scoreObj.away_fulltime}`
          : "Data unavailable";
      return `
        <div class="match-card">
          <div class="match-status"><strong>${escapeHtml(r.match_date)}</strong></div>
          <div class="team home"><span>${escapeHtml(r.home_team?.name_en || "Data unavailable")}</span>${teamImage(r.home_team, r.competitions)}</div>
          <div class="match-score">${escapeHtml(ft)}</div>
          <div class="team away">${teamImage(r.away_team, r.competitions)}<span>${escapeHtml(r.away_team?.name_en || "Data unavailable")}</span></div>
          <div class="match-actions"><span style="color:var(--text-secondary);font-size:0.8rem;">${escapeHtml(r.competitions?.name_en)}</span></div>
        </div>
      `;
    })
    .join("");
  const firstResult = startIndex + 1;
  const lastResult = startIndex + records.length;
  const pagination = totalPages > 1
    ? `
      <div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <span>Showing ${firstResult}–${lastResult} of ${archiveRecords.length} matches</span>
        <div style="display:flex;gap:8px;">
          <button class="btn" type="button" data-page="${currentPage - 1}" ${currentPage === 1 ? "disabled" : ""}>Previous</button>
          <span style="align-self:center;">Page ${currentPage} of ${totalPages}</span>
          <button class="btn" type="button" data-page="${currentPage + 1}" ${currentPage === totalPages ? "disabled" : ""}>Next</button>
        </div>
      </div>
    `
    : "";
  listEl.innerHTML = `${pagination}${matchCards}${pagination}`;
  listEl.querySelectorAll(".team-image").forEach((image) => {
    image.addEventListener("error", () => { image.hidden = true; });
  });
  listEl.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      currentPage = Number(button.getAttribute("data-page"));
      renderArchiveResults();
      document.getElementById("archiveResults")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  const langSelect = document.getElementById("languageSelect");
  const lang = getSavedLanguage(APP_CONFIG.defaultLanguage);
  if (langSelect) langSelect.value = lang;
  const params = new URLSearchParams(window.location.search);
  const decades = buildDecades(APP_CONFIG.historyStartYear);
  activeDecade = decades.find((decade) => decade.label === params.get("decade"))?.label || decades[decades.length - 1].label;
  renderYearOptions();
  renderFilterOptions();
  renderDecadeButtons();

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value, { version: "history-dropdowns-v1" });
    renderYearOptions();
    renderFilterOptions();
    renderOptionStatus();
  });
  document.getElementById("yearFilter").addEventListener("change", () =>
    Promise.all([loadFilterOptions(), loadArchive()])
  );
  for (const name of ["country", "competition", "team"]) {
    document.getElementById(`${name}Filter`).addEventListener("change", () => {
      updateCustomField(name);
      if (name === "country") updateCountryOptions();
    });
  }
  document.getElementById("countryCustom").addEventListener("change", updateCountryOptions);
  document.getElementById("archiveFilters")?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadArchive();
  });
  loadTeamBadgeDirectory()
    .then((directory) => {
      badgeDirectory = directory;
      if (archiveRecords.length) renderArchiveResults();
    })
    .catch((error) => {
      console.error("Unable to load team badges:", error);
      const note = document.getElementById("badgeNote");
      if (note) note.textContent = "Club badges are currently unavailable. Country flags may still be shown.";
    });
  const languageReady = loadLanguage(lang, { version: "history-dropdowns-v1" }).then(() => {
    renderYearOptions();
    renderFilterOptions();
    renderOptionStatus();
  });
  await Promise.all([languageReady, loadFilterOptions(), loadArchive()]);
}

bootstrap();