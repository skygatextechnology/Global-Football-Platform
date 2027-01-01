import test from "node:test";
import assert from "node:assert/strict";
import { fetchSportScoreMatch, fetchSportScoreMatches, fetchSportScoreTeam, getSportScoreDates, normalizeSportScoreMatch, searchSportScoreTeams } from "../assets/js/sportscore-service.js";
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
    assert.equal(url.pathname, "/functions/v1/provider-data-feed");
    assert.equal(url.searchParams.get("provider"), "sportscore");
    assert.ok(["fixtures", "live"].includes(url.searchParams.get("resource")));
    if (date === "2031-07-04") {
      return { ok: false, status: 502, json: async () => ({ error: "Provider HTTP 503" }) };
    }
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
    assert.ok(requests.filter((url) => url.searchParams.has("date")).every((url) =>
      url.searchParams.get("provider") === "sportscore"
    ));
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
    assert.equal(url.pathname, "/functions/v1/provider-data-feed");
    assert.equal(url.searchParams.get("provider"), "sportscore");
    assert.equal(url.searchParams.get("resource"), "match");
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

test("searches teams and validates a team profile's match identity", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/functions/v1/provider-data-feed");
    assert.equal(url.searchParams.get("provider"), "sportscore");
    if (url.searchParams.get("resource") === "search") {
      assert.equal(url.searchParams.get("q"), "Home FC");
      return { ok: true, json: async () => ({ teams: [
        { name: "Home FC", slug: "home-fc", country: "England", logo: fixture.home_logo },
        { name: "Unsafe", slug: "../bad" }
      ] }) };
    }
    assert.equal(url.searchParams.get("slug"), "home-fc");
    return { ok: true, json: async () => ({
      team: { name: "Home FC", slug: "home-fc", country: "England", logo: fixture.home_logo },
      matches: [{ ...fixture, home_slug: "home-fc", away_slug: "away-fc" },
        { ...fixture, home_slug: "wrong-team", away_slug: "away-fc" }],
      squad: [{ name: "Player", position: "Forward" }]
    }) };
  };
  try {
    const search = await searchSportScoreTeams("Home FC");
    assert.deepEqual(search.data.map((team) => team.slug), ["home-fc"]);
    assert.equal(search.data[0].country, "England");
    const profile = await fetchSportScoreTeam("home-fc");
    assert.equal(profile.data.matches.length, 1);
    assert.equal(profile.data.invalid, 1);
    assert.deepEqual(profile.data.squad, [{ name: "Player", position: "Forward" }]);
    await assert.rejects(fetchSportScoreTeam("../unsafe"), /Invalid/);
    await assert.rejects(searchSportScoreTeams("a"), /between 2 and 100/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("stops requests during a provider rate-limit cooldown", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return { ok: false, status: 502, json: async () => ({ error: "Provider HTTP 429" }) };
  };
  try {
    await assert.rejects(fetchSportScoreMatch("rateone"), /HTTP 429/);
    await assert.rejects(fetchSportScoreMatch("ratetwo"), /cooldown/);
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
