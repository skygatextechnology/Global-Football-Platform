import test from "node:test";
import assert from "node:assert/strict";

let handler;
globalThis.Deno = {
  env: {
    get: (name) => ({
      SUPABASE_URL: "https://database.example",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
      SPORTMONKS_API_TOKEN: "test-sportmonks-token"
    })[name]
  },
  serve: (callback) => { handler = callback; }
};
await import("../supabase/functions/provider-data-feed/index.ts");

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function feedRequest(query) {
  return new Request(`https://edge.example/?${query}`, {
    headers: { Origin: "https://skygatextechnology.github.io" }
  });
}

test("fetches and caches all Sportmonks fixture pages without exposing the token", async () => {
  const originalFetch = globalThis.fetch;
  const providerRequests = [];
  let savedCacheRow;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.hostname === "database.example") {
      if (init.method === "POST") {
        savedCacheRow = JSON.parse(init.body)[0];
        return new Response(null, { status: 201 });
      }
      return response([]);
    }

    providerRequests.push({ url, init });
    assert.equal(init.headers.Authorization, "test-sportmonks-token");
    assert.equal(url.searchParams.has("api_token"), false);
    assert.equal(url.searchParams.get("include"), "participants;scores;state;league;periods");
    assert.equal(url.searchParams.get("per_page"), "50");
    if (providerRequests.length === 1) {
      assert.equal(url.pathname, "/v3/football/fixtures/date/2041-01-02");
      return response({
        data: [{ id: 1 }],
        pagination: { has_more: true, next_cursor: "page-two" }
      });
    }
    assert.equal(url.searchParams.get("cursor"), "page-two");
    return response({ data: [{ id: 2 }], pagination: { has_more: false, next_cursor: null } });
  };

  try {
    const result = await handler(feedRequest("provider=sportmonks&resource=fixtures&date=2041-01-02"));
    const body = await result.json();
    assert.equal(result.status, 200);
    assert.deepEqual(body.data, [{ id: 1 }, { id: 2 }]);
    assert.equal(providerRequests.length, 2);
    assert.equal(savedCacheRow.provider, "sportmonks");
    assert.equal(savedCacheRow.cache_key, "fixtures:2041-01-02");
    assert.deepEqual(savedCacheRow.payload.data, body.data);
    assert.equal(JSON.stringify(body).includes("test-sportmonks-token"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects invalid Sportmonks dates before reading the cache", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Should not fetch for an invalid date");
  };
  try {
    const result = await handler(feedRequest("provider=sportmonks&resource=fixtures&date=not-a-date"));
    assert.equal(result.status, 502);
    assert.match((await result.json()).error, /Invalid Sportmonks fixture date/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
