import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import { escapeHtml } from "./utils.js?v=sportapi-v1";
import {
  buildDecades,
  fetchHistoricalRecords,
  sortHistoricalRecords
} from "./history-service.js?v=sportapi-v1";

let activeDecade = "";
let archiveRecords = [];
let currentPage = 1;
const RESULTS_PER_PAGE = 100;

function renderDecadeButtons() {
  const container = document.getElementById("archiveDecades");
  if (!container) return;

  const decades = buildDecades(APP_CONFIG.historyStartYear);
  container.innerHTML = decades
    .map(
      (d) => `
      <button class="btn ${activeDecade === d.label ? "btn-primary" : ""}" data-decade="${d.label}" type="button">
        ${d.label}
      </button>`
    )
    .join("");

  container.querySelectorAll("[data-decade]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeDecade = btn.getAttribute("data-decade");
      const yearFilter = document.getElementById("yearFilter");
      if (yearFilter) yearFilter.value = "";
      renderDecadeButtons();
      loadArchive();
    });
  });
}

function applyArchiveFilters() {
  const year = Number(document.getElementById("yearFilter")?.value);
  const currentYear = new Date().getFullYear();
  if (Number.isInteger(year) && year >= APP_CONFIG.historyStartYear && year <= currentYear) {
    const decadeStart = Math.floor(year / 10) * 10;
    activeDecade = `${decadeStart}–${Math.min(decadeStart + 9, currentYear)}`;
    renderDecadeButtons();
  }
  return loadArchive();
}

async function loadArchive() {
  const year = document.getElementById("yearFilter")?.value || "";
  const country = document.getElementById("countryFilter")?.value || "";
  const competition = document.getElementById("competitionFilter")?.value || "";
  const team = document.getElementById("teamFilter")?.value || "";

  const result = await fetchHistoricalRecords({
    decade: activeDecade,
    year,
    country,
    competition,
    team
  });
  archiveRecords = sortHistoricalRecords(result.records || []);
  currentPage = 1;

  const noteEl = document.getElementById("coverageNote");
  if (noteEl) noteEl.textContent = result.coverageNote;

  renderArchiveResults();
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
          <div class="team home"><span>${escapeHtml(r.home_team?.name_en || "Data unavailable")}</span></div>
          <div class="match-score">${escapeHtml(ft)}</div>
          <div class="team away"><span>${escapeHtml(r.away_team?.name_en || "Data unavailable")}</span></div>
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
  const yearFilter = document.getElementById("yearFilter");
  if (yearFilter) yearFilter.max = String(new Date().getFullYear());

  const langSelect = document.getElementById("languageSelect");
  const lang = getSavedLanguage(APP_CONFIG.defaultLanguage);
  if (langSelect) langSelect.value = lang;
  await loadLanguage(lang, { version: "navigation-v1" });

  const params = new URLSearchParams(window.location.search);
  activeDecade = params.get("decade") || "1960–1969";

  renderDecadeButtons();
  await loadArchive();

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value, { version: "navigation-v1" });
  });
  document.getElementById("archiveFilters")?.addEventListener("submit", (event) => {
    event.preventDefault();
    applyArchiveFilters();
  });
}

bootstrap();