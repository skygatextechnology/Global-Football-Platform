import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHighlightlyMatches } from "../supabase/functions/highlightly-feed/normalize.js";

const today = new Date().toISOString().slice(0, 10);
const fixture = {
  id: 123,
  date: `${today}T12:00:00.000Z`,
  country: { name: "England" },
  league: { name: "Premier League" },
  homeTeam: { name: "Home FC", logo: "https://example.com/home.png" },
  awayTeam: { name: "Away FC", logo: "javascript:alert(1)" },
  state: { description: "Finished after penalties", score: { current: "2 - 0" } }
};

test("normalizes matches and rejects malformed provider data", () => {
  const { matches, invalid } = normalizeHighlightlyMatches([
    fixture,
    { ...fixture, id: -1 },
    { ...fixture, state: { description: "unrecognized" } },
    { ...fixture, date: "not a date" }
  ]);
  assert.equal(invalid, 3);
  assert.equal(matches[0].id, "highlightly-123");
  assert.equal(matches[0].status, "finished");
  assert.equal(matches[0].homeScore, 2);
  assert.equal(matches[0].awayScore, 0);
  assert.equal(matches[0].awayLogo, "");
  const live = normalizeHighlightlyMatches([{ ...fixture, state: { description: "First half", clock: 12, score: { current: "?" } } }]).matches[0];
  assert.equal(live.status, "live");
  assert.equal(live.minute, "12'");
  assert.equal(live.homeScore, null);
});

let handler;
globalThis.Deno = {
  env: { get: (name) => ({
    SUPABASE_URL: "https://database.example",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
    HIGHLIGHTLY_API_KEY: "test-provider-key"
  })[name] },
  serve: (callback) => { handler = callback; }
};
await import("../supabase/functions/highlightly-feed/index.ts");

function response(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
}

function feedRequest(query = "") {
  return new Request(`https://edge.example/${query}`, {
    headers: { Origin: "https://skygatextechnology.github.io" }
  });
}

test("limits pagination, accounts for each request and reports truncation", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === "database.example") {
      if (url.pathname.endsWith("/claim_highlightly_day")) {
        return response([{ action: "fetch", token: "lease", matches: [], updated_at: null, truncated: false }]);
      }
      return response(true);
    }
    assert.equal(url.hostname, "soccer.highlightly.net");
    assert.equal(init.headers["x-rapidapi-key"], "test-provider-key");
    const offset = Number(url.searchParams.get("offset"));
    return response({
      data: [{ ...fixture, id: 123 + offset }],
      pagination: { totalCount: 3, offset, limit: 1 },
      plan: { message: "" }
    });
  };
  try {
    const result = await handler(feedRequest(`?date=${today}`));
    const body = await result.json();
    assert.equal(result.status, 200);
    assert.equal(body.matches.length, 2);
    assert.equal(body.truncated, true);
    assert.equal(calls.filter(({ url }) => url.pathname.endsWith("/reserve_highlightly_request")).length, 2);
    assert.equal(calls.filter(({ url }) => url.hostname === "soccer.highlightly.net").length, 2);
    assert.equal(JSON.stringify(body).includes("test-provider-key"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("backs off on provider quota errors and returns a visible failure", async () => {
  const originalFetch = globalThis.fetch;
  const paths = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    paths.push(url.pathname);
    if (url.hostname !== "database.example") return response({}, 429);
    if (url.pathname.endsWith("/claim_highlightly_day")) {
      return response([{ action: "fetch", token: "lease", matches: [], updated_at: null, truncated: false }]);
    }
    return response(true);
  };
  try {
    const result = await handler(feedRequest(`?date=${today}`));
    const body = await result.json();
    assert.equal(result.status, 503);
    assert.match(body.warnings[0], /quota or rate limit/);
    assert.ok(paths.some((path) => path.endsWith("/block_highlightly_requests")));
    assert.ok(paths.some((path) => path.endsWith("/finish_highlightly_day")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects invalid dates before consuming provider quota", async () => {
  const result = await handler(feedRequest("?date=invalid"));
  assert.equal(result.status, 400);
});

test("rejects other browser origins before reading the cache", async () => {
  const result = await handler(new Request("https://edge.example/", { headers: { Origin: "https://other.example" } }));
  assert.equal(result.status, 403);
  assert.equal(result.headers.get("access-control-allow-origin"), null);
});
