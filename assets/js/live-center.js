import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage, loadLanguage, t } from "./translation-service.js";
import {
  fetchLiveMatches,
  isLiveStatus,
  subscribeToLiveMatchUpdates
} from "./live-service.js?v=live-refresh-20s-v2";
import { escapeHtml, formatDigits, formatKickoffTime, formatMatchDate, formatScore, groupMatchesByCompetition } from "./utils.js?v=arabic-all-results-v1";
import { getLocalizedCompetitionName, getLocalizedCountryName, getLocalizedTeamName } from "./team-name-localization.js?v=arabic-all-results-v1";

let liveMatches = [];
let selectedCategory = "all";
let pollTimer = null;
let pollIntervalMs = APP_CONFIG.liveRefreshIntervalMs;
let unsubscribeRealtime = null;

function renderBanner(meta) {
  const banner = document.getElementById("liveStatusBanner");
  if (!banner) return;

  const utcTime = new Date(meta.cachedAt || Date.now()).toISOString().slice(11, 16);
  if (meta.stale) {
    banner.className = "demo-banner";
    banner.textContent = `Live data is temporarily delayed. Last updated: ${utcTime} UTC`;
  } else if (meta.fromCache) {
    banner.className = "panel";
    banner.style.marginBottom = "16px";
    banner.style.fontSize = "0.85rem";
    banner.textContent = `Cached live feed (rate-limit protected). Last updated: ${utcTime} UTC`;
  } else {
    banner.className = "panel";
    banner.style.marginBottom = "16px";
    banner.style.fontSize = "0.85rem";
    banner.textContent = `Live feed active. Last updated: ${utcTime} UTC`;
  }
}

function renderLiveFeed() {
  const container = document.getElementById("liveMatchesContainer");
  if (!container) return;
  const lang = document.documentElement.lang || "en";

  const filtered = liveMatches.filter((m) => {
    if (selectedCategory === "all") return true;
    return (m.category || "domestic_league") === selectedCategory;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="panel" style="text-align:center;color:var(--text-secondary);">${t("live_empty", "No live matches in this category right now.")}</div>`;
    return;
  }

  const grouped = groupMatchesByCompetition(filtered);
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
          <span>${matches.length}</span>
        </div>
        ${matches
          .map((m) => {
            const live = isLiveStatus(m.status);
            const score = formatScore(m.homeScore, m.awayScore, m.status, lang);
            const kickoffDate = m.kickoffAt ? formatMatchDate(m.kickoffAt, lang) : "";
            const kickoffTime = m.kickoffAt ? formatKickoffTime(m.kickoffAt, lang) : m.time || "--:--";
            const status = m.status === "finished"
              ? t("status_ft", "FT")
              : ["scheduled", "not_started", "upcoming"].includes(m.status)
                ? t("status_ns", "Scheduled")
                : m.status.replace("_", " ").toUpperCase();
            return `
          <div class="match-card">
            <div class="match-status">
              ${
                live
                  ? `<span class="badge-live">${t("status_live", "LIVE")} ${escapeHtml(formatDigits(m.minute, lang))}</span>`
                  : `<span>${escapeHtml(status)}</span>`
              }
              <span>${escapeHtml(kickoffDate ? `${kickoffDate} · ${kickoffTime}` : kickoffTime)}</span>
            </div>
            <div class="team home">
              <span>${escapeHtml(getLocalizedTeamName(m.home, lang))}</span>
              <span class="team-badge">${escapeHtml(m.homeCode)}</span>
            </div>
            <div class="match-score">${escapeHtml(score)}</div>
            <div class="team away">
              <span class="team-badge">${escapeHtml(m.awayCode)}</span>
              <span>${escapeHtml(getLocalizedTeamName(m.away, lang))}</span>
            </div>
            <div class="match-actions">
              <a class="btn" href="./pages/match/index.html?id=${encodeURIComponent(m.id)}">${t("btn_details", "Details")}</a>
            </div>
          </div>`;
          })
          .join("")}
      </div>`
    }).join("");
}

async function refreshLive(force = false) {
  const result = await fetchLiveMatches({ ttlMs: force ? 1000 : pollIntervalMs });
  liveMatches = result.data || [];
  renderBanner(result);
  renderLiveFeed();
}

function restartPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => refreshLive(false), pollIntervalMs);
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  const langSelect = document.getElementById("languageSelect");
  const lang = getSavedLanguage(APP_CONFIG.defaultLanguage);
  if (langSelect) langSelect.value = lang;
  await loadLanguage(lang, { version: "arabic-all-results-v1" });

  await refreshLive(true);
  restartPolling();

  unsubscribeRealtime = await subscribeToLiveMatchUpdates(
    () => refreshLive(true),
    (state) => {
      const el = document.getElementById("realtimeStateLabel");
      if (el) el.textContent = `Realtime: ${state}`;
    }
  );

  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  langSelect?.addEventListener("change", async (e) => {
    await loadLanguage(e.target.value, { version: "arabic-all-results-v1" });
    renderLiveFeed();
  });

  document.querySelectorAll("[data-category]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-category]").forEach((b) => b.classList.remove("btn-primary"));
      btn.classList.add("btn-primary");
      selectedCategory = btn.getAttribute("data-category");
      renderLiveFeed();
    });
  });

  document.getElementById("pollIntervalSelect")?.addEventListener("change", (e) => {
    pollIntervalMs = Number(e.target.value) * 1000;
    restartPolling();
  });

  document.getElementById("manualRefreshBtn")?.addEventListener("click", () => refreshLive(true));
}

window.addEventListener("beforeunload", () => {
  if (pollTimer) clearInterval(pollTimer);
  unsubscribeRealtime?.();
});

bootstrap();