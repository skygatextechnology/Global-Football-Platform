// Supabase Edge Function scaffold for daily fixture synchronization
type DenoRuntime = {
  serve(handler: (request: Request) => Response | Promise<Response>): void;
  env: {
    get(name: string): string | undefined;
  };
};

const deno = (globalThis as typeof globalThis & { Deno: DenoRuntime }).Deno;

deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  const hasProviderKey = Boolean(
    deno.env.get("FOOTBALL_DATA_API_KEY") ||
    deno.env.get("API_FOOTBALL_KEY") ||
    deno.env.get("SPORTMONKS_API_KEY")
  );

  return new Response(
    JSON.stringify({
      job: "daily-sync",
      status: hasProviderKey ? "ready" : "awaiting_provider_secrets",
      executedAt: new Date().toISOString()
    }),
    { headers: { "Content-Type": "application/json" } }
  );
});