import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchCompetitionStandings,
  fetchStandingsForLeague,
  getPremierLeagueSeason,
  normalizeApiFootballStandings,
  normalizeStandings
} from "../assets/js/standings-service.js";

test("selects the Premier League season across the summer boundary", () => {
  assert.equal(getPremierLeagueSeason(new Date("2026-07-31T23:59:59Z")), 2025);
  assert.equal(getPremierLeagueSeason(new Date("2026-08-01T00:00:00Z")), 2026);
  assert.equal(getPremierLeagueSeason(new Date("2027-01-01T00:00:00Z")), 2026);
});

test("normalizes provider order and rejects malformed standings", () => {
  assert.deepEqual(normalizeStandings([
    { teamName: "Team A", matches: 18, points: 41 },
    { teamName: "Team B", matches: 18, points: 35 }
  ]), [
    { position: 1, team: "Team A", played: 18, points: 41 },
    { position: 2, team: "Team B", played: 18, points: 35 }
  ]);
  assert.deepEqual(normalizeStandings([]), []);
  assert.throws(() => normalizeStandings([{ teamName: "Team A", matches: null, points: 0 }]), /invalid standings row/);
  assert.deepEqual(normalizeApiFootballStandings({
    response: [{
      league: {
        standings: [[
          { rank: 1, team: { name: "Team A" }, all: { played: 18 }, points: 41 },
          { rank: 2, team: { name: "Team B" }, all: { played: 18 }, points: 35 }
        ]]
      }
    }]
  }), [
    { position: 1, team: "Team A", played: 18, points: 41 },
    { position: 2, team: "Team B", played: 18, points: 35 }
  ]);
  assert.deepEqual(normalizeApiFootballStandings({ response: [] }), []);
  assert.throws(() => normalizeApiFootballStandings({
    response: [{ league: { standings: [[{ rank: 1, team: {}, all: { played: 0 }, points: 0 }]] } }]
  }), /invalid standings row/);
});

test("uses OpenLigaDB where supported and API-Football for other competitions", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    const requestUrl = new URL(url);
    requestedUrls.push(requestUrl);
    if (requestUrl.pathname.endsWith("/football-feed")) {
      return { ok: true, json: async () => ({ response: [] }) };
    }
    return {
      ok: true,
      json: async () => [{ teamName: "Team A", matches: 6, points: 12 }]
    };
  };
  try {
    const now = new Date("2027-01-01T00:00:00Z");
    const premierLeague = await fetchCompetitionStandings("premier_league", now);
    const bundesliga = await fetchCompetitionStandings("bundesliga", now);
    const championsLeague = await fetchCompetitionStandings("champions_league", now);
    const laLiga = await fetchCompetitionStandings("la_liga", now);
    const eredivisie = await fetchStandingsForLeague("Netherlands", "Eredivisie", now);
    const brazilianSerieA = await fetchStandingsForLeague("Brazil", "Brazilian Serie A", now);

    const openLigaUrls = requestedUrls.filter((url) => url.pathname === "/functions/v1/provider-data-feed");
    const apiFootballUrls = requestedUrls.filter((url) => url.pathname === "/functions/v1/football-feed");
    assert.ok(openLigaUrls.every((url) =>
      url.searchParams.get("provider") === "openligadb" &&
      url.searchParams.get("resource") === "standings" &&
      url.searchParams.get("season") === "2026"
    ));
    assert.deepEqual(openLigaUrls.map((url) => url.searchParams.get("shortcut")), ["pl", "bl1", "ucl", "ere"]);
    assert.equal(apiFootballUrls.length, 2);
    assert.ok(apiFootballUrls.every((url) =>
      url.searchParams.get("mode") === "standings" &&
      url.searchParams.get("season") === "2026"
    ));
    assert.equal(apiFootballUrls[0].searchParams.get("country"), "Spain");
    assert.equal(apiFootballUrls[0].searchParams.get("competition"), "La Liga");
    assert.equal(premierLeague.available, true);
    assert.equal(premierLeague.source, "OpenLigaDB");
    assert.equal(bundesliga.available, true);
    assert.equal(championsLeague.available, true);
    assert.equal(eredivisie.available, true);
    assert.equal(laLiga.available, false);
    assert.deepEqual(laLiga.data, []);
    assert.equal(laLiga.source, "API-Football");
    assert.equal(brazilianSerieA.available, false);
    assert.deepEqual(brazilianSerieA.data, []);
    await assert.rejects(fetchCompetitionStandings("unknown", now), /Unknown standings competition/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("falls back to API-Football when OpenLigaDB fails", async (t) => {
  const requestedUrls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const requestUrl = new URL(url);
    requestedUrls.push(requestUrl);
    if (requestUrl.pathname === "/functions/v1/provider-data-feed") {
      return { ok: false, json: async () => ({ error: "OpenLigaDB unavailable" }) };
    }
    return {
      ok: true,
      json: async () => ({
        response: [{
          league: {
            standings: [[{ rank: 1, team: { name: "Team A" }, all: { played: 6 }, points: 16 }]]
          }
        }]
      })
    };
  });

  const result = await fetchStandingsForLeague("England", "Premier League", new Date("2027-01-01T00:00:00Z"));
  assert.equal(result.source, "API-Football");
  assert.equal(result.available, true);
  assert.deepEqual(result.data, [{ position: 1, team: "Team A", played: 6, points: 16 }]);
  assert.deepEqual(requestedUrls.map((url) => url.pathname), [
    "/functions/v1/provider-data-feed",
    "/functions/v1/football-feed"
  ]);
});
