import test from "node:test";
import assert from "node:assert/strict";
import { buildTeamDirectory } from "../scripts/build-team-directory.js";

test("builds a worldwide club directory, excludes national teams, and preserves available badges", () => {
  const directory = buildTeamDirectory([{
    records: [
      { status: "finished", competitions: { name_en: "Premier League", countries: { name_en: "England" } },
        home_team: { name_en: "Arsenal" }, away_team: { name_en: "Chelsea" } },
      { status: "finished", competitions: { name_en: "Brasileirão", countries: { name_en: "Brazil" } },
        home_team: { name_en: "Flamengo" }, away_team: { name_en: "Palmeiras" } },
      { status: "finished", competitions: { name_en: "FIFA World Cup", countries: { name_en: "Morocco" } },
        home_team: { name_en: "Morocco" }, away_team: { name_en: "Brazil" } },
      { status: "scheduled", competitions: { name_en: "League", countries: { name_en: "Japan" } },
        home_team: { name_en: "Future FC" }, away_team: { name_en: "Next FC" } },
      { status: "finished", competitions: { name_en: "League", countries: { name_en: "International" } },
        home_team: { name_en: "Team A" }, away_team: { name_en: "Team B" } }
    ]
  }], {
    countries: {
      England: [{ id: "359", names: ["Arsenal", "Arsenal FC"], logo: "https://a.espncdn.com/arsenal.png" }],
      Japan: [{ id: "10", names: ["Tokyo FC"], logo: "https://a.espncdn.com/tokyo.png" }]
    }
  });
  assert.deepEqual(Object.keys(directory.countries), ["Brazil", "England", "Japan"]);
  assert.deepEqual(directory.countries.Brazil.map((team) => team.names[0]), ["Flamengo", "Palmeiras"]);
  assert.deepEqual(directory.countries.England[0].names, ["Arsenal", "Arsenal FC"]);
  assert.equal(directory.countries.England[0].logo, "https://a.espncdn.com/arsenal.png");
  assert.deepEqual(directory.countries.Japan.map((team) => team.names[0]), ["Tokyo FC"]);
});
