import test from "node:test";
import assert from "node:assert/strict";
import {
  filterEspnHistory,
  getEspnHistoryWindow,
  mergeMatchSources,
  normalizeEspnMatches,
  normalizeFootballDataMatches
} from "../assets/js/match-service.js";

test("ESPN historical results cover ten UTC calendar days across a year boundary", () => {
  const window = getEspnHistoryWindow(new Date("2027-01-03T08:00:00Z"));
  assert.deepEqual(window, {
    from: "2026-12-24",
    today: "2027-01-03",
    months: ["2026-12", "2027-01"]
  });
  const matches = [
    { id: "too-old", status: "finished", kickoffAt: "2026-12-23T23:59:59Z" },
    { id: "start", status: "finished", kickoffAt: "2026-12-24T00:00:00Z" },
    { id: "previous-year", status: "finished", kickoffAt: "2026-12-31T12:00:00Z" },
    { id: "yesterday", status: "finished", kickoffAt: "2027-01-02T23:59:59Z" },
    { id: "today", status: "finished", kickoffAt: "2027-01-03T01:00:00Z" },
    { id: "unplayed", status: "scheduled", kickoffAt: "2027-01-02T12:00:00Z" },
    { id: "no-date", status: "finished", kickoffAt: null }
  ];
  assert.deepEqual(filterEspnHistory(matches, window).map((match) => match.id), [
    "start", "previous-year", "yesterday"
  ]);
});

test("normalizes ESPN Australian and Asian scoreboard fixtures", () => {
  const [finished, scheduled] = normalizeEspnMatches({
    leagues: [{ name: "Australian A-League Men" }],
    events: [
      {
        id: "401892110",
        date: "2026-12-30T08:40:00Z",
        competitions: [{
          competitors: [
            { homeAway: "away", score: "3", team: { displayName: "Perth Glory FC", abbreviation: "PER", logo: "https://a.espncdn.com/perth.png" } },
            { homeAway: "home", score: "1", team: { displayName: "Brisbane Roar FC", abbreviation: "BRI", logo: "https://a.espncdn.com/brisbane.png" } }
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
  assert.equal(finished.homeLogo, "https://a.espncdn.com/brisbane.png");
  assert.equal(finished.awayLogo, "https://a.espncdn.com/perth.png");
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
      homeTeam: { name: "Arsenal", tla: "ARS", crest: "https://crests.football-data.org/57.png" },
      awayTeam: { name: "Liverpool", tla: "LIV", crest: "https://example.com/untrusted.png" },
      score: { fullTime: { home: 2, away: 1 } },
      status: "FINISHED",
      referees: [{ type: "REFEREE", name: "Jane Smith" }],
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
    homeLogo: "https://crests.football-data.org/57.png",
    awayLogo: "",
    homeScore: 2,
    awayScore: 1,
    status: "finished",
    minute: "",
    kickoffAt: "2026-12-21T17:30:00Z",
    time: "",
    stadium: null,
    referee: "Jane Smith",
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
      homeLogo: "https://upload.wikimedia.org/bayern.png",
      awayLogo: "https://upload.wikimedia.org/dortmund.png",
      kickoffAt: "2026-12-26T14:30:00Z"
    }]
  );

  assert.equal(match.id, "football-data-123");
  assert.equal(match.homeScore, 2);
  assert.equal(match.awayScore, 1);
  assert.equal(match.homeLogo, "https://upload.wikimedia.org/bayern.png");
  assert.equal(match.awayLogo, "https://upload.wikimedia.org/dortmund.png");
  assert.deepEqual(match.sources, ["football-data.org", "openligadb"]);
});
