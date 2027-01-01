import { APP_CONFIG } from "./config.js";
import { initTheme, toggleTheme } from "./theme-service.js";
import { buildDecades } from "./history-service.js?v=persistent-provider-cache-v1";
import { fetchTeamProfile } from "./team-service.js";

let selectedDecade = "";

function fmtStat(val) {
  return val === null || val === undefined ? "Data unavailable" : String(val);
}

function renderTimeline() {
  const el = document.getElementById("teamTimeline");
  if (!el) return;
  const decades = buildDecades(APP_CONFIG.historyStartYear);
  el.innerHTML = decades
    .map(
      (d) => `
      <button class="btn ${selectedDecade === d.label ? "btn-primary" : ""}" data-decade="${d.label}" type="button">
        ${d.label}
      </button>`
    )
    .join("");

  el.querySelectorAll("[data-decade]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedDecade = selectedDecade === btn.dataset.decade ? "" : btn.dataset.decade;
      renderTimeline();
      loadTeam();
    });
  });
}

async function loadTeam() {
  const params = new URLSearchParams(window.location.search);
  const teamId = params.get("id") || "";
  const { team, matches, stats, source } = await fetchTeamProfile(teamId);

  document.getElementById("teamName").textContent = team?.name_en || "Team History (1960–Present)";
  document.getElementById("teamMeta").textContent = team
    ? `${team.countries?.name_en || "Data unavailable"} • Founded: ${team.founded_year || "Data unavailable"} • Status: ${team.active ? "Active" : "Inactive"}`
    : source === "unconfigured"
      ? "Connect Supabase and pass ?id=<team_uuid> to inspect a verified club or national team."
      : "Data unavailable";

  const coverageLabel =
    stats.matchesPlayed > 0
      ? `Based on recorded matches (${stats.dateRangeStart} to ${stats.dateRangeEnd})`
      : "Based on recorded matches — Data unavailable";
  document.getElementById("statsCoverageNote").textContent = coverageLabel;

  const statsGrid = document.getElementById("teamStatsGrid");
  const cards = [
    ["Matches", fmtStat(stats.matchesPlayed)],
    ["Wins", fmtStat(stats.wins)],
    ["Draws", fmtStat(stats.draws)],
    ["Losses", fmtStat(stats.losses)],
    ["Goals For", fmtStat(stats.goalsFor)],
    ["Goals Against", fmtStat(stats.goalsAgainst)],
    ["Goal Diff", fmtStat(stats.goalDifference)],
    ["Clean Sheets", fmtStat(stats.cleanSheets)],
    ["Win %", stats.winPercentage === null ? "Data unavailable" : `${stats.winPercentage}%`],
    ["Avg Goals/Match", fmtStat(stats.avgGoalsPerMatch)],
    ["Best Win Streak", fmtStat(stats.longestWinStreak)],
    ["Best Unbeaten", fmtStat(stats.longestUnbeatenStreak)]
  ];
  statsGrid.innerHTML = cards
    .map(
      ([label, value]) => `
      <div class="panel" style="padding:12px;">
        <div style="color:var(--text-secondary);font-size:0.78rem;">${label}</div>
        <div style="font-size:1.1rem;font-weight:700;margin-top:4px;">${value}</div>
      </div>`
    )
    .join("");

  let filtered = matches;
  if (selectedDecade) {
    const [start, end] = selectedDecade.split("–").map(Number);
    filtered = matches.filter((m) => {
      const y = Number(String(m.matchDate).slice(0, 4));
      return y >= start && y <= end;
    });
  }

  const listEl = document.getElementById("teamMatchesList");
  if (!filtered.length) {
    listEl.innerHTML = `<div class="panel" style="color:var(--text-secondary);">Data unavailable</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((m) => {
      const score =
        m.homeGoals !== null && m.awayGoals !== null ? `${m.homeGoals} - ${m.awayGoals}` : "Data unavailable";
      return `
        <div class="match-card">
          <div class="match-status"><strong>${m.matchDate}</strong></div>
          <div class="team home"><span>${m.homeTeam}</span></div>
          <div class="match-score">${score}</div>
          <div class="team away"><span>${m.awayTeam}</span></div>
          <div class="match-actions"><span style="color:var(--text-secondary);font-size:0.8rem;">${m.competition}</span></div>
        </div>`;
    })
    .join("");
}

initTheme(APP_CONFIG.defaultTheme);
document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
renderTimeline();
loadTeam();