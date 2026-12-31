import test from "node:test";
import assert from "node:assert/strict";
import { findEspnEvent, normalizeEspnDetails } from "../assets/js/match-detail-service.js";

test("matches the correct ESPN fixture by both teams and kickoff without guessing", () => {
  const match = {
    home: "Aston Villa FC",
    away: "Liverpool FC",
    kickoffAt: "2026-12-30T20:15:00Z"
  };
  const event = {
    id: "123",
    date: "2026-12-30T20:15Z",
    competitions: [{
      competitors: [
        { homeAway: "away", team: { displayName: "Liverpool" } },
        { homeAway: "home", team: { displayName: "Aston Villa" } }
      ]
    }]
  };
  assert.equal(findEspnEvent([event], match)?.id, "123");
  assert.equal(findEspnEvent([event, { ...event, id: "456" }], match), null);
  assert.equal(findEspnEvent([event], { ...match, away: "Everton" }), null);
  assert.equal(findEspnEvent([event], { ...match, kickoffAt: "2026-12-30T16:00:00Z" }), null);
});

test("normalizes supplied match details without inventing missing values", () => {
  const details = normalizeEspnDetails({
    gameInfo: { venue: { fullName: "Villa Park" }, attendance: 36888 },
    keyEvents: [{ text: "Goal!", clock: { displayValue: "30'" } }],
    boxscore: { teams: [
      { homeAway: "away", statistics: [{ name: "shots", label: "Shots", displayValue: "5" }] },
      { homeAway: "home", statistics: [
        { name: "shots", label: "Shots", displayValue: "8" },
        { name: "corners", label: "Corners", displayValue: "3" },
        { name: "passPct", label: "Pass Completion %", displayValue: "0.8" }
      ] }
    ] },
    rosters: [{
      team: { displayName: "Aston Villa" },
      formation: "4-2-3-1",
      roster: [
        { starter: true, athlete: { displayName: "Starter" } },
        { starter: false, athlete: { displayName: "Substitute" } }
      ]
    }]
  });
  assert.equal(details.stadium, "Villa Park");
  assert.equal(details.referee, null);
  assert.deepEqual(details.events, [{ time: "30'", text: "Goal!" }]);
  assert.deepEqual(details.statistics, [
    { name: "Shots", home: "8", away: "5" },
    { name: "Corners", home: "3", away: null },
    { name: "Pass Completion %", home: "80", away: null }
  ]);
  assert.deepEqual(details.lineups[0], {
    name: "Aston Villa", formation: "4-2-3-1",
    starters: ["Starter"], substitutes: ["Substitute"]
  });
});
