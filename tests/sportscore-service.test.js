import test from "node:test";
import assert from "node:assert/strict";
import { fetchSportScoreMatch, fetchSportScoreMatches, getSportScoreDates, normalizeSportScoreMatch } from "../assets/js/sportscore-service.js";
import { getUpcomingWindow, isUpcomingMatch } from "../assets/js/match-service.js";

const fixture = {
  home: "Home FC",
  away: "Away FC",
  home_logo: "https://img.thesports.com/football/team/home.png",
  away_logo: "https://evil.example/logo.png",
  home_score: "2",
  away_score: "0",
  status: "finished",
  time: "2031-07-14T11:00:00+00:00",
  competition: "League",
  country: "England",
  url: "/football/match/home-vs-away/abc123/"
};

test("normalizes SportScore fixtures without trusting unsafe data", () => {
  const match = normalizeSportScoreMatch(fixture);
  assert.equal(match.id, "sportscore-abc123");
  assert.equal(match.homeScore, 2);
  assert.equal(match.awayScore, 0);
  assert.equal(match.homeLogo, fixture.home_logo);
  assert.equal(match.awayLogo, "");
  assert.equal(normalizeSportScoreMatch({ ...fixture, home_score: "2 goals" }).homeScore, null);
  assert.equal(normalizeSportScoreMatch({ ...fixture, time: "2031-07-14 11:00" }), null);
  assert.equal(normalizeSportScoreMatch({ ...fixture, url: "/match/not-valid!/" }), null);
  assert.equal(normalizeSportScoreMatch({ ...fixture, status: "unexpected" }).status, "unknown");
  const upcoming = normalizeSportScoreMatch({ ...fixture, status: "upcoming", time: "2031-07-15T12:00:00Z" });
  assert.equal(isUpcomingMatch(upcoming, getUpcomingWindow(new Date("2031-07-14T12:00:00Z"))), true);
});

test("requests dates covering the rolling week and ten previous UTC days", () => {
  const midnightDates = getSportScoreDates(new Date("2031-07-14T00:00:00Z"));
  assert.equal(midnightDates[0], "2031-07-04");
  assert.equal(midnightDates.at(-1), "2031-07-20");
  const middayDates = getSportScoreDates(new Date("2031-07-14T12:00:00Z"));
  assert.equal(middayDates.at(-1), "2031-07-21");
});

test("reports source errors and date limits while caching successful responses", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requests.push(url);
    const date = url.searchParams.get("date");
    if (date === "2031-07-04") return { ok: false, status: 503 };
    const matches = date === "2031-07-14" ? Array(200).fill(fixture) : [];
    return { ok: true, json: async () => ({ matches }) };
  };
  try {
    const now = new Date("2031-07-14T12:00:00Z");
    const result = await fetchSportScoreMatches(now);
    assert.equal(result.available, true);
    assert.equal(result.errors, 1);
    assert.equal(result.truncated, true);
    assert.equal(result.matches.length, 200);
    assert.equal(requests.filter((url) => url.searchParams.has("date")).length, getSportScoreDates(now).length);
    assert.ok(requests.filter((url) => url.searchParams.has("date")).every((url) => url.searchParams.get("limit") === "200"));
    const before = requests.length;
    await fetchSportScoreMatches(now);
    assert.equal(requests.length, before + 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("loads a SportScore details link by its validated provider ID", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/api/v1/match/");
    assert.equal(url.searchParams.get("id"), "abc123");
    return { ok: true, json: async () => ({ match: { ...fixture, id: "abc123", venue: "Stadium" } }) };
  };
  try {
    const match = await fetchSportScoreMatch("abc123");
    assert.equal(match.id, "sportscore-abc123");
    assert.equal(match.stadium, "Stadium");
    await assert.rejects(fetchSportScoreMatch("../unsafe"), /Invalid SportScore match ID/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("stops requests during a provider rate-limit cooldown", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return { ok: false, status: 429, headers: { get: () => "120" } };
  };
  try {
    await assert.rejects(fetchSportScoreMatch("rateone"), /HTTP 429/);
    await assert.rejects(fetchSportScoreMatch("ratetwo"), /cooldown/);
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
