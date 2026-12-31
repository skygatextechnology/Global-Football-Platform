import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { DEMO_MATCHES, fetchMatches } from "./match-service.js?v=regional-results-window";
import { formatKickoffTime, formatMatchDate, formatScore } from "./utils.js";

const UNAVAILABLE_TEXT = "Data unavailable";

function getMatchId() {
  const params = new URLSearchParams(window.location.search);
  return params.get("id") || DEMO_MATCHES[0].id;
}

function renderMatchHeader(match) {
  document.getElementById("matchCompetition").textContent = `${match.country} — ${match.competition}`;
  document.getElementById("homeTeamName").textContent = match.home;
  document.getElementById("awayTeamName").textContent = match.away;
  document.getElementById("matchScore").textContent = formatScore(match.homeScore, match.awayScore, match.status);
  document.getElementById("matchStatus").textContent = `${match.status.toUpperCase()} ${match.minute || ""}`.trim();
  const kickoffDate = match.kickoffAt ? formatMatchDate(match.kickoffAt) : "";
  const kickoffTime = match.kickoffAt ? formatKickoffTime(match.kickoffAt) : match.time || "";
  document.getElementById("matchDate").textContent =
    kickoffDate || kickoffTime ? `${kickoffDate}${kickoffDate && kickoffTime ? " · " : ""}${kickoffTime}` : UNAVAILABLE_TEXT;
}

function renderTabContent(tab, match) {
  const panel = document.getElementById("tabPanel");
  if (!panel) return;

  if (tab === "overview") {
    panel.innerHTML = `
      <p><strong>Home Team:</strong> ${match.home}</p>
      <p><strong>Away Team:</strong> ${match.away}</p>
      <p><strong>Status:</strong> ${match.status}</p>
      <p><strong>Kickoff:</strong> ${match.kickoffAt ? `${formatMatchDate(match.kickoffAt)} · ${formatKickoffTime(match.kickoffAt)}` : UNAVAILABLE_TEXT}</p>
      <p><strong>Stadium:</strong> ${UNAVAILABLE_TEXT}</p>
      <p><strong>Referee:</strong> ${UNAVAILABLE_TEXT}</p>
    `;
    return;
  }

  // Strictly avoid fabricating events, commentary, lineups, or zero-filled stats
  panel.innerHTML = `<p style="color:var(--text-secondary);">${UNAVAILABLE_TEXT} for this match record.</p>`;
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);

  const id = getMatchId();
  const result = await fetchMatches();
  const match = result.matches.find((m) => m.id === id) ||
    DEMO_MATCHES.find((m) => m.id === id) ||
    result.matches[0];

  if (!match) {
    document.getElementById("matchCompetition").textContent = UNAVAILABLE_TEXT;
    document.getElementById("matchStatus").textContent = UNAVAILABLE_TEXT;
    document.getElementById("tabPanel").innerHTML = `<p>${UNAVAILABLE_TEXT} for this match record.</p>`;
    return;
  }

  renderMatchHeader(match);
  renderTabContent("overview", match);

  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-tab]").forEach((b) => b.classList.remove("btn-primary"));
      btn.classList.add("btn-primary");
      renderTabContent(btn.getAttribute("data-tab"), match);
    });
  });
}

bootstrap();