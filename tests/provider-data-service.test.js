import test from "node:test";
import assert from "node:assert/strict";
import { fetchProviderData } from "../assets/js/provider-data-service.js";

test("routes provider requests through the Supabase persistent data feed", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (input, options) => {
    request = { url: new URL(input), options };
    return new Response(JSON.stringify({ events: [] }), { status: 200 });
  };
  try {
    const result = await fetchProviderData({
      provider: "espn",
      resource: "scoreboard",
      league: "eng.1",
      date: "20310714"
    });
    assert.deepEqual(result, { events: [] });
    assert.equal(request.url.pathname, "/functions/v1/provider-data-feed");
    assert.equal(request.url.searchParams.get("provider"), "espn");
    assert.equal(request.url.searchParams.get("league"), "eng.1");
    assert.equal(request.options.credentials, "omit");
    assert.equal(request.options.headers.apikey, "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("surfaces provider feed failures instead of returning empty data", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "Provider cache write failed" }), { status: 502 });
  try {
    await assert.rejects(fetchProviderData({ provider: "sportscore", resource: "live" }), /Provider cache write failed/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
