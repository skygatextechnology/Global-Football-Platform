import test from "node:test";
import assert from "node:assert/strict";
import { findClubBadge, findNationalFlag } from "../assets/js/history-team-images.js";

test("matches a club badge only by an unambiguous team name and country", () => {
  const directory = { countries: {
    England: [{ names: ["Arsenal"], logo: "https://a.espncdn.com/arsenal.png" }],
    Brazil: [{ names: ["Arsenal"], logo: "https://a.espncdn.com/other.png" }]
  } };
  assert.equal(findClubBadge(directory, "england", " Arsenal "), "https://a.espncdn.com/arsenal.png");
  assert.equal(findClubBadge(directory, "Spain", "Arsenal"), "");
  assert.equal(findClubBadge(directory, "England", "Another team"), "");
  directory.countries.England[0].logo = "javascript:alert(1)";
  assert.equal(findClubBadge(directory, "England", "Arsenal"), "");
  directory.countries.England.push({ names: ["Arsenal"], logo: "https://a.espncdn.com/second.png" });
  assert.equal(findClubBadge(directory, "England", "Arsenal"), "");
});

test("uses flags for identifiable national teams, not club competitions or historic states", () => {
  assert.equal(findNationalFlag("FIFA World Cup", "Brazil"), "https://flagcdn.com/w40/br.png");
  assert.equal(findNationalFlag("UEFA European Championship", "England"), "https://flagcdn.com/w40/gb-eng.png");
  assert.equal(findNationalFlag("FIFA Club World Cup", "Brazil"), "");
  assert.equal(findNationalFlag("Premier League", "Brazil"), "");
  assert.equal(findNationalFlag("FIFA World Cup", "Soviet Union"), "");
});
