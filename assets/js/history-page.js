import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import { escapeHtml } from "./utils.js?v=sportapi-v1";
import { findClubBadge, findNationalFlag } from "./history-team-images.js?v=history-images-v1";
import {
  buildDecades,
  fetchHistoricalRecords,
  sortHistoricalRecords
} from "./history-service.js?v=history-filters-v2";

let activeDecade = "";
let archiveRecords = [];
let currentPage = 1;
let latestRequest = 0;
let badgeDirectory = null;
const RESULTS_PER_PAGE = 100;

function teamImage(team, competition) {
  const name = team?.name_en || "";
  const url = findNationalFlag(competition?.name_en, name) ||
    findClubBadge(badgeDirectory, competition?.countries?.name_en, name);
  return url ? `<img class="history-team-image" src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : "";
}

function renderDecadeButtons() {
  const container = document.getElementById("archiveDecades");
  if (!container) return;

  const decades = buildDecades(APP_CONFIG.historyStartYear).reverse();
  const selected = decades.find((decade) => decade.label === activeDecade);
  const yearFilter = document.getElementById("yearFilter");
  if (selected && yearFilter) {
    yearFilter.min = String(selected.start);
    yearFilter.max = String(selected.end);
    yearFilter.placeholder = `Year (${selected.start}–${selected.end})`;
  }
  const hint = document.getElementById("archiveFilterHint");
  if (hint && selected) {
    hint.textContent = `All fields are optional. Search within ${selected.label}; combine fields to narrow the results. Coverage varies by competition and year. An API-Football lookup also requires a year and competition.`;
  }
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
      if (selectedDecade === activeDecade && yearFilter && !yearFilter.reportValidity()) return;
      activeDecade = selectedDecade;
      renderDecadeButtons();
      loadArchive();
    });
  });
}

async function loadArchive() {
  const request = ++latestRequest;
  archiveRecords = [];
  const year = document.getElementById("yearFilter")?.value || "";
  const country = document.getElementById("countryFilter")?.value.trim() || "";
  const competition = document.getElementById("competitionFilter")?.value.trim() || "";
  const team = document.getElementById("teamFilter")?.value.trim() || "";
  const noteEl = document.getElementById("coverageNote");
  const listEl = document.getElementById("archiveResults");
  if (noteEl) noteEl.textContent = "Loading historical results...";
  if (listEl) listEl.textContent = "";
  try {
    const result = await fetchHistoricalRecords({ decade: activeDecade, year, country, competition, team });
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
  listEl.querySelectorAll(".history-team-image").forEach((image) => {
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
  renderDecadeButtons();

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value, { version: "navigation-v1" });
  });
  document.getElementById("archiveFilters")?.addEventListener("submit", (event) => {
    event.preventDefault();
    loadArchive();
  });
  fetch(new URL("../data/team-badges.json", import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error(`Team badge directory HTTP ${response.status}`);
      return response.json();
    })
    .then((directory) => {
      if (!directory.countries || typeof directory.countries !== "object") throw new Error("Invalid team badge directory");
      badgeDirectory = directory;
      if (archiveRecords.length) renderArchiveResults();
    })
    .catch((error) => {
      console.error("Unable to load team badges:", error);
      const note = document.getElementById("badgeNote");
      if (note) note.textContent = "Club badges are currently unavailable. Country flags may still be shown.";
    });
  await Promise.all([loadLanguage(lang, { version: "navigation-v1" }), loadArchive()]);
}

bootstrap();