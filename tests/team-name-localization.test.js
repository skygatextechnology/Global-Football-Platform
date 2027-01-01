import test from "node:test";
import assert from "node:assert/strict";
import {
  getLocalizedCompetitionName,
  getLocalizedCountryName,
  getLocalizedTeamName
} from "../assets/js/team-name-localization.js";
import { formatDigits, formatMatchDate, formatNumber, formatScore } from "../assets/js/utils.js";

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

test("localizes match competitions and scores when Arabic is selected", () => {
  assert.equal(getLocalizedCompetitionName("Chinese Super League", "ar"), "الدوري الصيني الممتاز");
  assert.equal(getLocalizedCompetitionName("Championship", "ar"), "دوري البطولة الإنجليزية");
  assert.equal(getLocalizedCompetitionName("Premier League", "en"), "Premier League");
  assert.equal(getLocalizedTeamName("Sheffield United", "ar"), "شيفيلد يونايتد");
  assert.equal(getLocalizedTeamName("Stoke City", "ar"), "ستوك سيتي");
  assert.equal(formatScore(2, 1, "finished", "ar"), "٢ - ١");
  assert.equal(formatScore(null, null, "scheduled", "ar"), "ضد");
  assert.equal(formatNumber(2027, "ar"), "٢٠٢٧");
  assert.equal(formatDigits("45'", "ar"), "٤٥'");
  assert.match(formatMatchDate("2027-01-02T18:00:00Z", "ar"), /٢٠٢٧/);
  assert.equal(formatScore(2, 1, "finished", "en"), "2 - 1");
});
