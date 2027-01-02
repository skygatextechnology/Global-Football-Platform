import test from "node:test";
import assert from "node:assert/strict";
import { selectLiveMatches } from "../assets/js/live-service.js";

test("uses alternate live fixtures and excludes demo, finished and scheduled matches", () => {
  const result = selectLiveMatches({
    source: "demo-fallback",
    matches: [{ id: "demo-live", status: "live" }]
  }, [
    { id: "highlightly-live", source: "Highlightly", home: "Home", away: "Away", status: "halftime" },
    { id: "highlightly-finished", source: "Highlightly", home: "Home", away: "Away", status: "finished" },
    { id: "highlightly-upcoming", source: "Highlightly", home: "Home", away: "Away", status: "scheduled" }
  ]);

  assert.deepEqual(result.map((match) => match.id), ["highlightly-live"]);
});

test("keeps verified live fixtures from the primary feed", () => {
  const result = selectLiveMatches({
    source: "SportAPI",
    matches: [
      { id: "sportapi-live", status: "second_half" },
      { id: "sportapi-finished", status: "finished" }
    ]
  });

  assert.deepEqual(result.map((match) => match.id), ["sportapi-live"]);
});
