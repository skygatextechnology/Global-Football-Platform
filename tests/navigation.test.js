import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("public headers link to the landing page and matches dashboard", async () => {
  const pages = [
    ["index.html", "./"],
    ["matches.html", "./"],
    ["live.html", "./"],
    ["history.html", "./"],
    ["countries.html", "./"],
    ["leagues.html", "./"],
    ["pages/team/index.html", "../../"],
    ["pages/match/index.html", "../../"],
    ["pages/head-to-head/index.html", "../../"]
  ];
  for (const [file, prefix] of pages) {
    const html = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    const header = html.match(/<header\b[\s\S]*?<\/header>/)?.[0];
    assert.ok(header, `${file} has a header`);
    const links = [...header.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)];
    assert.ok(links.some(([, attrs, text]) => attrs.includes(`href="${prefix}index.html"`) && text.trim() === "Home"), `${file} has a Home link`);
    assert.ok(links.some(([, attrs, text]) => attrs.includes(`href="${prefix}matches.html"`) && text.trim() === "Dashboard"), `${file} has a Dashboard link`);
  }
});
