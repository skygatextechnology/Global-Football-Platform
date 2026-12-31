import test from "node:test";
import assert from "node:assert/strict";
import { groupLeaguesByCountry } from "../assets/js/utils.js";
import { fetchCountryDirectory, groupCountriesByConfederation } from "../assets/js/directory-page.js";

test("groups and sorts competitions by country or area without losing entries", () => {
  const leagues = [
    { country: "Japan", name: "J1 League" },
    { country: "Asia", name: "Champions League" },
    { country: "Japan", name: "Emperor Cup" },
    { country: "Asia", name: "Asian Cup" }
  ];

  const groups = groupLeaguesByCountry(leagues);
  assert.deepEqual([...groups.keys()], ["Asia", "Japan"]);
  assert.deepEqual(groups.get("Asia").map((league) => league.name), ["Asian Cup", "Champions League"]);
  assert.deepEqual(groups.get("Japan").map((league) => league.name), ["Emperor Cup", "J1 League"]);
  assert.equal(leagues[0].name, "J1 League");
});

test("groups unique countries and retains unclassified areas without guessing", () => {
  const sections = groupCountriesByConfederation([
    "Australia", "Czechia", "Republic of Ireland", "USA", "Türkiye",
    "World", "Unknown region", " australia ", ""
  ]);
  const names = (code) => sections.find((section) => section.code === code).names;
  assert.deepEqual(names("AFC"), ["Australia"]);
  assert.deepEqual(names("UEFA"), ["Czechia", "Republic of Ireland", "Türkiye"]);
  assert.deepEqual(names("CONCACAF"), ["USA"]);
  assert.deepEqual(names("OTHER"), ["Unknown region", "World"]);
});

test("uses API-Football countries when available", async (t) => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    urls.push(url);
    return {
      ok: true,
      json: async () => ({ response: [{ name: "England" }] })
    };
  });
  const result = await fetchCountryDirectory();
  assert.deepEqual(result.names, ["England"]);
  assert.match(result.note, /API-Football/);
  assert.equal(urls.length, 1);
});

test("falls back to SportAPI and reports errors when both providers fail", async (t) => {
  let sportApiAvailable = true;
  let apiReturnsEmpty = false;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("football-feed")) {
      return { ok: true, json: async () => apiReturnsEmpty ? { response: [] } : { errors: { requests: "daily quota" } } };
    }
    if (!sportApiAvailable) throw new Error("SportAPI offline");
    return {
      ok: true,
      json: async () => ({ leagues: [{ country: "Australia" }, { country: "Japan" }], warning: "Cached data" })
    };
  });
  const result = await fetchCountryDirectory();
  assert.deepEqual(result.names, ["Australia", "Japan"]);
  assert.match(result.note, /SportAPI.*API-Football unavailable.*Cached data/);
  apiReturnsEmpty = true;
  assert.deepEqual((await fetchCountryDirectory()).names, ["Australia", "Japan"]);
  apiReturnsEmpty = false;
  sportApiAvailable = false;
  await assert.rejects(fetchCountryDirectory(), /SportAPI offline.*API-Football reported a provider error/);
});
