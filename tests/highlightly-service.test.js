import test from "node:test";
import assert from "node:assert/strict";
import { fetchHighlightlyMatches } from "../assets/js/highlightly-service.js";
import { setCached } from "../assets/js/cache-service.js";

test("loads a dated Highlightly feed and reports incomplete data", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/functions/v1/highlightly-feed");
    assert.equal(url.searchParams.get("date"), "2031-07-14");
    return new Response(JSON.stringify({
      matches: [{ id: "highlightly-1" }],
      warnings: ["Delayed"],
      truncated: true
    }), { status: 200 });
  };
  try {
    const result = await fetchHighlightlyMatches("2031-07-14");
    assert.deepEqual(result, { matches: [{ id: "highlightly-1" }], errors: true, truncated: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reports a stale cached feed if its refresh fails", async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  setCached("highlightly_matches_2031-07-15", {
    matches: [{ id: "highlightly-2" }], warnings: [], truncated: false
  }, 1000);
  Date.now = () => originalNow() + 2000;
  globalThis.fetch = async () => { throw new Error("Unavailable"); };
  try {
    const result = await fetchHighlightlyMatches("2031-07-15");
    assert.equal(result.errors, true);
    assert.equal(result.matches[0].id, "highlightly-2");
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
  }
});

test("surfaces provider failure when no cached data exists", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "Unavailable" }), { status: 503 });
  try {
    await assert.rejects(fetchHighlightlyMatches("2031-07-16"), /Unavailable/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
