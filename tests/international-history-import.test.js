import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { parseTournamentFile } from "../scripts/import-international-history.js";
import {
  buildHistoryFilterOptions,
  filterCompletedHistoryRecords,
  fetchSupabaseHistoryMatches,
  getHistoryDateRange,
  mapApiFootballHistoryRow,
  sortHistoricalRecords
} from "../assets/js/history-service.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("parses World Cup fixtures with day-first dates and extra-time annotations", () => {
  const records = parseTournamentFile({
    text: "30 May    Chile           3-1  Switzerland   @ Estadio Nacional\n17 June   Brazil           3-1  Czechoslovakia a.e.t. @ Estadio Nacional",
    year: 1962,
    competition: "FIFA World Cup",
    hostCountry: "Chile"
  });

  assert.equal(records.length, 2);
  assert.equal(records[0].match_date, "1962-05-30");
  assert.equal(records[0].home_team.name_en, "Chile");
  assert.equal(records[1].away_team.name_en, "Czechoslovakia");
  assert.equal(records[1].match_scores[0].home_fulltime, 3);
});

test("parses Euros using the date heading that precedes match lines", () => {
  const records = parseTournamentFile({
    text: "July 6\n  20:00    France  v Yugoslavia   4-5 @ Parc des Princes",
    year: 1960,
    competition: "UEFA European Championship",
    hostCountry: "France"
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].match_date, "1960-07-06");
  assert.equal(records[0].away_team.name_en, "Yugoslavia");
  assert.equal(records[0].match_scores[0].away_fulltime, 5);
});

test("keeps a date heading for undated match lines in older tournament files", () => {
  const records = parseTournamentFile({
    text: "June 14 20:00 @ Antwerpen\nWest Germany     2-1 Belgium",
    year: 1972,
    competition: "UEFA European Championship",
    hostCountry: "Belgium"
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].match_date, "1972-06-14");
  assert.equal(records[0].home_team.name_en, "West Germany");
  assert.equal(records[0].away_team.name_en, "Belgium");
});

test("bundles recorded tournament results across the 1960–1999 archive period", () => {
  const archive = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "assets", "data", "major-tournaments-1960-1999.json"), "utf8")
  );
  const records = archive.records;

  assert.ok(records.some((match) => match.match_date === "1960-07-10" &&
    match.competitions.name_en === "UEFA European Championship"));
  assert.ok(records.some((match) => match.match_date === "1962-06-17" &&
    match.competitions.name_en === "FIFA World Cup"));
  assert.ok(records.some((match) => match.match_date.startsWith("1998-") &&
    match.competitions.name_en === "FIFA World Cup"));
  assert.ok(records.every((match) => {
    const year = Number(match.match_date.slice(0, 4));
    const score = match.match_scores[0];
    return year >= 1960 && year <= 1999 && Number.isInteger(score.home_fulltime) && Number.isInteger(score.away_fulltime);
  }));
});

test("sorts history records newest to oldest without mutating the input", () => {
  const oldest = { match_date: "1960-07-06" };
  const newest = { match_date: "1998-06-10" };
  const records = [oldest, newest];

  assert.deepEqual(sortHistoricalRecords(records), [newest, oldest]);
  assert.deepEqual(records, [oldest, newest]);
});

test("maps persisted API-Football fixtures into finished archive records", () => {
  const record = mapApiFootballHistoryRow({
    fixture_id: 123,
    match_date: "2024-06-01",
    status: "finished",
    competition: "Example League",
    country: "Brazil",
    home_team: "Team A",
    away_team: "Team B",
    home_score: 0,
    away_score: 2
  });

  assert.equal(record.id, "api-football-123");
  assert.equal(record.status, "finished");
  assert.equal(record.competitions.countries.name_en, "Brazil");
  assert.deepEqual(record.match_scores[0], { home_fulltime: 0, away_fulltime: 2 });
  assert.deepEqual(
    filterCompletedHistoryRecords([record], getHistoryDateRange({ year: "2024" }), { country: "brazil" }),
    [record]
  );
});

test("keeps only finished matches inside the selected decade and current year", () => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const today = [
    currentYear,
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowDate = [
    tomorrow.getFullYear(),
    String(tomorrow.getMonth() + 1).padStart(2, "0"),
    String(tomorrow.getDate()).padStart(2, "0")
  ].join("-");
  const decadeStart = Math.floor(currentYear / 10) * 10;
  const dateRange = getHistoryDateRange({ decade: `${decadeStart}–${currentYear + 9}` });
  const records = [
    {
      match_date: today,
      status: "finished",
      competitions: { name_en: "Cup", countries: { name_en: "Brazil" } },
      home_team: { name_en: "Brazil" },
      away_team: { name_en: "France" }
    },
    {
      match_date: tomorrowDate,
      status: "finished",
      competitions: { name_en: "Cup", countries: { name_en: "Brazil" } },
      home_team: { name_en: "Brazil" },
      away_team: { name_en: "France" }
    },
    { match_date: `${currentYear + 1}-01-01`, status: "finished" }
  ];

  assert.equal(dateRange.endYear, currentYear);
  assert.equal(dateRange.endDate, today);
  assert.deepEqual(filterCompletedHistoryRecords(records, dateRange), [records[0]]);
  assert.deepEqual(
    filterCompletedHistoryRecords(records, dateRange, { country: "brazil", competition: "cup", team: "france" }),
    [records[0]]
  );
  assert.equal(getHistoryDateRange({
    decade: `${decadeStart}–${currentYear}`,
    year: String(decadeStart)
  }).startYear, decadeStart);
  assert.equal(getHistoryDateRange({
    decade: `${decadeStart}–${currentYear}`,
    year: String(currentYear + 1)
  }), null);
});

test("history filters work separately or together within the chosen decade", () => {
  const records = [
    { match_date: "1962-06-17", status: "finished",
      competitions: { name_en: "World Cup", countries: { name_en: "Chile" } },
      home_team: { name_en: "Brazil" }, away_team: { name_en: "Czechoslovakia" } },
    { match_date: "1966-07-30", status: "finished",
      competitions: { name_en: "World Cup", countries: { name_en: "England" } },
      home_team: { name_en: "England" }, away_team: { name_en: "West Germany" } },
    { match_date: "1970-06-21", status: "finished",
      competitions: { name_en: "World Cup", countries: { name_en: "Mexico" } },
      home_team: { name_en: "Brazil" }, away_team: { name_en: "Italy" } }
  ];
  const decade = getHistoryDateRange({ decade: "1960–1969" });
  const year = getHistoryDateRange({ decade: "1960–1969", year: "1962" });
  assert.deepEqual(filterCompletedHistoryRecords(records, decade), records.slice(0, 2));
  assert.deepEqual(filterCompletedHistoryRecords(records, year), [records[0]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, decade, { country: " england " }), [records[1]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, decade, { team: " gErMaNy " }), [records[1]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, decade, { competition: "world cup", country: "chile", team: "BRAZIL" }), [records[0]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, year, { team: "England" }), []);
  assert.equal(getHistoryDateRange({ decade: "1960–1969", year: "1970" }), null);
});

test("history dropdown choices follow the competition country and include both teams", () => {
  const record = (country, competition, home, away, status = "finished") => ({
    status, competitions: { name_en: competition, countries: { name_en: country } },
    home_team: { name_en: home }, away_team: { name_en: away }
  });
  const records = [
    record("England", "Premier League", "Arsenal", "Chelsea"),
    record("england", "FA Cup", "Chelsea", "Arsenal"),
    record("New England", "Regional Cup", "Revolution", "Other"),
    record("Spain", "La Liga", "Barcelona", "Real Madrid"),
    record("Spain", "Future League", "Upcoming", "Other", "scheduled")
  ];
  assert.deepEqual(buildHistoryFilterOptions(records, "ENGLAND"), {
    countries: ["England", "New England", "Spain"],
    competitions: ["FA Cup", "Premier League"],
    teams: ["Arsenal", "Chelsea"]
  });
  const all = buildHistoryFilterOptions(records);
  assert.ok(all.competitions.includes("La Liga"));
  assert.ok(all.teams.includes("Revolution"));
  assert.ok(!all.teams.includes("Upcoming"));
  assert.deepEqual(buildHistoryFilterOptions(records, "Unknown").teams, []);
});

test("selected dropdown names match exactly while custom searches retain substring matching", () => {
  const records = [
    { match_date: "2020-01-01", status: "finished",
      competitions: { name_en: "Premier League", countries: { name_en: "England" } },
      home_team: { name_en: "Arsenal" }, away_team: { name_en: "Chelsea" } },
    { match_date: "2020-01-02", status: "finished",
      competitions: { name_en: "Premier League 2", countries: { name_en: "New England" } },
      home_team: { name_en: "Arsenal Women" }, away_team: { name_en: "Chelsea" } }
  ];
  const range = getHistoryDateRange({ decade: `2020–${Math.min(2029, new Date().getFullYear())}` });
  assert.deepEqual(filterCompletedHistoryRecords(records, range, {
    country: "England", competition: "Premier League", team: "Arsenal",
    exactCountry: true, exactCompetition: true, exactTeam: true
  }), [records[0]]);
  assert.equal(filterCompletedHistoryRecords(records, range, { team: "Arsenal" }).length, 2);
  assert.equal(filterCompletedHistoryRecords(records, range, { country: "England" }).length, 2);
  assert.equal(filterCompletedHistoryRecords(records, range, { competition: "Premier League" }).length, 2);
  assert.deepEqual(filterCompletedHistoryRecords(records, range, { country: "England", exactCountry: true }), [records[0]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, range, { competition: "Premier League", exactCompetition: true }), [records[0]]);
  assert.deepEqual(filterCompletedHistoryRecords(records, range, { team: "Arsenal", exactTeam: true }), [records[0]]);
});

test("Supabase history scans beyond the first page before filtering", async () => {
  const rows = Array.from({ length: 1001 }, (_, index) => ({
    match_date: "2001-06-01", status: "finished",
    home_team: { name_en: index === 1000 ? "Target Club" : "Other Club" }
  }));
  const ranges = [];
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    gte() { return this; }, lte() { return this; },
    async range(start, end) {
      ranges.push([start, end]);
      return { data: rows.slice(start, end + 1), error: null };
    }
  };
  const client = { from() { return query; } };
  const dateRange = getHistoryDateRange({ decade: "2000–2009" });
  const result = await fetchSupabaseHistoryMatches(client, dateRange);
  assert.equal(result.error, null);
  assert.equal(result.truncated, false);
  assert.equal(ranges.length, 2);
  assert.deepEqual(filterCompletedHistoryRecords(result.records, dateRange, { team: "target" }), [rows[1000]]);
});

test("Supabase history loads beyond the previous cap and reports query failures", async () => {
  const rows = Array.from({ length: 5123 }, () => ({ status: "finished" }));
  const ranges = [];
  const query = {
    select() { return this; }, eq() { return this; }, order() { return this; },
    gte() { return this; }, lte() { return this; },
    async range(start, end) {
      ranges.push([start, end]);
      return { data: rows.slice(start, end + 1), error: null };
    }
  };
  const client = { from() { return query; } };
  const dateRange = getHistoryDateRange({ decade: "2000–2009" });
  const complete = await fetchSupabaseHistoryMatches(client, dateRange);
  assert.equal(complete.truncated, false);
  assert.equal(complete.records.length, 5123);
  assert.equal(ranges.length, 6);
  query.range = async () => { throw new Error("Network unavailable"); };
  const failed = await fetchSupabaseHistoryMatches(client, dateRange);
  assert.equal(failed.error.message, "Network unavailable");
  assert.deepEqual(failed.records, []);
});
