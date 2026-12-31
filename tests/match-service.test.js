import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeMatchSources,
  normalizeEspnMatches,
  normalizeFootballDataMatches
} from "../assets/js/match-service.js";

test("normalizes ESPN Australian and Asian scoreboard fixtures", () => {
  const [finished, scheduled] = normalizeEspnMatches({
    leagues: [{ name: "Australian A-League Men" }],
    events: [
      {
        id: "401892110",
        date: "2026-12-30T08:40:00Z",
        competitions: [{
          competitors: [
            { homeAway: "away", score: "3", team: { displayName: "Perth Glory FC", abbreviation: "PER" } },
            { homeAway: "home", score: "1", team: { displayName: "Brisbane Roar FC", abbreviation: "BRI" } }
          ],
          status: { type: { state: "post", completed: true } }
        }]
      },
      {
        id: "401892111",
        date: "2026-12-31T08:00:00Z",
        competitions: [{
          competitors: [
            { homeAway: "home", score: "", team: { displayName: "Central Coast Mariners FC", abbreviation: "CCM" } },
            { homeAway: "away", score: "", team: { displayName: "Melbourne City FC", abbreviation: "MEL" } }
          ],
          status: { type: { state: "pre", completed: false } }
        }]
      }
    ]
  }, { id: "aus.1", country: "Australia" });

  assert.equal(finished.country, "Australia");
  assert.equal(finished.competition, "Australian A-League Men");
  assert.equal(finished.home, "Brisbane Roar FC");
  assert.equal(finished.away, "Perth Glory FC");
  assert.equal(finished.status, "finished");
  assert.equal(finished.homeScore, 1);
  assert.equal(finished.awayScore, 3);
  assert.equal(scheduled.status, "scheduled");
  assert.equal(scheduled.homeScore, null);
  assert.equal(scheduled.awayScore, null);
});

test("normalizes football-data.org finished matches for the homepage", () => {
  const [match] = normalizeFootballDataMatches({
    matches: [{
      id: 123,
      area: { name: "England" },
      competition: { name: "Premier League" },
      homeTeam: { name: "Arsenal", tla: "ARS" },
      awayTeam: { name: "Liverpool", tla: "LIV" },
      score: { fullTime: { home: 2, away: 1 } },
      status: "FINISHED",
      utcDate: "2026-12-21T17:30:00Z"
    }]
  });

  assert.deepEqual(match, {
    id: "football-data-123",
    country: "England",
    competition: "Premier League",
    home: "Arsenal",
    away: "Liverpool",
    homeCode: "ARS",
    awayCode: "LIV",
    homeScore: 2,
    awayScore: 1,
    status: "finished",
    minute: "",
    kickoffAt: "2026-12-21T17:30:00Z",
    time: "",
    isDemo: false,
    source: "football-data.org"
  });
});

test("merges provider copies of a fixture and fills missing scores", () => {
  const [match] = mergeMatchSources(
    [{
      id: "football-data-123",
      source: "football-data.org",
      home: "Bayern München",
      away: "Borussia Dortmund",
      status: "finished",
      homeScore: null,
      awayScore: null,
      kickoffAt: "2026-12-26T14:30:00Z"
    }],
    [{
      id: "openligadb-456",
      source: "openligadb",
      home: "Bayern Munchen",
      away: "Borussia Dortmund",
      status: "finished",
      homeScore: 2,
      awayScore: 1,
      kickoffAt: "2026-12-26T14:30:00Z"
    }]
  );

  assert.equal(match.id, "football-data-123");
  assert.equal(match.homeScore, 2);
  assert.equal(match.awayScore, 1);
  assert.deepEqual(match.sources, ["football-data.org", "openligadb"]);
});
