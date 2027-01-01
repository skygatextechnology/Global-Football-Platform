import test from "node:test";
import assert from "node:assert/strict";
import { getLocalizedCountryName, getLocalizedTeamName } from "../assets/js/team-name-localization.js";

test("shows common Egyptian club names in Arabic across provider-name variants", () => {
  assert.equal(getLocalizedTeamName("Al Ahly SC", "ar"), "الأهلي");
  assert.equal(getLocalizedTeamName("Al Ahly FC", "ar"), "الأهلي");
  assert.equal(getLocalizedTeamName("Zamalek SC", "ar"), "الزمالك");
  assert.equal(getLocalizedTeamName("Ceramica Cleopatra FC", "ar"), "سيراميكا كليوباترا");
});

test("transliterates unlisted clubs in Arabic and preserves canonical names in other languages", () => {
  const translated = getLocalizedTeamName("Dina Farms SC", "ar");
  assert.notEqual(translated, "Dina Farms SC");
  assert.doesNotMatch(translated, /[A-Za-z]/);
  assert.equal(getLocalizedTeamName("Dina Farms SC", "en"), "Dina Farms SC");
});

test("localizes football countries and region aliases in Arabic", () => {
  assert.equal(getLocalizedCountryName("Egypt", "ar"), "مصر");
  assert.equal(getLocalizedCountryName("South Africa", "ar"), "جنوب أفريقيا");
  assert.equal(getLocalizedCountryName("USA", "ar"), "الولايات المتحدة");
  assert.equal(getLocalizedCountryName("England", "ar"), "إنجلترا");
  assert.equal(getLocalizedCountryName("Japan", "en"), "Japan");
  assert.equal(getLocalizedCountryName("Canada", "ar"), "كندا");
});
