const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin"
};
const allowedOrigins = new Set([
  "https://skygatextechnology.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500"
]);

type RequestBody = {
  action?: string;
  username?: string;
  password?: string;
  redirectTo?: string;
};
type ProfileRow = { id: string };
type AuthUser = { email?: string | null };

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

function isAllowedOrigin(origin: string) {
  if (allowedOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  } catch {
    return false;
  }
}

function getAllowedResetRedirect(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return isAllowedOrigin(url.origin) && url.pathname.endsWith("/account.html") ? url : null;
  } catch {
    return null;
  }
}

async function lookupUserId(baseUrl: string, serviceKey: string, username: string) {
  const url = new URL(`${baseUrl}/rest/v1/profiles`);
  url.searchParams.set("select", "id");
  url.searchParams.set("username", `eq.${username}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`
    },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`Profile lookup failed (HTTP ${response.status})`);
  const rows = await response.json() as ProfileRow[];
  return rows[0]?.id || null;
}

async function lookupUserEmail(baseUrl: string, serviceKey: string, userId: string) {
  const response = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`
    },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(`Auth user lookup failed (HTTP ${response.status})`);
  const user = await response.json() as AuthUser;
  return user.email || null;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin)) {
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

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return jsonResponse({ error: "Authentication service is not configured." }, 503, origin);
  }

  let body: RequestBody;
  try {
    body = await request.json() as RequestBody;
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const action = body.action || "login";
  if (!/^[a-z0-9._-]{3,32}$/.test(username) || !["login", "reset_password"].includes(action)) {
    return jsonResponse({ error: "Enter a valid username." }, 400, origin);
  }
  if (action === "login" && (typeof body.password !== "string" || body.password.length < 1)) {
    return jsonResponse({ error: "Enter your password." }, 400, origin);
  }
  try {
    const userId = await lookupUserId(supabaseUrl, serviceKey, username);
    if (!userId) {
      return action === "login"
        ? jsonResponse({ error: "Invalid username or password." }, 401, origin)
        : jsonResponse({ message: "If an account matches, password reset instructions will be emailed." }, 200, origin);
    }
    const email = await lookupUserEmail(supabaseUrl, serviceKey, userId);
    if (!email) {
      return action === "login"
        ? jsonResponse({ error: "Invalid username or password." }, 401, origin)
        : jsonResponse({ message: "If an account matches, password reset instructions will be emailed." }, 200, origin);
    }

    if (action === "reset_password") {
      const redirectTo = getAllowedResetRedirect(body.redirectTo);
      if (!redirectTo) {
        return jsonResponse({ error: "Password reset redirect is not allowed." }, 400, origin);
      }
      const resetUrl = new URL(`${supabaseUrl}/auth/v1/recover`);
      resetUrl.searchParams.set("redirect_to", redirectTo.href);
      const response = await fetch(resetUrl, {
        method: "POST",
        headers: { apikey: anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`Password recovery failed (HTTP ${response.status})`);
      return jsonResponse({ message: "If an account matches, password reset instructions will be emailed." }, 200, origin);
    }

    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: body.password }),
      signal: AbortSignal.timeout(10000)
    });
    if (response.status === 400 || response.status === 401) {
      return jsonResponse({ error: "Invalid username or password." }, 401, origin);
    }
    if (!response.ok) throw new Error(`Password sign-in failed (HTTP ${response.status})`);
    return jsonResponse(await response.json(), 200, origin);
  } catch (error) {
    console.error("Username authentication failed:", error instanceof Error ? error.message : "unknown error");
    return jsonResponse({ error: "Authentication service is temporarily unavailable." }, 502, origin);
  }
});
