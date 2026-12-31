type DenoRuntime = {
  serve(handler: (request: Request) => Response | Promise<Response>): void;
  env: {
    get(name: string): string | undefined;
  };
};

const deno = (globalThis as typeof globalThis & { Deno: DenoRuntime }).Deno;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

  const apiKey = deno.env.get("API_FOOTBALL_KEY");
  if (!apiKey) return json({ error: "API_FOOTBALL_KEY is not configured" }, 503);

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "date";
  const date = url.searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const today = new Date();
  const finishedFrom = new Date(today);
  finishedFrom.setUTCDate(finishedFrom.getUTCDate() - 1);
  const finishedFromDate = finishedFrom.toISOString().slice(0, 10);
  const todayDate = today.toISOString().slice(0, 10);

  let endpoint: string;
  if (mode === "live") {
    endpoint = "https://v3.football.api-sports.io/fixtures?live=all";
  } else if (mode === "countries") {
    endpoint = "https://v3.football.api-sports.io/countries";
  } else if (mode === "leagues") {
    endpoint = "https://v3.football.api-sports.io/leagues";
  } else if (mode === "finished") {
    const responses = await Promise.all(
      [finishedFromDate, todayDate].map(async (dateValue) => {
        const dateResponse = await fetch(
          `https://v3.football.api-sports.io/fixtures?date=${dateValue}`,
          { headers: { "x-apisports-key": apiKey } }
        );
        if (!dateResponse.ok) return [];
        const payload = await dateResponse.json();
        return (payload.response || []).filter((item: any) =>
          ["FT", "AET", "PEN", "AWD", "WO"].includes(item.fixture?.status?.short)
        );
      })
    );
    return json({
      get: "fixtures",
      parameters: { dateFrom: finishedFromDate, dateTo: todayDate, status: "FT" },
      errors: [],
      results: responses.flat().length,
      paging: { current: 1, total: 1 },
      response: responses.flat()
    });
  } else if (mode === "upcoming") {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${date}`;
  } else {
    endpoint = `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}`;
  }

  const response = await fetch(endpoint, {
    headers: { "x-apisports-key": apiKey }
  });

  if (!response.ok) {
    return json({ error: `API-Football HTTP ${response.status}` }, 502);
  }

  const payload = await response.json();
  return json(payload);
});
