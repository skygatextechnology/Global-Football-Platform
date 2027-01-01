import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchCompetitionStandings,
  fetchStandingsForLeague,
  getPremierLeagueSeason,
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
});

test("fetches supported competition tables and marks unsupported tables unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (url) => {
    requestedUrls.push(url);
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

    assert.ok(requestedUrls.every((url) =>
      url.pathname === "/functions/v1/provider-data-feed" &&
      url.searchParams.get("provider") === "openligadb" &&
      url.searchParams.get("resource") === "standings" &&
      url.searchParams.get("season") === "2026"
    ));
    assert.deepEqual(requestedUrls.map((url) => url.searchParams.get("shortcut")), ["pl", "bl1", "ucl", "ere"]);
    assert.equal(premierLeague.available, true);
    assert.equal(bundesliga.available, true);
    assert.equal(championsLeague.available, true);
    assert.equal(eredivisie.available, true);
    assert.equal(laLiga.available, false);
    assert.deepEqual(laLiga.data, []);
    assert.equal(brazilianSerieA.available, false);
    assert.deepEqual(brazilianSerieA.data, []);
    await assert.rejects(fetchCompetitionStandings("unknown", now), /Unknown standings competition/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
