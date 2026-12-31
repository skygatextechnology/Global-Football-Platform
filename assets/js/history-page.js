import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import {
  buildDecades,
  fetchHistoricalRecords,
  sortHistoricalRecords
} from "./history-service.js?v=history-finished-current-range";

let activeDecade = "";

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
      renderDecadeButtons();
      loadArchive();
    });
  });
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
  const records = sortHistoricalRecords(result.records || []);

  const noteEl = document.getElementById("coverageNote");
  if (noteEl) noteEl.textContent = result.coverageNote;

  const listEl = document.getElementById("archiveResults");
  if (!listEl) return;

  if (records.length === 0) {
    listEl.innerHTML = `<div class="panel" style="color:var(--text-secondary);">No verified matches available for this selection.</div>`;
    return;
  }

  listEl.innerHTML = records
    .map((r) => {
      const scoreObj = Array.isArray(r.match_scores) ? r.match_scores[0] : r.match_scores;
      const ft =
        scoreObj?.home_fulltime !== null && scoreObj?.home_fulltime !== undefined
          ? `${scoreObj.home_fulltime} - ${scoreObj.away_fulltime}`
          : "Data unavailable";
      return `
        <div class="match-card">
          <div class="match-status"><strong>${r.match_date}</strong></div>
          <div class="team home"><span>${r.home_team?.name_en || "Data unavailable"}</span></div>
          <div class="match-score">${ft}</div>
          <div class="team away"><span>${r.away_team?.name_en || "Data unavailable"}</span></div>
          <div class="match-actions"><span style="color:var(--text-secondary);font-size:0.8rem;">${r.competitions?.name_en || ""}</span></div>
        </div>
      `;
    })
    .join("");
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  const langSelect = document.getElementById("languageSelect");
  const lang = getSavedLanguage(APP_CONFIG.defaultLanguage);
  if (langSelect) langSelect.value = lang;
  await loadLanguage(lang);

  const params = new URLSearchParams(window.location.search);
  activeDecade = params.get("decade") || "1960–1969";

  renderDecadeButtons();
  await loadArchive();

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value);
  });
  document.getElementById("applyFiltersBtn")?.addEventListener("click", loadArchive);
}

bootstrap();