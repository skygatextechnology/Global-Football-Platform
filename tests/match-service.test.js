import test from "node:test";
import assert from "node:assert/strict";
import {
  filterEspnHistory,
  getEspnHistoryWindow,
  getUpcomingWindow,
  isUpcomingMatch,
  fetchUpcomingMatches,
  fetchEspnLeagueMatches,
  fetchApiFootballLiveMatches,
  mergeMatchSources,
  normalizeEspnMatches,
  normalizeFootballDataMatches
} from "../assets/js/match-service.js";

test("falls back to the direct ESPN scoreboard when the Supabase proxy returns 403", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requestedUrls.push(url);
    if (url.pathname === "/functions/v1/provider-data-feed") {
      return {
        ok: false,
        status: 502,
        headers: { get: () => null },
        json: async () => ({ error: "Provider HTTP 403" })
      };
    }
    return {
      ok: true,
      json: async () => ({
        leagues: [{ name: "Spanish LALIGA" }],
        events: [{
          id: "la-liga-1",
          date: "2041-01-02T18:00:00Z",
          competitions: [{
            competitors: [
              { homeAway: "home", score: "2", team: { displayName: "Barcelona" } },
              { homeAway: "away", score: "1", team: { displayName: "Real Madrid" } }
            ],
            status: { type: { state: "in" } }
          }]
        }]
      })
    };
  };
  try {
    const result = await fetchEspnLeagueMatches(
      { id: "esp.1", country: "Spain" }, "2041-01-02", 30000
    );
    assert.equal(requestedUrls.length, 2);
    assert.equal(requestedUrls[0].searchParams.get("provider"), "espn");
    assert.equal(requestedUrls[1].hostname, "site.api.espn.com");
    assert.equal(requestedUrls[1].searchParams.get("dates"), "20410102");
    assert.equal(result.data[0].competition, "Spanish LALIGA");
    assert.equal(result.data[0].country, "Spain");
    assert.equal(result.data[0].status, "live");
    assert.equal(result.data[0].homeScore, 2);
    assert.equal(result.data[0].awayScore, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("loads current API-Football live fixtures from the live endpoint", async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl;
  globalThis.fetch = async (input) => {
    requestUrl = new URL(input);
    return new Response(JSON.stringify({
      response: [{
        fixture: { id: 42, date: "2041-01-02T18:00:00Z", status: { short: "1H", elapsed: 31 } },
        league: { name: "Premier League", country: "England" },
        teams: { home: { name: "Arsenal" }, away: { name: "Liverpool" } },
        goals: { home: 2, away: 1 }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const matches = await fetchApiFootballLiveMatches();
    assert.equal(requestUrl.searchParams.get("mode"), "live");
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, "api-football-42");
    assert.equal(matches[0].status, "live");
    assert.equal(matches[0].minute, "31'");
    assert.equal(matches[0].homeScore, 2);
    assert.equal(matches[0].awayScore, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("upcoming matches are limited to the next seven days across a year boundary", () => {
  const window = getUpcomingWindow(new Date("2026-12-30T12:30:00Z"));
  assert.deepEqual(window.months, ["2026-12", "2027-01"]);
  const match = (kickoffAt, status = "scheduled") => ({ kickoffAt, status });
  assert.equal(isUpcomingMatch(match("2026-12-30T12:29:59Z"), window), false);
  assert.equal(isUpcomingMatch(match("2026-12-30T12:30:00Z"), window), true);
  assert.equal(isUpcomingMatch(match("2027-01-06T12:29:59Z", "timed"), window), true);
  assert.equal(isUpcomingMatch(match("2027-01-06T12:30:00Z"), window), false);
  assert.equal(isUpcomingMatch(match("2027-01-01T10:00:00Z", "finished"), window), false);
  assert.equal(isUpcomingMatch(match(null), window), false);
  assert.equal(isUpcomingMatch(match("invalid"), window), false);
  assert.deepEqual(getUpcomingWindow(new Date("2026-12-25T00:00:00Z")).months, ["2026-12"]);
});

test("loads future fixtures across months and reports partial provider failures", async () => {
  const originalFetch = globalThis.fetch;
  const dates = new Set();
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    if (url.searchParams.get("provider") === "openligadb") {
      return { ok: true, json: async () => [{
        matchID: 901, matchDateTimeUTC: "2041-01-02T12:00:00Z", matchIsFinished: false,
        team1: { teamName: "German Home" }, team2: { teamName: "German Away" }, leagueName: "Bundesliga"
      }] };
    }
    const date = url.searchParams.get("date");
    const league = url.searchParams.get("league");
    dates.add(date);
    if (league === "eng.2") {
      return { ok: false, status: 502, json: async () => ({ error: "ESPN HTTP 503" }) };
    }
    const events = league === "eng.1" ? [{
      id: date,
      date: date === "204012" ? "2040-12-31T12:00:00Z" : "2041-01-03T12:00:00Z",
      competitions: [{
        competitors: [
          { homeAway: "home", team: { displayName: "Home" } },
          { homeAway: "away", team: { displayName: "Away" } }
        ],
        status: { type: { state: "pre" } }
      }]
    }] : [];
    return { ok: true, json: async () => ({ leagues: [{ name: "Premier League" }], events }) };
  };
  try {
    const result = await fetchUpcomingMatches(new Date("2040-12-30T00:00:00Z"));
    assert.deepEqual([...dates].sort(), ["204012", "204101"]);
    assert.deepEqual(result.matches.map((match) => match.kickoffAt).sort(), [
      "2040-12-31T12:00:00Z", "2041-01-02T12:00:00Z", "2041-01-03T12:00:00Z"
    ]);
    assert.equal(result.available, true);
    assert.equal(result.errors.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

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

test("merges known Leeds name variants without merging distinct Dundee teams", () => {
  const fixture = (id, source, home) => ({
    id,
    source,
    country: "England",
    competition: "Premier League",
    home,
    away: "Everton",
    status: "live",
    minute: "11'",
    homeScore: 1,
    awayScore: 0,
    kickoffAt: "2027-01-01T20:00:00Z"
  });
  const leeds = mergeMatchSources(
    [fixture("sportapi-1", "SportAPI", "Leeds United")],
    [fixture("highlightly-1", "Highlightly", "Leeds")]
  );
  assert.equal(leeds.length, 1);
  assert.equal(leeds[0].home, "Leeds United");
  assert.deepEqual(leeds[0].sources, ["SportAPI", "Highlightly"]);

  const dundee = mergeMatchSources(
    [fixture("sportapi-2", "SportAPI", "Dundee United")],
    [fixture("highlightly-2", "Highlightly", "Dundee")]
  );
  assert.equal(dundee.length, 2);
});

test("prefers scores from the match with the more advanced status", () => {
  const base = { home: "Home", away: "Away", kickoffAt: "2026-12-26T14:30:00Z" };
  const [match] = mergeMatchSources(
    [{ ...base, id: "older", status: "live", homeScore: 0, awayScore: 0 }],
    [{ ...base, id: "sportscore-1", status: "finished", homeScore: 2, awayScore: 1 }]
  );
  assert.equal(match.id, "sportscore-1");
  assert.equal(match.status, "finished");
  assert.equal(match.homeScore, 2);
  assert.equal(match.awayScore, 1);
});
