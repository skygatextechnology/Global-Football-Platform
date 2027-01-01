import { APP_CONFIG } from "./config.js?live-refresh-20s-v1";
import { initTheme, toggleTheme } from "./theme-service.js";
import { DEMO_MATCHES, fetchMatches } from "./match-service.js?v=spanish-league-live-fallback-v1";
import { fetchMatchDetails } from "./match-detail-service.js?v=persistent-provider-cache-v1";
import { getSavedLanguage } from "./translation-service.js";
import { formatDigits, formatKickoffTime, formatMatchDate, formatNumber, formatScore } from "./utils.js?v=arabic-all-results-v1";
import {
  getLocalizedCompetitionName,
  getLocalizedCountryName,
  getLocalizedTeamName
} from "./team-name-localization.js?v=arabic-all-results-v1";
import { fetchSportScoreMatch } from "./sportscore-service.js?v=persistent-provider-cache-v1";
import { fetchHighlightlyMatches } from "./highlightly-service.js?v=highlightly-v1";

const UNAVAILABLE_TEXT = "Data unavailable";
let selectedTab = "overview";
let details = null;
let detailsState = "loading";
let language = "en";

function renderMatchHeader(match) {
  document.getElementById("matchCompetition").textContent =
    `${getLocalizedCountryName(match.country, language)} — ${getLocalizedCompetitionName(match.competition, language)}`;
  document.getElementById("homeTeamName").textContent = getLocalizedTeamName(match.home, language);
  document.getElementById("awayTeamName").textContent = getLocalizedTeamName(match.away, language);
  document.getElementById("matchScore").textContent = formatScore(match.homeScore, match.awayScore, match.status, language);
  document.getElementById("matchStatus").textContent =
    `${match.status.toUpperCase()} ${formatDigits(match.minute || "", language)}`.trim();
  document.getElementById("matchDate").textContent = getKickoff(match, language);
}

function getKickoff(match, locale = language) {
  if (match.kickoffAt) return `${formatMatchDate(match.kickoffAt, locale)} · ${formatKickoffTime(match.kickoffAt, locale)}`;
  if (match.matchDate) return formatMatchDate(`${match.matchDate}T00:00:00Z`, locale);
  return match.time || UNAVAILABLE_TEXT;
}

function appendField(panel, label, value) {
  const row = document.createElement("p");
  const heading = document.createElement("strong");
  heading.textContent = `${label}: `;
  row.append(heading, document.createTextNode(value == null || value === "" ? UNAVAILABLE_TEXT : String(value)));
  panel.append(row);
}

function appendMessage(panel, text) {
  const message = document.createElement("p");
  message.textContent = text;
  panel.append(message);
}

function appendList(panel, title, values) {
  const heading = document.createElement("h3");
  heading.textContent = title;
  panel.append(heading);
  if (!values.length) {
    appendMessage(panel, UNAVAILABLE_TEXT);
    return;
  }
  const list = document.createElement("ul");
  for (const value of values) {
    const item = document.createElement("li");
    item.textContent = value;
    list.append(item);
  }
  panel.append(list);
}

function renderTabContent(match) {
  const panel = document.getElementById("tabPanel");
  panel.replaceChildren();

  if (selectedTab === "overview" || selectedTab === "info") {
    if (selectedTab === "info") {
      appendField(panel, "Competition", `${getLocalizedCountryName(match.country, language)} — ${getLocalizedCompetitionName(match.competition, language)}`);
    }
    appendField(panel, "Home Team", getLocalizedTeamName(match.home, language));
    appendField(panel, "Away Team", getLocalizedTeamName(match.away, language));
    appendField(panel, "Status", match.status);
    appendField(panel, "Kickoff", getKickoff(match, language));
    appendField(panel, "Stadium", details?.stadium || match.stadium);
    appendField(panel, "Referee", details?.referee || match.referee);
    if (selectedTab === "info") appendField(panel, "Attendance", details?.attendance);
  } else if (detailsState === "loading") {
    appendMessage(panel, "Loading match details...");
  } else if (selectedTab === "events") {
    const events = details?.events || [];
    if (!events.length) appendMessage(panel, "Events are unavailable for this match.");
    else appendList(panel, "Match events", events.map((event) => `${event.time ? `${event.time} — ` : ""}${event.text}`));
  } else if (selectedTab === "statistics") {
    const statistics = details?.statistics || [];
    if (!statistics.length) {
      appendMessage(panel, "Statistics are unavailable for this match.");
    } else {
      const table = document.createElement("table");
      table.className = "standings-table";
      const header = table.createTHead().insertRow();
      for (const label of [getLocalizedTeamName(match.home, language), "Statistic", getLocalizedTeamName(match.away, language)]) {
        const cell = document.createElement("th");
        cell.textContent = label;
        header.append(cell);
      }
      const body = table.createTBody();
      for (const statistic of statistics) {
        const row = body.insertRow();
        for (const value of [statistic.home, statistic.name, statistic.away]) {
          row.insertCell().textContent = value == null ? "–" : formatNumber(value, language);
        }
      }
      panel.append(table);
    }
  } else if (selectedTab === "lineups") {
    const lineups = details?.lineups || [];
    if (!lineups.length) appendMessage(panel, "Lineups are unavailable for this match.");
    for (const team of lineups) {
      const heading = document.createElement("h2");
      heading.textContent = `${getLocalizedTeamName(team.name, language)}${team.formation ? ` (${team.formation})` : ""}`;
      panel.append(heading);
      appendList(panel, "Starting lineup", team.starters);
      appendList(panel, "Substitutes", team.substitutes);
    }
  }

  if (detailsState === "loading" && ["overview", "info"].includes(selectedTab)) {
    appendMessage(panel, "Loading additional match details...");
  } else if (detailsState === "error") {
    appendMessage(panel, "Additional match details could not be loaded. Please try again later.");
  } else if (details) {
    appendMessage(panel, "Additional match details provided by ESPN.");
  }
}

async function bootstrap() {
  initTheme(APP_CONFIG.defaultTheme);
  language = getSavedLanguage(APP_CONFIG.defaultLanguage);
  document.documentElement.setAttribute("lang", language);
  document.documentElement.setAttribute("dir", language === "ar" ? "rtl" : "ltr");
  document.getElementById("themeToggleBtn")?.addEventListener("click", toggleTheme);
  const panel = document.getElementById("tabPanel");
  panel.textContent = "Loading match...";

  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  if (!id) {
    panel.textContent = "No match was selected.";
    return;
  }

  let match;
  try {
    if (id.startsWith("sportscore-")) {
      match = await fetchSportScoreMatch(id.slice("sportscore-".length));
    } else if (id.startsWith("highlightly-")) {
      const result = await fetchHighlightlyMatches(params.get("date") || "");
      match = result.matches.find((item) => item.id === id);
    } else {
      const result = await fetchMatches();
      match = result.matches.find((item) => item.id === id) || DEMO_MATCHES.find((item) => item.id === id);
    }
  } catch (error) {
    console.error("Unable to load match:", error);
    panel.textContent = "The match could not be loaded. Please try again later.";
    return;
  }
  if (!match) {
    panel.textContent = "This match is no longer available in the current feed.";
    return;
  }

  renderMatchHeader(match);
  document.getElementById("sportScoreAttribution").hidden = match.source !== "SportScore";
  document.getElementById("highlightlyAttribution").hidden = match.source !== "Highlightly";
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-tab]").forEach((item) => item.classList.remove("btn-primary"));
      btn.classList.add("btn-primary");
      selectedTab = btn.getAttribute("data-tab");
      renderTabContent(match);
    });
  });
  renderTabContent(match);

  try {
    details = match.isDemo ? null : await fetchMatchDetails(match);
    detailsState = "loaded";
  } catch (error) {
    console.error("Unable to load additional match details:", error);
    detailsState = "error";
  }
  renderTabContent(match);
}

bootstrap();
