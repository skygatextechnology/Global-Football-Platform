import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";

test("history dropdowns cascade, keep independent filters, and ignore stale option requests", async () => {
  const originals = {
    document: globalThis.document,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
    fetch: globalThis.fetch,
    consoleError: console.error
  };
  const currentYear = new Date().getFullYear();
  const startYear = Math.floor(currentYear / 10) * 10;
  const previousYear = currentYear > startYear ? currentYear - 1 : currentYear;
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", hidden: false, required: false, listeners: {},
      addEventListener(type, handler) { this.listeners[type] = handler; },
      getAttribute(name) { return name === "data-decade" ? this.decade : null; },
      querySelectorAll(selector) {
        if (id !== "archiveDecades" || selector !== "[data-decade]") return [];
        this.buttons = [...this.innerHTML.matchAll(/data-decade="([^"]+)"/g)].map((match) => ({
          decade: match[1], listeners: {},
          getAttribute() { return this.decade; },
          addEventListener(type, handler) { this.listeners[type] = handler; }
        }));
        return this.buttons;
      }
    });
    return elements.get(id);
  };
  const storage = new Map();
  const attributes = new Map();
  globalThis.document = {
    documentElement: {
      setAttribute(name, value) { attributes.set(name, value); },
      getAttribute(name) { return attributes.get(name); }
    },
    getElementById: element,
    querySelectorAll: () => []
  };
  globalThis.window = { location: { search: "" } };
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
  };
  console.error = () => {};
  const record = (year, country, competition, home, away) => ({
    match_date: year === currentYear ? today : `${year}-05-01`, status: "finished",
    competitions: { name_en: competition, countries: { name_en: country } },
    home_team: { name_en: home }, away_team: { name_en: away },
    match_scores: [{ home_fulltime: 2, away_fulltime: 1 }]
  });
  const releaseSlow = [];
  let delayYear = false;
  let sportApiFails = false;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.startsWith("./assets/locales/")) return Response.json({});
    if (url.includes("team-badges.json")) return Response.json({ countries: {} });
    if (url.includes("global-history/index.json")) return Response.json({ years: [...new Set([previousYear, currentYear])] });
    if (url.includes("openliga-history/index.json")) return Response.json({ years: [] });
    const yearMatch = url.match(/global-history\/(\d{4})\.json\.gz/);
    if (yearMatch) {
      const year = Number(yearMatch[1]);
      const rows = year === currentYear
        ? [record(year, "Spain", "La Liga", "Barcelona", "Real Madrid")]
        : [record(year, "England", "Premier League", "Arsenal", "Chelsea")];
      return new Response(gzipSync(JSON.stringify({ year, records: rows })));
    }
    if (url.includes("sportapi-feed")) {
      const params = new URL(url).searchParams;
      if (delayYear && Number(params.get("start")) === previousYear && previousYear !== currentYear) {
        await new Promise((resolve) => releaseSlow.push(resolve));
      }
      if (sportApiFails) return Response.json({ error: "Provider unavailable" }, { status: 503 });
      return Response.json({ matches: [] });
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  const waitFor = async (predicate) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.fail("Timed out waiting for history page");
  };
  try {
    await import("../assets/js/history-page.js");
    await waitFor(() => element("filterOptionsStatus").textContent.includes("Options are based"));
    const years = element("yearFilter").innerHTML;
    for (let year = startYear; year <= currentYear; year++) {
      assert.match(years, new RegExp(`<option value="${year}">`));
    }
    assert.doesNotMatch(years, new RegExp(`<option value="${currentYear + 1}">`));
    assert.match(element("teamFilter").innerHTML, /Barcelona/);

    if (previousYear !== currentYear) {
      element("yearFilter").value = String(previousYear);
      await element("yearFilter").listeners.change();
      assert.match(element("archiveResults").innerHTML, /Arsenal/);
      assert.doesNotMatch(element("archiveResults").innerHTML, /Barcelona/);

      element("yearFilter").value = String(currentYear);
      await element("yearFilter").listeners.change();
      assert.match(element("archiveResults").innerHTML, /Barcelona/);
      assert.doesNotMatch(element("archiveResults").innerHTML, /Arsenal/);

      element("languageSelect").value = "ar";
      await element("languageSelect").listeners.change({ target: element("languageSelect") });
      assert.match(element("archiveResults").innerHTML, /٢ - ١/);
      assert.match(element("archiveResults").innerHTML, /برشلونة/);
      element("languageSelect").value = "en";
      await element("languageSelect").listeners.change({ target: element("languageSelect") });

      element("yearFilter").value = "";
      await element("yearFilter").listeners.change();
      element("teamFilter").value = "Arsenal";
      element("archiveFilters").listeners.submit({ preventDefault() {} });
      await waitFor(() => element("archiveResults").innerHTML.includes("Arsenal") &&
        !element("archiveResults").innerHTML.includes("Barcelona"));
    }
    element("countryFilter").value = "Spain";
    element("countryFilter").listeners.change();
    assert.match(element("competitionFilter").innerHTML, /La Liga/);
    assert.match(element("teamFilter").innerHTML, /Barcelona/);
    assert.doesNotMatch(element("teamFilter").innerHTML, /Arsenal/);
    element("teamFilter").value = "Barcelona";
    element("countryFilter").value = "";
    element("countryFilter").listeners.change();
    assert.equal(element("teamFilter").value, "");
    assert.match(element("teamFilter").innerHTML, /Barcelona/);
    element("teamFilter").value = "__other__";
    element("teamFilter").listeners.change();
    assert.equal(element("teamCustomLabel").hidden, false);
    assert.equal(element("teamCustom").required, true);
    element("countryFilter").value = "__other__";
    element("countryFilter").listeners.change();
    element("countryCustom").value = "Spain";
    element("teamFilter").value = "Barcelona";
    element("countryCustom").listeners.change();
    assert.equal(element("teamFilter").value, "");
    assert.match(element("teamFilter").innerHTML, /Barcelona/);

    if (previousYear !== currentYear) {
      delayYear = true;
      element("yearFilter").value = String(previousYear);
      const slow = element("yearFilter").listeners.change();
      await waitFor(() => releaseSlow.length === 2);
      element("yearFilter").value = String(currentYear);
      await element("yearFilter").listeners.change();
      assert.match(element("teamFilter").innerHTML, /Barcelona/);
      assert.doesNotMatch(element("teamFilter").innerHTML, /Arsenal/);
      releaseSlow.splice(0).forEach((release) => release());
      await slow;
      assert.match(element("teamFilter").innerHTML, /Barcelona/);
      assert.doesNotMatch(element("teamFilter").innerHTML, /Arsenal/);
    }
    delayYear = false;
    sportApiFails = true;
    await element("yearFilter").listeners.change();
    assert.match(element("filterOptionsStatus").textContent, /Provider unavailable/);
    assert.match(element("teamFilter").innerHTML, /Barcelona/);

    sportApiFails = false;
    element("countryFilter").value = "Spain";
    element("countryFilter").listeners.change();
    element("teamFilter").value = "Barcelona";
    const previousDecade = element("archiveDecades").buttons.find((button) => button.decade.startsWith(`${startYear - 10}–`));
    previousDecade.listeners.click();
    assert.equal(element("yearFilter").value, "");
    assert.equal(element("countryFilter").value, "Spain");
    assert.equal(element("teamFilter").value, "Barcelona");
    await waitFor(() => element("filterOptionsStatus").textContent.includes("Options are based"));
    await waitFor(() => !element("coverageNote").textContent.includes("Loading"));
  } finally {
    console.error = originals.consoleError;
    delete originals.consoleError;
    for (const [name, value] of Object.entries(originals)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  }
});
