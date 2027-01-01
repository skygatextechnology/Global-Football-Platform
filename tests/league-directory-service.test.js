import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchLeagueDirectory,
  normalizeLeagueDirectory
} from "../assets/js/league-directory-service.js";

test("normalizes worldwide league lists without duplicate country/league entries", () => {
  assert.deepEqual(normalizeLeagueDirectory([
    { country: "Brazil", name: "Brazilian Serie A" },
    { country: "Egypt", name: "Egyptian Premier League" },
    { country: "Brazil", name: "Brazilian Serie A" },
    { country: "", name: "Invalid League" },
    { country: "Japan", name: "" }
  ]), [
    { country: "Brazil", name: "Brazilian Serie A" },
    { country: "Egypt", name: "Egyptian Premier League" }
  ]);
});

test("loads countries and leagues from the worldwide SportAPI directory", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /sportapi-feed\?mode=leagues$/);
    return {
      ok: true,
      json: async () => ({
        leagues: [
          { country: "Brazil", name: "Brazilian Serie A", id: 36 },
          { country: "Egypt", name: "Egyptian Premier League", id: 40 }
        ]
      })
    };
  };
  try {
    const directory = await fetchLeagueDirectory();
    assert.equal(directory.source, "SportAPI");
    assert.deepEqual(directory.leagues, [
      { country: "Brazil", name: "Brazilian Serie A" },
      { country: "Egypt", name: "Egyptian Premier League" }
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
