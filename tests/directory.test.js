import test from "node:test";
import assert from "node:assert/strict";
import { groupLeaguesByCountry } from "../assets/js/utils.js";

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
