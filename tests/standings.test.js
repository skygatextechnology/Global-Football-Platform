import test from "node:test";
import assert from "node:assert/strict";
import { getPremierLeagueSeason, normalizeStandings } from "../assets/js/standings-service.js";

test("selects the Premier League season across the summer boundary", () => {
  assert.equal(getPremierLeagueSeason(new Date("2026-07-31T23:59:59Z")), 2025);
  assert.equal(getPremierLeagueSeason(new Date("2026-08-01T00:00:00Z")), 2026);
  assert.equal(getPremierLeagueSeason(new Date("2027-01-01T00:00:00Z")), 2026);
});

test("normalizes provider order and rejects malformed standings", () => {
  assert.deepEqual(normalizeStandings([
    { teamName: "Team A", matches: 18, points: 41 },
    { teamName: "Team B", matches: 18, points: 35 }
  ]), [
    { position: 1, team: "Team A", played: 18, points: 41 },
    { position: 2, team: "Team B", played: 18, points: 35 }
  ]);
  assert.deepEqual(normalizeStandings([]), []);
  assert.throws(() => normalizeStandings([{ teamName: "Team A", matches: null, points: 0 }]), /invalid standings row/);
});
