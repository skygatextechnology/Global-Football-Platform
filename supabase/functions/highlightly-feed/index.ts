import { normalizeHighlightlyMatches } from "./normalize.js";

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Vary": "Origin"
};
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const highlightlyKey = Deno.env.get("HIGHLIGHTLY_API_KEY");
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 100;
const MAX_PAGES = 2;

type Match = ReturnType<typeof normalizeHighlightlyMatches>["matches"][number];
type Claim = {
  action: string;
  token: string | null;
  matches: Match[];
  updated_at: string | null;
  truncated: boolean;
  last_error: string | null;
};
type DayResult = { matches: Match[]; warning: string; truncated: boolean; available: boolean };
type Payload = {
  data: unknown;
  pagination?: { totalCount?: number; offset?: number; limit?: number };
  plan?: { message?: string };
};

function isAllowedOrigin(origin: string | null) {
  if (origin === "https://skygatextechnology.github.io") return true;
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return url.origin === origin && url.protocol === "http:" &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

function json(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), {
    status, headers: {
      ...cors, ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      "Content-Type": "application/json", "Cache-Control": "no-store"
    }
  });
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: serviceKey!,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args)
  });
  if (!response.ok) throw new Error(`Highlightly cache database HTTP ${response.status}`);
  return await response.json() as T;
}

async function blockRequests(until: Date) {
  await rpc("block_highlightly_requests", { p_until: until.toISOString() });
}

function nextUtcDay() {
  const date = new Date();
  date.setUTCHours(24, 0, 0, 0);
  return date;
}

async function fetchPage(date: string, offset: number, token: string): Promise<Payload | null> {
  if (!highlightlyKey) throw new Error("HIGHLIGHTLY_API_KEY is not configured");
  const reserved = await rpc<boolean>("reserve_highlightly_request", { p_date: date, p_token: token });
  if (!reserved) return null;
  const url = new URL("https://soccer.highlightly.net/matches");
  url.search = new URLSearchParams({ date, timezone: "Etc/UTC", limit: String(PAGE_SIZE), offset: String(offset) }).toString();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "x-rapidapi-key": highlightlyKey! },
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new Error("Highlightly request failed or timed out");
  }
  if (response.status === 401 || response.status === 403) {
    await blockRequests(new Date(Date.now() + 60 * 60 * 1000));
    throw new Error(`Highlightly authentication failed (HTTP ${response.status})`);
  }
  if (response.status === 429) {
    await blockRequests(nextUtcDay());
    throw new Error("Highlightly quota or rate limit reached");
  }
  if (!response.ok) throw new Error(`Highlightly HTTP ${response.status}`);
  const remaining = response.headers.get("x-ratelimit-requests-remaining");
  if (remaining !== null && /^\d+$/.test(remaining) && Number(remaining) <= 3) {
    await blockRequests(nextUtcDay());
  }
  return await response.json() as Payload;
}

async function finish(date: string, token: string, matches: Match[], truncated: boolean, success: boolean, error: string) {
  const saved = await rpc<boolean>("finish_highlightly_day", {
    p_date: date, p_token: token, p_matches: matches, p_truncated: truncated,
    p_success: success, p_error: error
  });
  if (!saved) throw new Error(`Highlightly cache lease expired for ${date}`);
}

async function loadDay(date: string): Promise<DayResult> {
  const claims = await rpc<Claim[]>("claim_highlightly_day", { p_date: date });
  const claim = Array.isArray(claims) ? claims[0] : null;
  if (!claim || !Array.isArray(claim.matches)) throw new Error(`Highlightly cache claim failed for ${date}`);
  if (claim.action === "cached") {
    const today = new Date().toISOString().slice(0, 10);
    const maxAge = date === today ? 65 * 60 * 1000 : 25 * 60 * 60 * 1000;
    const stale = claim.updated_at && Date.now() - Date.parse(claim.updated_at) > maxAge;
    const warning = claim.last_error || (!claim.updated_at ? "Highlightly data is not available yet." :
      stale ? "Highlightly data is delayed." : "");
    return { matches: claim.matches, warning, truncated: claim.truncated, available: Boolean(claim.updated_at) };
  }
  if (claim.action !== "fetch" || !claim.token) throw new Error(`Highlightly cache claim is invalid for ${date}`);

  const matches: Match[] = [];
  let offset = 0;
  let truncated = false;
  let warning = "";
  try {
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const payload = await fetchPage(date, offset, claim.token);
      if (!payload) {
        warning = "Highlightly request budget or quota reached.";
        if (!matches.length) throw new Error(warning);
        truncated = true;
        break;
      }
      const total = payload.pagination?.totalCount;
      const responseOffset = payload.pagination?.offset;
      const limit = payload.pagination?.limit;
      if (!Array.isArray(payload.data) || !Number.isSafeInteger(total) || total! < 0 ||
          responseOffset !== offset || !Number.isSafeInteger(limit) || limit! < 1 || limit! > PAGE_SIZE ||
          payload.data.length > limit! || offset + payload.data.length > total!) {
        throw new Error("Highlightly returned invalid pagination");
      }
      const normalized = normalizeHighlightlyMatches(payload.data);
      const dated = normalized.matches.filter((match: Match) => match.matchDate === date);
      if (normalized.invalid || dated.length !== normalized.matches.length) {
        warning = "Some Highlightly records were invalid.";
      }
      if (/hidden|restrict/i.test(payload.plan?.message || "")) {
        warning = "Highlightly plan coverage may be restricted.";
      }
      matches.push(...dated);
      offset += payload.data.length;
      if (offset >= total!) break;
      if (payload.data.length < limit! || page === MAX_PAGES - 1) {
        truncated = true;
        break;
      }
    }
    await finish(date, claim.token, matches, truncated, true, warning);
    return { matches, warning, truncated, available: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Highlightly request failed";
    console.error(`Highlightly ${date}: ${message}`);
    await finish(date, claim.token, [], false, false, message);
    return { matches: claim.matches, warning: message, truncated: claim.truncated, available: Boolean(claim.updated_at) };
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) return json({ error: "Origin is not allowed" }, 403);
  const respond = (data: unknown, status = 200) => json(data, status, origin);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Origin": origin! } });
  }
  if (request.method !== "GET") return respond({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceKey) {
    return respond({ error: "Highlightly database configuration is incomplete" }, 503);
  }

  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - 10 * DAY_MS).toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 7 * DAY_MS).toISOString().slice(0, 10);
  const date = new URL(request.url).searchParams.get("date");
  const parsedDate = date === null ? NaN : Date.parse(`${date}T00:00:00Z`);
  if (date !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date > end ||
      !Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== date)) {
    return respond({ error: `Date must be between ${start} and ${end}` }, 400);
  }
  const dates = date !== null ? [date] : [
    today,
    ...Array.from({ length: 10 }, (_, index) => new Date(now.getTime() - (index + 1) * DAY_MS).toISOString().slice(0, 10)),
    ...Array.from({ length: 7 }, (_, index) => new Date(now.getTime() + (index + 1) * DAY_MS).toISOString().slice(0, 10))
  ];

  try {
    const results: DayResult[] = [];
    let next = 0;
    async function worker() {
      while (next < dates.length) {
        const index = next++;
        results[index] = await loadDay(dates[index]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(2, dates.length) }, worker));
    const warnings = results.flatMap((result, index) => result.warning ? [`${dates[index]}: ${result.warning}`] : []);
    const matches = results.flatMap((result) => result.matches);
    const available = results.some((result) => result.available);
    if (!available) return respond({ error: "Highlightly data is unavailable.", warnings }, 503);
    return respond({ matches, warnings, truncated: results.some((result) => result.truncated) });
  } catch (error) {
    console.error("Highlightly cache failed:", error instanceof Error ? error.message : "unknown error");
    return respond({ error: "Highlightly cache is unavailable." }, 502);
  }
});
