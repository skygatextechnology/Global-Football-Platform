import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { getSavedLanguage } from "./translation-service.js";
import { fetchHeadToHead } from "./team-service.js";
import { formatMatchDate, formatNumber } from "./utils.js?v=arabic-all-results-v1";

const language = getSavedLanguage("en");

function formatMeetingDate(value) {
  if (!value || value === "Data unavailable") return value || "Data unavailable";
  return formatMatchDate(value.length === 10 ? `${value}T00:00:00Z` : value, language);
}

async function runComparison() {
  const teamAId = document.getElementById("teamAInput")?.value.trim() || "";
  const teamBId = document.getElementById("teamBInput")?.value.trim() || "";
  const resultEl = document.getElementById("h2hResult");
  if (!resultEl) return;

  if (!teamAId || !teamBId) {
    resultEl.innerHTML = `<div class="panel" style="color:var(--text-secondary);">Enter two team UUIDs from Supabase to compare head-to-head records.</div>`;
    return;
  }

  const { meetings, summary } = await fetchHeadToHead(teamAId, teamBId);
  if (!summary || meetings.length === 0) {
    resultEl.innerHTML = `<div class="panel" style="color:var(--text-secondary);">No recorded meetings found</div>`;
    return;
  }

  resultEl.innerHTML = `
    <div class="panel" style="margin-bottom:14px;">
      <p><strong>Total recorded meetings:</strong> ${formatNumber(summary.totalMeetings, language)}</p>
      <p><strong>Team A wins:</strong> ${formatNumber(summary.teamAWins, language)} | <strong>Draws:</strong> ${formatNumber(summary.draws, language)} | <strong>Team B wins:</strong> ${formatNumber(summary.teamBWins, language)}</p>
      <p><strong>Goals:</strong> ${formatNumber(summary.teamAGoals, language)} - ${formatNumber(summary.teamBGoals, language)}</p>
      <p><strong>First / Last meeting:</strong> ${formatMeetingDate(summary.firstMeeting)} — ${formatMeetingDate(summary.lastMeeting)}</p>
    </div>
  `;
}

initTheme(APP_CONFIG.defaultTheme);
document.documentElement.setAttribute("lang", language);
document.documentElement.setAttribute("dir", language === "ar" ? "rtl" : "ltr");
document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
document.getElementById("compareBtn")?.addEventListener("click", runComparison);
runComparison();