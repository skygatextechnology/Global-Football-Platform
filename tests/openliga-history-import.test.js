import test from "node:test";
import assert from "node:assert/strict";
import { mergeOpenLigaHistory, normalizeOpenLigaHistory } from "../scripts/import-openliga-history.js";
import { mergeHistoricalRecords } from "../assets/js/history-service.js";

test("archives only completed OpenLigaDB matches with full-time scores", () => {
  const match = {
    matchID: 42,
    matchIsFinished: true,
    matchDateTimeUTC: "2026-12-20T14:30:00Z",
    leagueName: "Bundesliga",
    team1: { teamName: "Home" },
    team2: { teamName: "Away" },
    matchResults: [
      { resultTypeID: 1, pointsTeam1: 1, pointsTeam2: 0 },
      { resultTypeID: 2, pointsTeam1: 2, pointsTeam2: 1 }
    ]
  };
  const records = normalizeOpenLigaHistory([
    match,
    { ...match, matchID: 43, matchIsFinished: false },
    { ...match, matchID: 44, matchDateTimeUTC: "2027-01-02T14:30:00Z" }
  ], new Date("2026-12-31T12:00:00Z"));
  assert.equal(records.length, 1);
  assert.equal(records[0].id, "openligadb-42");
  assert.equal(records[0].match_date, "2026-12-20");
  assert.deepEqual(records[0].match_scores, [{ home_fulltime: 2, away_fulltime: 1 }]);
});

test("keeps older archived matches and replaces corrected scores by fixture ID", () => {
  const previous = [
    { id: "openligadb-1", match_date: "2026-08-01", score: 1 },
    { id: "openligadb-2", match_date: "2026-09-01", score: 1 }
  ];
  const updated = [
    { id: "openligadb-2", match_date: "2026-09-01", score: 2 },
    { id: "openligadb-3", match_date: "2026-10-01", score: 0 }
  ];
  assert.deepEqual(mergeOpenLigaHistory(previous, updated), [
    updated[1], updated[0], previous[0]
  ]);
});

test("deduplicates the same Bundesliga fixture across named sources without merging other competitions", () => {
  const match = {
    id: "openligadb-1",
    match_date: "2026-09-20",
    competitions: { name_en: "1. Fußball-Bundesliga 2026/2027", countries: { name_en: "Germany" } },
    home_team: { name_en: "Bayer 04 Leverkusen" },
    away_team: { name_en: "Bayern München" }
  };
  const copy = {
    ...match,
    id: "openfootball-1",
    competitions: { name_en: "Deutsche Bundesliga", countries: { name_en: "Germany" } }
  };
  const otherCompetition = {
    ...copy,
    id: "cup-1",
    competitions: { name_en: "DFB Pokal", countries: { name_en: "Germany" } }
  };
  assert.deepEqual(mergeHistoricalRecords([match], [copy, otherCompetition]).map((row) => row.id), [
    "openligadb-1", "cup-1"
  ]);
});
