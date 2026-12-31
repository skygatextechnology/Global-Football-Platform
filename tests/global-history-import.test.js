import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { decodeGzipJson } from "../assets/js/history-service.js";
import { getSeasonBounds, parseFootballJson, parseFootballText } from "../scripts/import-global-history.js";

test("recognizes global football seasons crossing the 2000 boundary", () => {
  assert.deepEqual(getSeasonBounds("africa/algeria/1999-00_dz1.txt"), {
    startYear: 1999,
    endYear: 2000
  });
  assert.deepEqual(getSeasonBounds("2024-25/en.1.json"), {
    startYear: 2024,
    endYear: 2025
  });
});

test("parses Football.TXT dates, season rollover, and scores in both layouts", () => {
  const records = parseFootballText({
    filePath: "africa/algeria/2000-01_dz1.txt",
    defaultCountry: "International",
    text: [
      "= Algeria | Algerian Ligue 1 2000/2001",
      "  Thu Sep 7 2000",
      "  ASM Oran v USM El Harrach 1-0",
      "  Thu Sep 14",
      "  USM Alger v USM Blida 0-0",
      "  Thu Dec 28",
      "  Team C v Team D 2-1",
      "  Thu Jan 4",
      "  15:00  Team A 2-1 (1-0) Team B",
    ].join("\n")
  });

  assert.equal(records.length, 4);
  assert.equal(records[0].match_date, "2000-09-07");
  assert.equal(records[0].competitions.countries.name_en, "Algeria");
  assert.equal(records[1].match_date, "2000-09-14");
  assert.equal(records[2].match_date, "2000-12-28");
  assert.equal(records[3].match_date, "2001-01-04");
  assert.equal(records[3].home_team.name_en, "Team A");
  assert.equal(records[3].away_team.name_en, "Team B");
});

test("derives countries from South American source paths", () => {
  const [record] = parseFootballText({
    filePath: "brazil/2018_br1.txt",
    defaultCountry: "South America",
    text: [
      "= Brasileiro Série A 2018",
      "  Sat Apr 14 2018",
      "    16:00  Cruzeiro v Grêmio Porto Alegre 0-1 (0-0)"
    ].join("\n")
  });

  assert.equal(record.competitions.countries.name_en, "Brazil");
  assert.equal(record.competitions.name_en, "Brasileiro Série A");
});

test("imports only scored finished matches from global JSON feeds", () => {
  const records = parseFootballJson({
    filePath: "2010-11/en.1.json",
    data: {
      name: "Premier League 2010/11",
      matches: [
        { date: "2010-08-14", team1: "Home", team2: "Away", score: { ft: [0, 2] } },
        { date: "2010-08-15", team1: "Home", team2: "Away", score: {} }
      ]
    }
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].competitions.name_en, "Premier League");
  assert.equal(records[0].competitions.countries.name_en, "England");
  assert.deepEqual(records[0].match_scores[0], { home_fulltime: 0, away_fulltime: 2 });
});

test("decodes the compressed year archive used by the History page", async () => {
  const expected = { year: 2000, records: [{ status: "finished" }] };
  const response = new Response(gzipSync(Buffer.from(JSON.stringify(expected))));

  assert.deepEqual(await decodeGzipJson(response), expected);
});
