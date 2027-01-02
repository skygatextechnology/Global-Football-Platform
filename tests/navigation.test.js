import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("public headers link to the landing page and matches dashboard", async () => {
  const pages = [
    ["index.html", "./"],
    ["matches.html", "./"],
    ["my-teams.html", "./"],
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
    assert.ok(links.some(([, attrs, text]) => attrs.includes(`href="${prefix}account.html"`) && text.trim() === "Account"), `${file} links to the account page`);
    assert.ok(links.some(([, attrs, text]) => attrs.includes(`href="${prefix}SGX%20FOOTBALL%20AI/index.html"`) && text.trim() === "SGX Football AI"), `${file} links to SGX Football AI`);
  }
});

test("homepage header displays the signed-in name and provides sign out", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../assets/js/header-auth.js", import.meta.url), "utf8");
  assert.match(html, /id="headerAccountLink"[^>]*>Account<\/a>/);
  assert.match(html, /id="headerSignOutButton"[^>]*hidden>Log out<\/button>/);
  assert.match(script, /auth\.onAuthStateChange/);
  assert.match(script, /Welcome, \$\{name\}/);
  assert.match(script, /auth\.signOut\(\)/);
});

test("dashboard header displays the signed-in name and provides sign out", async () => {
  const html = await readFile(new URL("../matches.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../assets/js/app.js", import.meta.url), "utf8");
  assert.match(html, /id="headerAccountLink"[^>]*>Account<\/a>/);
  assert.match(html, /id="headerSignOutButton"[^>]*hidden>Log out<\/button>/);
  assert.match(script, /initializeHeaderAuth/);
});

test("the public account page provides Supabase sign-in and registration", async () => {
  const html = await readFile(new URL("../account.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../assets/js/account.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../assets/css/account.css", import.meta.url), "utf8");
  assert.match(html, /id="loginUsername"/);
  assert.match(html, /<label for="loginUsername">Username<\/label>/);
  assert.doesNotMatch(html, /Username or email/);
  assert.match(html, /id="registerForm"/);
  assert.match(html, /id="registerUsername"/);
  assert.match(html, /id="registerCountry"/);
  assert.match(html, /id="registerPasswordConfirm"/);
  assert.match(html, /data-password-targets="loginPassword"/);
  assert.match(html, /Forgot password\?/);
  const loginForm = html.match(/<form id="loginForm"[\s\S]*?<\/form>/)?.[0];
  const registerForm = html.match(/<form id="registerForm"[\s\S]*?<\/form>/)?.[0];
  assert.doesNotMatch(html, /Open SGX Football AI/);
  assert.match(loginForm, /Forgot password\?/);
  assert.doesNotMatch(registerForm, /Open SGX Football AI/);
  assert.match(html, /Cancel and return to dashboard/);
  assert.match(script, /auth\.signUp/);
  assert.match(script, /login-with-username/);
  assert.match(script, /action: "login"/);
  assert.match(script, /action: "reset_password"/);
  assert.match(script, /setSession[\s\S]*if \(!returnToSgx\) \{\s*window\.location\.replace\(new URL\("\.\/matches\.html", window\.location\.href\)\.href\);\s*\}/);
  assert.doesNotMatch(script, /auth\.signInWithPassword|resetPasswordForEmail/);
  assert.match(script, /getSupabaseClient/);
  assert.match(script, /next", "sgx"/);
  assert.match(script, /email_confirmed_at \|\| user\.confirmed_at/);
  assert.match(styles, /\.account-panel \[hidden\]\s*\{\s*display:\s*none\s*!important;/);
});

test("SGX Football AI can return to the main platform and loads its shared Supabase config", async () => {
  const html = await readFile(new URL("../SGX FOOTBALL AI/index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../SGX FOOTBALL AI/assets/js/app.js", import.meta.url), "utf8");
  assert.match(html, /href="\.\.\/matches\.html"[^>]*>← Global Football Platform<\/a>/);
  assert.match(html, /import \{ APP_CONFIG \} from "\.\.\/assets\/js\/config\.js"/);
  assert.match(html, /id="backend-status-text"/);
  assert.match(html, /id="sgx-app-shell" class="sgx-app-shell" hidden/);
  assert.match(html, /mode=register&amp;next=sgx/);
  assert.match(app, /email_confirmed_at \|\| user\.confirmed_at/);
  assert.match(app, /account\.html\?mode=register&next=sgx/);
});

test("confederation dropdowns list countries and retain the all-countries selection", async () => {
  const html = await readFile(new URL("../matches.html", import.meta.url), "utf8");
  const filters = html.match(/<ul class="sidebar-list" id="confederationFilters">([\s\S]*?)<\/ul>/)?.[1];
  assert.ok(filters);
  assert.match(filters, /data-confederation="all" aria-pressed="true"/);
  assert.match(filters, /data-country="Australia" aria-pressed="false"/);
  const pickers = [...filters.matchAll(/<select\b[^>]*data-country-picker="([^"]+)"[^>]*aria-label="[^"]+"/g)]
    .map((match) => match[1]);
  assert.deepEqual(pickers, ["UEFA", "AFC", "CAF", "CONMEBOL", "CONCACAF", "OFC"]);
  assert.match(await readFile(new URL("../assets/js/app.js", import.meta.url), "utf8"), /value="__all__"/);
});

test("standings use worldwide country and league selectors without filtering matches", async () => {
  const html = await readFile(new URL("../matches.html", import.meta.url), "utf8");
  assert.match(html, /<select\b[^>]*id="standingsCountrySelect"/);
  assert.match(html, /<select\b[^>]*id="standingsLeagueSelect"/);
  assert.match(html, /id="standingsDirectoryNote"/);
  assert.doesNotMatch(html, /data-featured-competition=/);
  assert.match(html, /id="standingsTitle"/);
});

test("match details provides a return link to the dashboard", async () => {
  const html = await readFile(new URL("../pages/match/index.html", import.meta.url), "utf8");
  const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0];
  assert.ok(main);
  assert.match(main, /<a\b[^>]*href="\.\.\/\.\.\/matches\.html"[^>]*>[^<]*Back to dashboard<\/a>/);
});
