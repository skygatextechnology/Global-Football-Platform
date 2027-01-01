import test from "node:test";
import assert from "node:assert/strict";
import { MAX_FAVORITES, readFavorites, saveFavorites, splitTeamMatches } from "../assets/js/favorites-service.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
}

test("saves and restores favorites without trusting stored badge URLs", () => {
  const storage = memoryStorage();
  assert.deepEqual(readFavorites(storage), []);
  storage.setItem("gfp_favorite_teams", JSON.stringify([{ name: "Legacy Club", slug: "legacy-club" }]));
  assert.deepEqual(readFavorites(storage), [{ name: "Legacy Club", slug: "legacy-club", country: "", logo: "" }]);
  saveFavorites(storage, [{ name: "Arsenal", slug: "arsenal", country: "England", logo: "javascript:alert(1)" }]);
  assert.deepEqual(readFavorites(storage), [{ name: "Arsenal", slug: "arsenal", country: "England", logo: "" }]);
  saveFavorites(storage, []);
  assert.deepEqual(readFavorites(storage), []);
  storage.setItem("gfp_favorite_teams", "{");
  assert.throws(() => readFavorites(storage));
  storage.setItem("gfp_favorite_teams", JSON.stringify([
    { name: "Arsenal", slug: "arsenal" }, { name: "Arsenal", slug: "arsenal" }
  ]));
  assert.throws(() => readFavorites(storage), /Invalid favorite/);
  assert.throws(() => saveFavorites(storage, Array(MAX_FAVORITES + 1).fill({})), /Too many/);
});

test("separates live, finished and upcoming team matches by status and kickoff", () => {
  const matches = [
    { id: "past", status: "finished", kickoffAt: "2030-01-01T10:00:00Z" },
    { id: "future", status: "scheduled", kickoffAt: "2030-01-02T10:00:00Z" },
    { id: "live", status: "live", kickoffAt: "2030-01-01T11:00:00Z" },
    { id: "old-scheduled", status: "scheduled", kickoffAt: "2030-01-01T08:00:00Z" },
    { id: "postponed", status: "postponed", kickoffAt: "2030-01-03T08:00:00Z" }
  ];
  const result = splitTeamMatches(matches, Date.parse("2030-01-01T12:00:00Z"));
  assert.deepEqual(result.recent.map((match) => match.id), ["past"]);
  assert.deepEqual(result.upcoming.map((match) => match.id), ["future"]);
  assert.deepEqual(result.live.map((match) => match.id), ["live"]);
});
