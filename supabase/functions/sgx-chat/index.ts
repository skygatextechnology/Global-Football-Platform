const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin"
};
const allowedOrigins = new Set([
  "https://skygatextechnology.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500"
]);
const systemPrompt = `You are SGX FOOTBALL AI, the association-football assistant for Global Football Platform.
Answer only about association football: matches, tactics, clubs, national teams, players, coaches, records, and history.
Support English, Arabic, French, and German; answer in the requested language.
Never invent historical records, live scores, or statistics.
For questions about today's or current fixtures, results, scores, or other changing facts, use web search and answer from reliable current sources. If no reliable result is found, say that clearly instead of guessing.
For questions asking the current date or day, use the authoritative date/time context provided with the request.
Use search results as evidence, not as text to repeat. Write an original answer in your own words; never copy or paste source passages. Preserve factual details such as team names, dates, scores, and match status accurately.
Answer the exact question first in clear, natural language. Keep the response concise and organized, and omit unrelated background or generic filler.`;

function jsonResponse(data: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      "Content-Type": "application/json"
    }
  });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) {
    return jsonResponse({ error: "Origin is not allowed." }, 403, null);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders,
        ...(origin ? { "Access-Control-Allow-Origin": origin } : {})
      }
    });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  let body: { action?: string; message?: string; language?: string; timeZone?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }

  if (body.action === "health") {
    return jsonResponse({ status: "ok", openai_configured: Boolean(openAiKey) }, 200, origin);
  }
  if (!openAiKey) {
    return jsonResponse({ error: "OpenAI is not configured for SGX AI Chat." }, 503, origin);
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const language = typeof body.language === "string" ? body.language : "en";
  if (!message || message.length > 3000) {
    return jsonResponse({ error: "Enter a message up to 3,000 characters." }, 400, origin);
  }
  if (!["en", "ar", "fr", "de"].includes(language)) {
    return jsonResponse({ error: "Unsupported response language." }, 400, origin);
  }
  const timeZone = body.timeZone || "UTC";
  if (typeof timeZone !== "string" || timeZone.length > 64) {
    return jsonResponse({ error: "Invalid time zone." }, 400, origin);
  }
  const now = new Date();
  let localDateTime: string;
  try {
    localDateTime = new Intl.DateTimeFormat("en-US", {
      dateStyle: "full",
      timeStyle: "long",
      timeZone
    }).format(now);
  } catch {
    return jsonResponse({ error: "Invalid time zone." }, 400, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = request.headers.get("authorization");
  if (!supabaseUrl || !anonKey || !authorization?.match(/^Bearer\s+\S+$/i)) {
    return jsonResponse({ error: "Sign in with a verified account to use AI Chat." }, 401, origin);
  }

  try {
    const userResponse = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: authorization },
      signal: AbortSignal.timeout(8000)
    });
    if (!userResponse.ok) {
      return jsonResponse({ error: "Sign in to use AI Chat." }, 401, origin);
    }
    const user = await userResponse.json();
    if (!user.email_confirmed_at && !user.confirmed_at) {
      return jsonResponse({ error: "Verify your email address before using AI Chat." }, 403, origin);
    }

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini",
        tools: [{ type: "web_search" }],
        instructions: `${systemPrompt}\nCurrent UTC date/time: ${now.toISOString()}. User's local date/time: ${localDateTime} (${timeZone}).\nTarget language code: ${language}`,
        input: message,
        max_output_tokens: 800,
        store: false
      }),
      signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) {
      console.error("OpenAI Responses API returned HTTP", response.status);
      return jsonResponse({ error: "The AI service could not complete this request." }, 502, origin);
    }

    const result = await response.json();
    const reply = typeof result.output_text === "string"
      ? result.output_text
      : (result.output || [])
        .flatMap((item: { content?: { type?: string; text?: string }[] }) => item.content || [])
        .filter((item: { type?: string }) => item.type === "output_text")
        .map((item: { text?: string }) => item.text || "")
        .join("\n");
    if (!reply) {
      return jsonResponse({ error: "The AI service returned an empty response." }, 502, origin);
    }

    const sources = (result.output || [])
      .flatMap((item: { content?: { annotations?: { type?: string; url?: string; title?: string }[] }[] }) =>
        item.content || []
      )
      .flatMap((part: { annotations?: { type?: string; url?: string; title?: string }[] }) =>
        part.annotations || []
      )
      .filter((annotation: { type?: string; url?: string; title?: string }): annotation is {
        type: string;
        url: string;
        title?: string;
      } => annotation.type === "url_citation" && typeof annotation.url === "string" &&
        annotation.url.startsWith("https://"))
      .map((annotation: { url: string; title?: string }) => ({
        url: annotation.url,
        title: annotation.title || annotation.url
      }))
      .filter((source: { url: string }, index: number, all: { url: string }[]) =>
        all.findIndex((candidate) => candidate.url === source.url) === index
      )
      .slice(0, 5);

    return jsonResponse({ reply, sources, language, timestamp: new Date().toISOString() }, 200, origin);
  } catch (error) {
    console.error("SGX AI Chat request failed:", error instanceof Error ? error.message : "unknown error");
    return jsonResponse({ error: "AI Chat is temporarily unavailable." }, 502, origin);
  }
});
