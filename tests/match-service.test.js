import test from "node:test";
import assert from "node:assert/strict";
import { mergeMatchSources, normalizeFootballDataMatches } from "../assets/js/match-service.js";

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
