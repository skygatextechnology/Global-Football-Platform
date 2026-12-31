import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

test("back-to-top control appears after two screen heights and respects reduced motion", async () => {
  const source = await readFile(new URL("../assets/js/back-to-top.js", import.meta.url), "utf8");
  const events = {};
  const button = {
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { events[name] = callback; }
  };
  const document = {
    documentElement: { lang: "en" },
    body: { appendChild(element) { assert.equal(element, button); } },
    createElement() { return button; }
  };
  let reducedMotion = false;
  let scrollOptions;
  let languageChanged;
  const window = {
    scrollY: 0,
    innerHeight: 800,
    addEventListener(name, callback) { events[name] = callback; },
    matchMedia() { return { matches: reducedMotion }; },
    scrollTo(options) { scrollOptions = options; }
  };
  class MutationObserver {
    constructor(callback) { languageChanged = callback; }
    observe() {}
  }
  runInNewContext(source, { document, window, MutationObserver });

  assert.equal(button.hidden, true);
  window.scrollY = 1600;
  events.scroll();
  assert.equal(button.hidden, true);
  window.scrollY = 1601;
  events.scroll();
  assert.equal(button.hidden, false);
  events.click();
  assert.equal(scrollOptions.top, 0);
  assert.equal(scrollOptions.behavior, "smooth");
  reducedMotion = true;
  events.click();
  assert.equal(scrollOptions.behavior, "auto");
  document.documentElement.lang = "ar";
  languageChanged();
  assert.equal(button.attributes["aria-label"], "العودة إلى الأعلى");
  window.innerHeight = 900;
  events.resize();
  assert.equal(button.hidden, true);
});

test("every page loads the shared back-to-top control", async () => {
  const pages = [
    ["index.html", "./"], ["matches.html", "./"], ["live.html", "./"],
    ["history.html", "./"], ["countries.html", "./"], ["leagues.html", "./"],
    ["admin/index.html", "../"], ["pages/team/index.html", "../../"],
    ["pages/match/index.html", "../../"], ["pages/head-to-head/index.html", "../../"]
  ];
  for (const [file, prefix] of pages) {
    const html = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(html.includes(`href="${prefix}assets/css/back-to-top.css"`), `${file} loads styles`);
    assert.ok(html.includes(`defer src="${prefix}assets/js/back-to-top.js"`), `${file} loads behavior`);
  }
});
