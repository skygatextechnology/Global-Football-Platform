import test from "node:test";
import assert from "node:assert/strict";
import { fetchSportmonksMatches, normalizeSportmonksMatches } from "../assets/js/sportmonks-service.js";

const match = {
  id: 19427573,
  league: { name: "Premier League", country: { name: "England" } },
  starting_at_timestamp: 2240270400,
  state: { developer_name: "INPLAY_1ST_HALF" },
  participants: [
    {
      name: "Arsenal",
      short_code: "ARS",
      image_path: "https://cdn.sportmonks.com/images/soccer/teams/1/1.png",
      meta: { location: "home" }
    },
    { name: "Liverpool", short_code: "LIV", meta: { location: "away" } }
  ],
  scores: [
    { description: "CURRENT", score: { goals: 2, participant: "home" } },
    { description: "CURRENT", score: { goals: 1, participant: "away" } }
  ],
  periods: [{ ticking: true, minutes: 54 }]
};

test("normalizes Sportmonks fixtures, status, current score and safe team logos", () => {
  const fixtures = normalizeSportmonksMatches({ data: [match] });
  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].id, "sportmonks-19427573");
  assert.equal(fixtures[0].country, "England");
  assert.equal(fixtures[0].competition, "Premier League");
  assert.equal(fixtures[0].home, "Arsenal");
  assert.equal(fixtures[0].away, "Liverpool");
  assert.equal(fixtures[0].status, "first_half");
  assert.equal(fixtures[0].minute, "54'");
  assert.equal(fixtures[0].homeScore, 2);
  assert.equal(fixtures[0].awayScore, 1);
  assert.equal(fixtures[0].homeLogo, match.participants[0].image_path);
});

test("preserves zero scores and drops unfinished or malformed fixtures", () => {
  const fixtures = normalizeSportmonksMatches({
    data: [
      { ...match, id: 8, state: { developer_name: "FT" }, scores: [
        { description: "CURRENT", score: { goals: 0, participant: "home" } },
        { description: "CURRENT", score: { goals: 0, participant: "away" } }
      ] },
      { ...match, id: 9, participants: [] },
      { ...match, id: 10, starting_at_timestamp: null, starting_at: "invalid" }
    ]
  });
  assert.equal(fixtures.length, 1);
  assert.equal(fixtures[0].status, "finished");
  assert.equal(fixtures[0].homeScore, 0);
  assert.equal(fixtures[0].awayScore, 0);
});

test("fetches fixtures through the cached feed and overlays the live feed", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requests.push(url);
    const payload = url.searchParams.get("resource") === "live"
      ? { data: [{ ...match, state: { developer_name: "INPLAY_2ND_HALF" }, scores: [
          { description: "CURRENT", score: { goals: 3, participant: "home" } },
          { description: "CURRENT", score: { goals: 1, participant: "away" } }
        ] }] }
      : { data: [match] };
    return new Response(JSON.stringify(payload), { status: 200 });
  };
  try {
    const results = await fetchSportmonksMatches({ includeLive: true });
    assert.equal(requests.length, 2);
    assert.ok(requests.every((url) => url.pathname === "/functions/v1/provider-data-feed"));
    assert.ok(requests.every((url) => url.searchParams.get("provider") === "sportmonks"));
    assert.deepEqual(requests.map((url) => url.searchParams.get("resource")), ["fixtures", "live"]);
    assert.equal(results[0].homeScore, 3);
    assert.equal(results[0].status, "second_half");
    assert.equal(results[0].source, "Sportmonks");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects malformed Sportmonks fixture payloads", () => {
  assert.throws(() => normalizeSportmonksMatches({ data: {} }), /invalid fixture list/);
});
