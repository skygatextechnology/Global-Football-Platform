import { normalizeSportApiLeagues, normalizeSportApiMatches } from "./normalize.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS"
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const sportApiKey = Deno.env.get("SPORTAPI_API_KEY");

async function database(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("apikey", serviceKey!);
  headers.set("Authorization", `Bearer ${serviceKey}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, { ...init, headers });
  if (!response.ok) throw new Error(`SportAPI cache database HTTP ${response.status}`);
  return response.json();
}

async function rpc(name: string, args: Record<string, unknown>) {
  return database(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
}

async function loadLeagues() {
  const [claim] = await rpc("claim_sportapi_leagues", {});
  if (!claim) throw new Error("SportAPI league cache claim failed");
  if (claim.action !== "fetch") {
    const stale = claim.updated_at && Date.now() - Date.parse(claim.updated_at) > 24 * 60 * 60 * 1000;
    return {
      leagues: claim.leagues,
      warning: claim.action === "budget"
        ? "SportAPI request budget reached; the league list may be delayed."
        : !claim.updated_at ? "SportAPI league list is not available yet."
          : stale ? "The SportAPI league list may be delayed." : ""
    };
  }
  try {
    if (!sportApiKey) throw new Error("SPORTAPI_API_KEY is not configured");
    const response = await fetch("https://sportapi.ai/api/leagues", {
      headers: { "X-Api-Key": sportApiKey! }
    });
    if (!response.ok) throw new Error(`SportAPI leagues HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.success !== true) throw new Error("SportAPI rejected the league request");
    const leagues = normalizeSportApiLeagues(payload.data);
    if (!leagues.length) throw new Error("SportAPI returned an empty league list");
    const saved = await rpc("finish_sportapi_leagues", {
      p_token: claim.token, p_leagues: leagues, p_success: true
    });
    if (!saved) throw new Error("SportAPI league cache lease expired");
    return { leagues, warning: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "SportAPI league request failed";
    await rpc("finish_sportapi_leagues", { p_token: claim.token, p_leagues: [], p_success: false });
    console.error(message);
    return { leagues: claim.leagues, warning: message };
  }
}

async function loadDay(date: string) {
  const [claim] = await rpc("claim_sportapi_day", { p_date: date });
  if (!claim) throw new Error(`SportAPI cache claim failed for ${date}`);
  if (claim.action !== "fetch") {
    const maxAge = date === new Date().toISOString().slice(0, 10)
      ? 11 * 60 * 1000 : 25 * 60 * 60 * 1000;
    const stale = claim.updated_at && Date.now() - Date.parse(claim.updated_at) > maxAge;
    return {
      matches: claim.matches,
      warning: claim.action === "budget"
        ? `SportAPI request budget reached for ${date}; cached results may be delayed.`
        : !claim.updated_at ? `SportAPI results for ${date} are not available yet.`
          : stale ? `SportAPI cached results for ${date} are delayed.` : ""
    };
  }

  try {
    if (!sportApiKey) throw new Error("SPORTAPI_API_KEY is not configured");
    const response = await fetch(`https://sportapi.ai/api/fixtures/date/${date}`, {
      headers: { "X-Api-Key": sportApiKey! }
    });
    if (!response.ok) throw new Error(`SportAPI HTTP ${response.status} for ${date}`);
    const payload = await response.json();
    if (payload.success !== true) throw new Error(`SportAPI rejected ${date}`);
    const matches = normalizeSportApiMatches(payload.data);
    const saved = await rpc("finish_sportapi_day", {
      p_date: date, p_token: claim.token, p_matches: matches, p_success: true
    });
    if (!saved) throw new Error(`SportAPI cache lease expired for ${date}`);
    return { matches, warning: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "SportAPI request failed";
    await rpc("finish_sportapi_day", {
      p_date: date, p_token: claim.token, p_matches: [], p_success: false
    });
    console.error(message);
    return { matches: claim.matches, warning: message };
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "SportAPI database configuration is incomplete" }, 503);
  }

  const params = new URL(request.url).searchParams;
  if (params.get("mode") === "leagues") {
    try {
      const result = await loadLeagues();
      if (result.warning && result.leagues.length === 0) return json({ error: result.warning }, 503);
      return json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "SportAPI league cache failed";
      console.error(message);
      return json({ error: message }, 502);
    }
  }
  const today = new Date();
  const todayDate = today.toISOString().slice(0, 10);
  if (params.get("mode") === "history") {
    const start = Number(params.get("start"));
    const end = Number(params.get("end"));
    const currentYear = today.getUTCFullYear();
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1960 ||
      end > currentYear || end < start || end - start > 9) {
      return json({ error: "Invalid history year range" }, 400);
    }
    const country = (params.get("country") || "").trim();
    const competition = (params.get("competition") || "").trim();
    const team = (params.get("team") || "").trim();
    if ([country, competition, team].some((value) => value.length > 100)) {
      return json({ error: "History filters are too long" }, 400);
    }
    try {
      const matches = [];
      for (let offset = 0; ; offset += 1000) {
        const page = await rpc("sportapi_history", {
          p_start: `${start}-01-01`, p_end: `${end}-12-31`,
          p_country: country, p_competition: competition, p_team: team,
          p_offset: offset
        });
        if (!Array.isArray(page)) throw new Error("SportAPI archive returned invalid data");
        matches.push(...page);
        if (page.length < 1000) break;
      }
      return json({ matches, truncated: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : "SportAPI archive failed";
      console.error(message);
      return json({ error: message }, 502);
    }
  }
  const oldest = new Date(today);
  oldest.setUTCDate(oldest.getUTCDate() - 10);
  const oldestDate = oldest.toISOString().slice(0, 10);
  const date = params.get("date");
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < oldestDate || date > todayDate)) {
    return json({ error: `Date must be between ${oldestDate} and ${todayDate}` }, 400);
  }
  const dates = date ? [date] : Array.from({ length: 11 }, (_, i) => {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - i);
    return day.toISOString().slice(0, 10);
  });

  try {
    const results = await Promise.all(dates.map(loadDay));
    const warnings = results.map((result) => result.warning).filter(Boolean);
    const matches = results.flatMap((result) => result.matches);
    if (warnings.length && matches.length === 0) return json({ error: warnings.join("; ") }, 503);
    return json({ matches, warnings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SportAPI cache failed";
    console.error(message);
    return json({ error: message }, 502);
  }
});
