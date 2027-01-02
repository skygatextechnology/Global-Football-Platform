const corsHeaders = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const allowedOrigins = new Set([
  "https://skygatextechnology.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
]);

type FanRoom = {
  slug: string;
  club_name: string;
  league: string;
};

function jsonResponse(data: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      "Content-Type": "application/json",
    },
  });
}

function isValidSlug(value: unknown): value is string {
  return typeof value === "string" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 100;
}

function getSupabaseConfig() {
  const url = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return url && anonKey && serviceKey ? { url, anonKey, serviceKey } : null;
}

async function getVerifiedUser(
  request: Request,
  config: NonNullable<ReturnType<typeof getSupabaseConfig>>,
) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.match(/^Bearer\s+\S+$/i)) return null;

  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.anonKey, Authorization: authorization },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user.email_confirmed_at || user.confirmed_at ? user : null;
}

async function databaseRequest(
  config: NonNullable<ReturnType<typeof getSupabaseConfig>>,
  path: string,
  init: RequestInit = {},
) {
  const headers = new Headers(init.headers);
  headers.set("apikey", config.serviceKey);
  headers.set("Authorization", `Bearer ${config.serviceKey}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error(
      "SGX fan rooms database request failed with HTTP",
      response.status,
    );
    throw new Error(
      "Fan rooms are unavailable. Confirm the Supabase fan rooms migration is applied.",
    );
  }
  return response.status === 204 ? [] : response.json();
}

async function findRoom(
  config: NonNullable<ReturnType<typeof getSupabaseConfig>>,
  slug: string,
) {
  const query = new URLSearchParams({
    select: "slug,club_name,league",
    slug: `eq.${slug}`,
    limit: "1",
  });
  const rows = await databaseRequest(config, `ai_fan_rooms?${query}`);
  return rows[0] as FanRoom | undefined;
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
        ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
      },
    });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  const config = getSupabaseConfig();
  if (!config) {
    return jsonResponse(
      { error: "Supabase is not configured for SGX fan rooms." },
      503,
      origin,
    );
  }

  let body: Record<string, unknown>;
  try {
    const value = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return jsonResponse({ error: "Invalid request body." }, 400, origin);
    }
    body = value;
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, origin);
  }

  try {
    if (body.action === "list_rooms") {
      const rooms = await databaseRequest(
        config,
        "ai_fan_rooms?select=slug,club_name,league&order=club_name.asc",
      );
      return jsonResponse({ rooms }, 200, origin);
    }

    if (body.action === "list_messages") {
      if (!isValidSlug(body.room_slug)) {
        return jsonResponse(
          { error: "Choose a valid club room." },
          400,
          origin,
        );
      }
      const query = new URLSearchParams({
        select: "id,room_slug,user_id,sender_name,message,created_at",
        room_slug: `eq.${body.room_slug}`,
        order: "created_at.desc",
        limit: "50",
      });
      const messages = await databaseRequest(
        config,
        `ai_fan_messages?${query}`,
      );
      return jsonResponse({ messages: messages.reverse() }, 200, origin);
    }

    if (body.action === "ensure_room") {
      if (
        !isValidSlug(body.room_slug) ||
        typeof body.club_name !== "string" || !body.club_name.trim() ||
        body.club_name.length > 200 ||
        typeof body.league !== "string" || body.league.length > 120
      ) {
        return jsonResponse(
          { error: "Enter a valid favorite team." },
          400,
          origin,
        );
      }
      const user = await getVerifiedUser(request, config);
      if (!user) {
        return jsonResponse(
          { error: "Verify your email address before opening a fan room." },
          403,
          origin,
        );
      }

      let room = await findRoom(config, body.room_slug);
      if (!room) {
        const inserted = await databaseRequest(
          config,
          "ai_fan_rooms?on_conflict=slug",
          {
            method: "POST",
            headers: {
              Prefer: "resolution=ignore-duplicates,return=representation",
            },
            body: JSON.stringify({
              slug: body.room_slug,
              club_name: body.club_name.trim(),
              league: body.league.trim() || "Club",
            }),
          },
        );
        room = inserted[0] as FanRoom | undefined ||
          await findRoom(config, body.room_slug);
      }
      if (!room) {
        throw new Error("The favorite team room could not be created.");
      }
      return jsonResponse({ room }, 200, origin);
    }

    if (body.action === "post_message") {
      if (!isValidSlug(body.room_slug)) {
        return jsonResponse(
          { error: "Choose a valid club room." },
          400,
          origin,
        );
      }
      const message = typeof body.message === "string"
        ? body.message.trim()
        : "";
      if (!message || message.length > 2000) {
        return jsonResponse(
          { error: "Enter a message up to 2,000 characters." },
          400,
          origin,
        );
      }
      const senderName = typeof body.sender_name === "string"
        ? body.sender_name.trim().slice(0, 60)
        : "";
      const user = await getVerifiedUser(request, config);
      if (!user) {
        return jsonResponse(
          { error: "Verify your email address before posting in a fan room." },
          403,
          origin,
        );
      }
      const inserted = await databaseRequest(config, "ai_fan_messages", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          room_slug: body.room_slug,
          user_id: user.id,
          sender_name: senderName || user.user_metadata?.username ||
            user.email?.split("@")[0] || "Fan",
          message,
        }),
      });
      return jsonResponse({ message: inserted[0] }, 200, origin);
    }

    return jsonResponse({ error: "Unsupported fan room action." }, 400, origin);
  } catch (error) {
    console.error(
      "SGX fan rooms request failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonResponse(
      {
        error: error instanceof Error
          ? error.message
          : "Fan rooms are temporarily unavailable.",
      },
      503,
      origin,
    );
  }
});
