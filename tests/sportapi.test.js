import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSportApiLeagues, normalizeSportApiMatches } from "../supabase/functions/sportapi-feed/normalize.js";
import { mapSportApiHistory, filterCompletedHistoryRecords } from "../assets/js/history-service.js";
import { escapeHtml } from "../assets/js/utils.js";

test("normalizes finished and live SportAPI fixtures without losing zero scores", () => {
  const [finished, live] = normalizeSportApiMatches([
    {
      id: 12, date: "2026-12-30", kickoff_utc: "2026-12-30T12:00:00Z",
      home_team: "Team A", away_team: "Team B", league_name: "J1 League",
      league_zone: "Japan", home_score: 0, away_score: 2, status: "FT"
    },
    {
      id: 13, date: "2026-12-31", home_team: "Team C", away_team: "Team D",
      home_score: 1, away_score: 0, status: "LIVE", minute: "42"
    }
  ]);
  assert.equal(finished.id, "sportapi-12");
  assert.equal(finished.country, "Japan");
  assert.equal(finished.homeScore, 0);
  assert.equal(finished.status, "finished");
  assert.equal(live.status, "live");
  assert.equal(live.minute, "42");
  assert.equal(live.matchDate, "2026-12-31");
  const history = filterCompletedHistoryRecords(
    [mapSportApiHistory(finished), mapSportApiHistory(live)],
    { startDate: "2026-01-01", endDate: "2026-12-31" },
    { country: "Japan" }
  );
  assert.equal(history.length, 1);
  assert.equal(history[0].match_scores[0].home_fulltime, 0);
});

test("rejects malformed SportAPI responses", () => {
  assert.throws(() => normalizeSportApiMatches(null), /invalid fixture list/);
  assert.throws(() => normalizeSportApiMatches([{ id: 2 }]), /invalid fixture/);
});

test("escapes markup in provider-supplied match text", () => {
  assert.equal(escapeHtml(`A & B <img src="x" onerror='bad'>`),
    "A &amp; B &lt;img src=&quot;x&quot; onerror=&#39;bad&#39;&gt;");
});

test("normalizes the SportAPI league directory by country", () => {
  const leagues = normalizeSportApiLeagues([
    { country: "Japan", leagues: [{ id: 1, name: "J1 League" }] },
    { country: "Australia", leagues: [{ id: 2, name: "A-League Men" }] }
  ]);
  assert.deepEqual(leagues, [
    { id: 1, name: "J1 League", country: "Japan" },
    { id: 2, name: "A-League Men", country: "Australia" }
  ]);
  assert.throws(() => normalizeSportApiLeagues([{ country: "Japan", leagues: null }]), /invalid league group/);
});
