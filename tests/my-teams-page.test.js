import test from "node:test";
import assert from "node:assert/strict";
import { APP_CONFIG } from "../assets/js/config.js";

test("searches, saves, displays and removes a favorite team", async () => {
  const originals = {
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    fetch: globalThis.fetch,
    setInterval: globalThis.setInterval,
    supabaseAnonKey: APP_CONFIG.supabaseAnonKey
  };
  const values = new Map();
  const elements = new Map();
  let barcelonaSearchAvailable = false;
  let barcelonaCountry = "England";
  let fallbackProfileBlocked = false;
  let releaseDirectory;
  let directoryRequested = false;
  const directoryData = new Promise((resolve) => { releaseDirectory = resolve; });
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", hidden: false, disabled: false, listeners: {},
      addEventListener(type, handler) { this.listeners[type] = handler; },
      querySelector: () => null
    });
    return elements.get(id);
  };
  const attributes = new Map();
  globalThis.document = {
    documentElement: {
      lang: "en",
      setAttribute(name, value) { attributes.set(name, value); if (name === "lang") this.lang = value; },
      getAttribute(name) { return attributes.get(name); }
    },
    getElementById: element,
    querySelectorAll: () => [],
    addEventListener: () => {},
    hidden: false
  };
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  globalThis.setInterval = () => 1;
  const now = Date.now();
  const match = (id, offset, status) => ({
    id, home: "Arsenal", away: "Sample opponent", home_slug: "arsenal",
    away_slug: "sample-opponent", home_score: "1", away_score: "0", status,
    time: new Date(now + offset).toISOString(), country: "England", competition: "English Premier League"
  });
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.startsWith("./assets/locales/")) return { ok: true, json: async () => ({}) };
    if (url.includes("team-directory.json")) {
      directoryRequested = true;
      return { ok: true, json: async () => directoryData };
    }
    const requestUrl = new URL(url, "https://global-football.test");
    if (requestUrl.pathname === "/functions/v1/provider-data-feed" &&
        requestUrl.searchParams.get("provider") === "sportscore" &&
        requestUrl.searchParams.get("resource") === "search") return { ok: true, json: async () => {
      const name = requestUrl.searchParams.get("q");
      if (name === "Barcelona") {
        if (!barcelonaSearchAvailable) throw new Error("Provider HTTP 403");
        return { teams: [{ name: "Barcelona", slug: "barcelona", country: "Spain", logo: "" }] };
      }
      if (name === "Al Ahly SC") return { teams: [
        { name: "Al-Ahly", slug: "al-ahly", country: null, logo: "" },
        { name: "Al Ahly FC", slug: "al-ahly-fc", country: null, logo: "" }
      ] };
      if (name === "Fallback FC") return { teams: [
        { name: "Fallback FC", slug: "fallback-fc", country: "England", logo: "" }
      ] };
      return { teams: [{
        name, slug: name.toLowerCase().replace(/\s+/g, "-"),
        country: name === "Barcelona" ? "" : "England", logo: ""
      }] };
    } };
    if (requestUrl.pathname === "/functions/v1/provider-data-feed" &&
        requestUrl.searchParams.get("provider") === "sportscore" &&
        requestUrl.searchParams.get("resource") === "team") {
      const slug = requestUrl.searchParams.get("slug");
      if (slug === "fallback-fc" && fallbackProfileBlocked) {
        return { ok: false, status: 403, json: async () => ({ error: "Provider HTTP 403" }) };
      }
      return { ok: true, json: async () => {
      const name = ({
        arsenal: "Arsenal",
        "manchester-city": "Manchester City",
        barcelona: "Barcelona",
        "al-ahly": "Al-Ahly",
        "fallback-fc": "Fallback FC",
        "al-ahly-fc": "Al Ahly FC"
      })[slug];
      return {
        team: {
          name,
          slug,
          country: slug === "al-ahly" ? "Jordan" :
            slug === "barcelona" ? barcelonaCountry :
              slug === "al-ahly-fc" ? "Egypt" : "England"
        },
        matches: [match("past1", -86400000, "finished"), match("future1", 86400000, "upcoming")]
          .map((teamMatch) => ({ ...teamMatch, home: name, home_slug: slug })),
        squad: [{ name: "Example Player", position: "Forward" }]
      };
    } };
    }
    if (requestUrl.pathname === "/functions/v1/highlightly-feed") return { ok: true, json: async () => ({
      matches: [
        {
          id: "highlightly-live-fallback", country: "England", competition: "Example League",
          home: "Fallback FC", away: "Live Opponent", status: "halftime",
          kickoffAt: new Date(now - 20 * 60 * 1000).toISOString(), homeScore: 1, awayScore: 0,
          homeLogo: "", awayLogo: "", minute: "45'"
        },
        {
          id: "highlightly-finished-fallback", country: "England", competition: "Example League",
          home: "Fallback FC", away: "Finished Opponent", status: "finished",
          kickoffAt: new Date(now - 24 * 60 * 60 * 1000).toISOString(), homeScore: 2, awayScore: 1,
          homeLogo: "", awayLogo: "", minute: ""
        },
        {
          id: "highlightly-upcoming-fallback", country: "England", competition: "Example League",
          home: "Fallback FC", away: "Upcoming Opponent", status: "scheduled",
          kickoffAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(), homeScore: null, awayScore: null,
          homeLogo: "", awayLogo: "", minute: ""
        }
      ],
      warnings: [],
      truncated: false
    }) };
    if (requestUrl.pathname === "/functions/v1/provider-data-feed" &&
        requestUrl.searchParams.get("provider") === "openligadb") return { ok: true, json: async () =>
      [{ teamName: "Arsenal", matches: 10, points: 20 }] };
    if (requestUrl.pathname === "/functions/v1/sportapi-feed") return { ok: true, json: async () => ({
      matches: [{
        id: "history-arsenal-everton",
        matchDate: new Date().toISOString().slice(0, 10),
        status: "finished",
        country: "England",
        competition: "Example League",
        home: "Arsenal",
        away: "Everton",
        homeScore: 2,
        awayScore: 1
      }],
      truncated: false
    }) };
    if (url.includes("global-history/index.json") || url.includes("openliga-history/index.json")) {
      return { ok: true, json: async () => ({ years: [] }) };
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  try {
    const pageReady = import("../assets/js/my-teams-page.js");
    for (let attempt = 0; attempt < 50 && !directoryRequested; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(directoryRequested, true);
    assert.equal(element("teamCountry").disabled, true);
    releaseDirectory({ countries: {
      England: [
        { names: ["Arsenal"], logo: "" },
        { names: ["Manchester City"], logo: "" },
        { names: ["Fallback FC"], logo: "" }
      ],
      Spain: [{ names: ["Barcelona"], logo: "" }],
      Egypt: [{ names: ["Al Ahly SC"], logo: "" }]
    } });
    await pageReady;
    for (let attempt = 0; attempt < 50 && !element("teamSearchForm").listeners.submit; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(element("teamCountry").disabled, false);
    assert.match(element("teamCountry").innerHTML, /England/);
    element("teamCountry").value = "Spain";
    element("teamCountry").listeners.change();
    assert.equal(element("teamClub").disabled, false);
    element("teamClub").value = "Barcelona";
    element("teamClub").listeners.change();
    assert.equal(element("addClubButton").disabled, false);
    await element("teamSearchForm").listeners.submit({ preventDefault() {} });
    assert.match(element("searchStatus").textContent, /saved in this browser/i);
    const locallySaved = JSON.parse(values.get("gfp_favorite_teams"))[0];
    assert.equal(locallySaved.name, "Barcelona");
    assert.equal(locallySaved.country, "Spain");
    assert.match(locallySaved.slug, /^local-/);
    assert.match(element("teamContent").innerHTML, /Historical matches/);
    barcelonaSearchAvailable = true;
    barcelonaCountry = "Spain";
    element("favoriteTeams").listeners.click({
      target: { closest: () => ({ dataset: { select: locallySaved.slug } }) }
    });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Sample opponent"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(element("teamContent").innerHTML, /Barcelona/);
    assert.match(element("teamContent").innerHTML, /Finished matches/);
    assert.match(element("teamContent").innerHTML, /Upcoming/);
    assert.match(element("teamContent").innerHTML, /Sample opponent/);
    element("teamContent").listeners.click({
      target: { closest: (selector) => selector === "#removeTeam" ? {} : null }
    });
    assert.deepEqual(JSON.parse(values.get("gfp_favorite_teams") || "[]"), []);
    element("teamCountry").value = "England";
    element("teamCountry").listeners.change();
    assert.match(element("teamClub").innerHTML, /Arsenal/);
    assert.match(element("teamClub").innerHTML, /Manchester City/);
    element("teamClub").value = "Arsenal";
    await element("teamSearchForm").listeners.submit({ preventDefault() {} });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Example Player"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(JSON.parse(values.get("gfp_favorite_teams"))[0].slug, "arsenal");
    assert.equal(JSON.parse(values.get("gfp_favorite_teams"))[0].country, "England");
    assert.match(element("teamContent").innerHTML, /Sample opponent/);
    assert.match(element("teamContent").innerHTML, /Live matches/);
    assert.match(element("teamContent").innerHTML, /Finished matches/);
    assert.match(element("teamContent").innerHTML, /Example Player/);
    assert.match(element("teamContent").innerHTML, /Premier League standing/);
    element("teamClub").value = "Manchester City";
    await element("teamSearchForm").listeners.submit({ preventDefault() {} });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Manchester City"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(JSON.parse(values.get("gfp_favorite_teams")).map((team) => team.slug), ["arsenal", "manchester-city"]);
    assert.match(element("favoriteTeams").innerHTML, /Arsenal/);
    assert.match(element("favoriteTeams").innerHTML, /Manchester City/);
    element("teamCountry").value = "Egypt";
    element("teamCountry").listeners.change();
    assert.match(element("teamClub").innerHTML, /Al Ahly SC/);
    element("teamClub").value = "Al Ahly SC";
    await element("teamSearchForm").listeners.submit({ preventDefault() {} });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Al Ahly FC"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(JSON.parse(values.get("gfp_favorite_teams")).map((team) => team.slug),
      ["arsenal", "manchester-city", "al-ahly-fc"]);
    element("teamContent").listeners.click({ target: { closest: () => ({}) } });
    assert.deepEqual(JSON.parse(values.get("gfp_favorite_teams")).map((team) => team.slug), ["arsenal", "manchester-city"]);
    element("favoriteTeams").listeners.click({
      target: { closest: () => ({ dataset: { select: "arsenal" } }) }
    });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Example Player"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(element("teamContent").innerHTML, /Arsenal/);
    element("languageSelect").value = "ar";
    await element("languageSelect").listeners.change();
    assert.match(element("favoriteTeams").innerHTML, /أرسنال/);
    assert.match(element("teamContent").innerHTML, /أرسنال/);
    assert.match(element("teamContent").innerHTML, /١ - ٠/);
    element("teamCountry").value = "Egypt";
    element("teamCountry").listeners.change();
    assert.match(element("teamClub").innerHTML, /الأهلي/);
    APP_CONFIG.supabaseAnonKey = "";
    element("teamContent").listeners.submit({
      preventDefault() {},
      target: { id: "teamHistoryForm" }
    });
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("Everton"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(element("teamContent").innerHTML, /history-arsenal-everton/);
    assert.match(element("teamContent").innerHTML, /Historical matches/);
    assert.match(element("teamContent").innerHTML, /Showing ١ archived matches for [٠-٩]{4}–[٠-٩]{4}/);
    fallbackProfileBlocked = true;
    element("teamCountry").value = "England";
    element("teamCountry").listeners.change();
    element("teamClub").value = "Fallback FC";
    await element("teamSearchForm").listeners.submit({ preventDefault() {} });
    const fallbackFavorite = JSON.parse(values.get("gfp_favorite_teams"))
      .find((team) => team.name === "Fallback FC");
    assert.match(fallbackFavorite.slug, /^local-/);
    for (let attempt = 0; attempt < 100 && !element("teamContent").innerHTML.includes("id=highlightly-upcoming-fallback"); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.match(element("teamContent").innerHTML, /Live matches/);
    assert.match(element("teamContent").innerHTML, /id=highlightly-live-fallback/);
    assert.match(element("teamContent").innerHTML, /id=highlightly-finished-fallback/);
    assert.match(element("teamContent").innerHTML, /id=highlightly-upcoming-fallback/);
    assert.match(element("teamContent").innerHTML, /Showing available team matches from Highlightly/);
  } finally {
    APP_CONFIG.supabaseAnonKey = originals.supabaseAnonKey;
    for (const [name, value] of Object.entries(originals)) {
      if (name === "supabaseAnonKey") continue;
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  }
});
