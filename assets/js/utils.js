export function formatKickoffTime(isoString, locale = "en") {
  if (!isoString) return "--:--";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "--:--";
  const dateLocale = locale === "ar" ? "ar-u-nu-arab" : locale;
  return new Intl.DateTimeFormat(dateLocale, {
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function formatMatchDate(isoString, locale = "en") {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const dateLocale = locale === "ar" ? "ar-u-nu-arab" : locale;
  return new Intl.DateTimeFormat(dateLocale, {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(date);
}

export function formatNumber(value, locale = "en") {
  const text = String(value);
  const numericValue = typeof value === "number" ? value : text.trim() ? Number(text) : Number.NaN;
  if (locale === "ar" && Number.isFinite(numericValue)) {
    return new Intl.NumberFormat("ar-u-nu-arab", { useGrouping: false }).format(numericValue);
  }
  return text;
}

export function formatDigits(value, locale = "en") {
  const text = String(value);
  return locale === "ar"
    ? text.replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)])
    : text;
}

export function formatScore(homeScore, awayScore, status, locale = "en") {
  if (homeScore === null || homeScore === undefined || awayScore === null || awayScore === undefined) {
    return status === "upcoming" || status === "scheduled" ? (locale === "ar" ? "ضد" : "vs") : "–";
  }
  return `${formatNumber(homeScore, locale)} - ${formatNumber(awayScore, locale)}`;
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
