// Supabase Edge Function scaffold for live score synchronization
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

  const intervalSeconds = Number(deno.env.get("LIVE_POLL_INTERVAL_SECONDS") || "30");

  return new Response(
    JSON.stringify({
      job: "live-sync",
      intervalSeconds,
      executedAt: new Date().toISOString()
    }),
    { headers: { "Content-Type": "application/json" } }
  );
});