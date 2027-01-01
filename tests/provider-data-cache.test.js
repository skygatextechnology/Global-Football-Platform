import test from "node:test";
import assert from "node:assert/strict";
import { getOrFetchProviderData } from "../supabase/functions/_shared/provider-data-cache.ts";
import { persistProviderData } from "../scripts/persist-provider-data.js";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function cacheRow(payload, fetchedAt) {
  return [{ payload, fetched_at: fetchedAt }];
}

test("reuses a fresh persistent response without calling the provider", async () => {
  const originalFetch = globalThis.fetch;
  const savedPayload = { matches: [{ id: 1 }] };
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return jsonResponse(cacheRow(savedPayload, new Date().toISOString()));
  };
  try {
    const result = await getOrFetchProviderData(
      "https://supabase.test", "service-key", "sportscore", "fixtures:2031-07-14", 60_000,
      async () => assert.fail("provider should not be called for a fresh cache row")
    );
    assert.deepEqual(result.payload, savedPayload);
    assert.equal(result.cacheState, "hit");
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("refreshes an expired row and persists the new provider response", async () => {
  const originalFetch = globalThis.fetch;
  const savedPayload = { matches: [{ id: 2 }] };
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    requests.push({ url: new URL(input), init });
    if (init.method === "POST") return new Response(null, { status: 201 });
    return jsonResponse(cacheRow({ matches: [{ id: 1 }] }, "2020-01-01T00:00:00.000Z"));
  };
  try {
    const result = await getOrFetchProviderData(
      "https://supabase.test", "service-key", "espn", "scoreboard:eng.1:20310714", 60_000,
      async () => savedPayload
    );
    assert.deepEqual(result.payload, savedPayload);
    assert.equal(result.cacheState, "saved");
    assert.equal(requests.length, 2);
    assert.equal(requests[1].url.pathname, "/rest/v1/provider_data_cache");
    assert.equal(requests[1].url.searchParams.get("on_conflict"), "provider,cache_key");
    assert.deepEqual(JSON.parse(requests[1].init.body)[0].payload, savedPayload);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uses previously stored data when refresh fails, and surfaces failure without a cache", async () => {
  const originalFetch = globalThis.fetch;
  const savedPayload = { teams: [{ id: "club-1" }] };
  globalThis.fetch = async () => jsonResponse(cacheRow(savedPayload, "2020-01-01T00:00:00.000Z"));
  try {
    const result = await getOrFetchProviderData(
      "https://supabase.test", "service-key", "sportscore", "search:club", 60_000,
      async () => { throw new Error("provider unavailable"); }
    );
    assert.deepEqual(result.payload, savedPayload);
    assert.equal(result.cacheState, "stale");

    globalThis.fetch = async () => jsonResponse([]);
    await assert.rejects(getOrFetchProviderData(
      "https://supabase.test", "service-key", "sportscore", "search:new-club", 60_000,
      async () => { throw new Error("provider unavailable"); }
    ), /provider unavailable/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uses stale cache when a provider request budget is exhausted", async () => {
  const originalFetch = globalThis.fetch;
  const savedPayload = { matches: [{ id: "cached" }] };
  globalThis.fetch = async () => jsonResponse(cacheRow(savedPayload, "2020-01-01T00:00:00.000Z"));
  try {
    let providerRequests = 0;
    const result = await getOrFetchProviderData(
      "https://supabase.test", "service-key", "sportscore", "fixtures:2031-07-14", 60_000,
      async () => { providerRequests += 1; return { matches: [] }; },
      async () => { throw new Error("daily budget reached"); }
    );
    assert.deepEqual(result.payload, savedPayload);
    assert.equal(result.cacheState, "stale");
    assert.equal(providerRequests, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("does not call a provider when the persistent cache cannot be read", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("database unavailable", { status: 503 });
  try {
    await assert.rejects(getOrFetchProviderData(
      "https://supabase.test", "service-key", "openligadb", "standings:pl:2026", 60_000,
      async () => assert.fail("provider must not be called when persistence is unavailable")
    ), /Provider cache read failed \(503\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sync scripts persist provider data using server-only Supabase credentials", async () => {
  const originalFetch = globalThis.fetch;
  const previousSupabaseUrl = process.env.SUPABASE_URL;
  const previousUrl = process.env.PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let request;
  process.env.SUPABASE_URL = "https://supabase.test/";
  process.env.PUBLIC_SUPABASE_URL = "https://supabase.test/";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  globalThis.fetch = async (input, init) => {
    request = { url: new URL(input), init };
    return new Response(null, { status: 201 });
  };
  try {
    await persistProviderData({
      provider: "openligadb",
      cacheKey: "sync-live:matches:2031-07-14",
      payload: { matches: [] }
    });
    assert.equal(request.url.origin, "https://supabase.test");
    assert.equal(request.url.pathname, "/rest/v1/provider_data_cache");
    assert.equal(request.init.headers.Authorization, "Bearer service-key");
    assert.equal(JSON.parse(request.init.body)[0].cache_key, "sync-live:matches:2031-07-14");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousSupabaseUrl;
    if (previousUrl === undefined) delete process.env.PUBLIC_SUPABASE_URL;
    else process.env.PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  }
});
