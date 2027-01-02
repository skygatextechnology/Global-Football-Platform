import test from "node:test";
import assert from "node:assert/strict";
import { advanceTeamImageFallback, buildMatchBadgeIndex, findClubBadge, findNationalFlag, getTeamImageUrl, getTeamImageUrls, safeTeamLogoUrl } from "../assets/js/history-team-images.js";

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

test("prefers trusted provider badges and falls back without accepting unsafe URLs", () => {
  const directory = { countries: { England: [{ names: ["Arsenal"], logo: "https://a.espncdn.com/arsenal.png" }] } };
  const team = { name: "Arsenal", country: "England", competition: "Premier League" };
  assert.equal(getTeamImageUrl(directory, { ...team, logo: "https://crests.football-data.org/57.png" }), "https://crests.football-data.org/57.png");
  assert.equal(getTeamImageUrl(directory, { ...team, logo: "https://evil.example/crest.png" }), "https://a.espncdn.com/arsenal.png");
  assert.equal(safeTeamLogoUrl("https://a.espncdn.com.evil.example/image.png"), "");
  assert.equal(safeTeamLogoUrl("https://img.thesports.com/football/team/example.png"), "https://img.thesports.com/football/team/example.png");
  assert.equal(safeTeamLogoUrl("https://cdn.sportmonks.com/images/soccer/teams/1/1.png"), "https://cdn.sportmonks.com/images/soccer/teams/1/1.png");
  assert.equal(safeTeamLogoUrl("http://img.thesports.com/football/team/example.png"), "");
  assert.equal(safeTeamLogoUrl("https://img.thesports.com.evil.example/image.png"), "");
  assert.equal(safeTeamLogoUrl("https://highlightly.net/team.png"), "https://highlightly.net/team.png");
  assert.equal(safeTeamLogoUrl("https://highlightly.net.evil.example/team.png"), "");
  assert.equal(safeTeamLogoUrl("javascript:alert(1)"), "");
});

test("reuses unambiguous provider badges only for the same team, country and competition", () => {
  const logo = "https://img.thesports.com/football/team/example.png";
  const fixture = {
    home: "Home FC", homeLogo: logo, away: "Away FC", awayLogo: "",
    country: "England", competition: "Premier League"
  };
  const index = buildMatchBadgeIndex([fixture, { ...fixture }]);
  const team = { name: "home fc", country: "England", competition: "Premier League", badgeIndex: index };
  assert.equal(getTeamImageUrl(null, team), logo);
  assert.equal(getTeamImageUrl(null, { ...team, country: "Spain" }), "");
  assert.equal(getTeamImageUrl(null, { ...team, competition: "FA Cup" }), "");
  assert.equal(getTeamImageUrl(null, { ...team, name: "Another FC" }), "");
  const conflicting = buildMatchBadgeIndex([fixture, { ...fixture, homeLogo: "https://highlightly.net/other.png" }]);
  assert.equal(getTeamImageUrl(null, { ...team, badgeIndex: conflicting }), "");
  const unknown = buildMatchBadgeIndex([{ ...fixture, country: "Unknown country" }]);
  assert.equal(getTeamImageUrl(null, { ...team, country: "Unknown country", badgeIndex: unknown }), "");
});

test("orders distinct fallback badges after the provider image", () => {
  const directory = { countries: { England: [{ names: ["Arsenal"], logo: "https://a.espncdn.com/arsenal.png" }] } };
  const logo = "https://highlightly.net/arsenal.png";
  const badgeIndex = buildMatchBadgeIndex([{
    home: "Arsenal", homeLogo: logo, country: "England", competition: "Premier League"
  }]);
  assert.deepEqual(getTeamImageUrls(directory, {
    name: "Arsenal", country: "England", competition: "Premier League", logo, badgeIndex
  }), [logo, "https://a.espncdn.com/arsenal.png"]);
});

test("tries the next badge on image failure before showing initials", () => {
  const fallback = { hidden: true, hasAttribute: (name) => name === "data-badge-fallback" };
  const image = {
    dataset: { fallbackSrc: JSON.stringify(["https://a.espncdn.com/arsenal.png"]) },
    src: "https://highlightly.net/broken.png",
    hidden: false,
    nextElementSibling: fallback
  };
  advanceTeamImageFallback(image);
  assert.equal(image.src, "https://a.espncdn.com/arsenal.png");
  assert.equal(image.hidden, false);
  assert.equal(fallback.hidden, true);
  advanceTeamImageFallback(image);
  assert.equal(image.hidden, true);
  assert.equal(fallback.hidden, false);
});
