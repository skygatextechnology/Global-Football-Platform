export function formatKickoffTime(isoString, locale = "en") {
  if (!isoString) return "--:--";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "--:--";
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function formatMatchDate(isoString, locale = "en") {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(date);
}

export function formatScore(homeScore, awayScore, status, locale = "en") {
  if (homeScore === null || homeScore === undefined || awayScore === null || awayScore === undefined) {
    return status === "upcoming" || status === "scheduled" ? (locale === "ar" ? "ضد" : "vs") : "–";
  }
  const format = (score) => {
    const numericScore = Number(score);
    return locale === "ar" && Number.isFinite(numericScore)
      ? new Intl.NumberFormat("ar-u-nu-arab", { useGrouping: false }).format(numericScore)
      : String(score);
  };
  return `${format(homeScore)} - ${format(awayScore)}`;
}

export function groupMatchesByCompetition(matches = []) {
  return matches.reduce((acc, match) => {
    const key = `${match.country || "International"} — ${match.competition || "Competition"}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(match);
    return acc;
  }, {});
}

export function groupLeaguesByCountry(leagues) {
  const groups = new Map();
  const sorted = [...leagues].sort((a, b) =>
    a.country.localeCompare(b.country) || a.name.localeCompare(b.name)
  );
  for (const league of sorted) {
    if (!groups.has(league.country)) groups.set(league.country, []);
    groups.get(league.country).push(league);
  }
  return groups;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}
