import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const configSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/config.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/app.js", import.meta.url), "utf8");
const connectorSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/supabase-connector.js", import.meta.url), "utf8");
const mainSupabaseClientSource = await readFile(new URL("../assets/js/supabase-client.js", import.meta.url), "utf8");

function loadConfig(hostname, backendUrl) {
  const window = {
    location: { hostname },
    SGX_BACKEND_URL: backendUrl,
    ENV_SUPABASE_URL: "",
    ENV_SUPABASE_ANON_KEY: ""
  };
  window.parent = window;
  runInNewContext(configSource, { window });
  return window.SGX_CONFIG;
}

test("SGX uses localhost only during local development and respects an explicit backend URL", () => {
  assert.equal(loadConfig("localhost").BACKEND_API_BASE, "http://localhost:8000/api");
  assert.equal(loadConfig("platform.example").BACKEND_API_BASE, "");
  const configured = loadConfig("platform.example", "https://api.example.com/api/");
  assert.equal(configured.apiUrl("/health"), "https://api.example.com/api/health");
});

test("SGX reports a clear configuration error when deployed without a backend URL", () => {
  assert.throws(
    () => loadConfig("platform.example").apiUrl("chat"),
    /SGX_BACKEND_URL is not configured/
  );
});

test("SGX restores the main site's Supabase session and displays the account name", async () => {
  let options;
  const accountLink = { textContent: "" };
  const session = {
    access_token: "test-access-token",
    user: { email: "assad@example.com", user_metadata: { username: "assad" } }
  };
  const client = {
    auth: {
      onAuthStateChange(callback) {
        this.callback = callback;
      },
      async getSession() {
        return { data: { session }, error: null };
      }
    }
  };
  const window = {
    SGX_CONFIG: {
      SUPABASE_URL: "https://nwxqwsoquzwybtkuyhjz.supabase.co",
      SUPABASE_ANON_KEY: "public-key"
    },
    supabase: {
      createClient(_url, _key, authOptions) {
        options = authOptions;
        return client;
      }
    }
  };
  const document = {
    getElementById(id) {
      return id === "sgx-account-link" ? accountLink : null;
    }
  };
  runInNewContext(connectorSource, { window, document, URL, console });

  const connection = window.SGXSupabase.init();
  assert.equal(connection.connected, true);
  assert.equal(options.auth.storageKey, "sb-nwxqwsoquzwybtkuyhjz-auth-token");
  assert.match(mainSupabaseClientSource, /storageKey:\s*`sb-\$\{projectRef\}-auth-token`/);
  assert.equal(await window.SGXSupabase.getSession(), session);
  assert.equal(accountLink.textContent, "Welcome, assad");
  const headers = await window.SGXSupabase.getAuthHeaders();
  assert.equal(headers.Authorization, "Bearer test-access-token");
});

test("SGX initializes backend status even when the navigation has no buttons", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        classList: { add() {} },
        addEventListener() {},
        textContent: "",
        title: ""
      });
    }
    return elements.get(id);
  };
  let onReady;
  const document = {
    addEventListener(event, callback) {
      if (event === "DOMContentLoaded") onReady = callback;
    },
    getElementById,
    querySelectorAll() {
      return [];
    }
  };
  const window = {
    SGXSupabase: {
      init: () => ({ connected: true, mode: "test" }),
      getSession: async () => ({ user: { email_confirmed_at: "2027-01-01T00:00:00Z" } })
    },
    location: { replace() {} },
    SGXDashboard: { render() {} },
    SGX_CONFIG: { BACKEND_API_BASE: "/api", apiUrl: path => `/api/${path}` }
  };

  runInNewContext(appSource, {
    document,
    window,
    fetch: async () => ({ ok: true })
  });
  onReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(getElementById("backend-status-text").textContent, "SGX backend: connected");
});

test("SGX sends anonymous and unconfirmed visitors to account registration", async () => {
  for (const session of [null, { user: { email: "pending@example.com" } }]) {
    const elements = new Map();
    const getElementById = id => {
      if (!elements.has(id)) {
        elements.set(id, {
          hidden: id === "sgx-app-shell",
          classList: { add() {} },
          addEventListener() {},
          textContent: "",
          title: ""
        });
      }
      return elements.get(id);
    };
    let onReady;
    let destination = "";
    let dashboardRendered = false;
    const document = {
      addEventListener(event, callback) {
        if (event === "DOMContentLoaded") onReady = callback;
      },
      getElementById,
      querySelectorAll() {
        return [];
      }
    };
    const window = {
      SGXSupabase: {
        init: () => ({ connected: true, mode: "test" }),
        getSession: async () => session
      },
      location: { replace(url) { destination = url; } },
      SGXDashboard: { render() { dashboardRendered = true; } },
      SGX_CONFIG: { BACKEND_API_BASE: "/api", apiUrl: path => `/api/${path}` }
    };

    runInNewContext(appSource, {
      document,
      window,
      fetch: async () => ({ ok: true })
    });
    await onReady();

    assert.equal(destination, "../account.html?mode=register&next=sgx");
    assert.equal(dashboardRendered, false);
    assert.equal(getElementById("sgx-app-shell").hidden, true);
  }
});

test("SGX checks its Supabase AI Chat function when no FastAPI URL is configured", async () => {
  const elements = new Map();
  const getElementById = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        classList: { add() {} },
        addEventListener() {},
        textContent: "",
        title: ""
      });
    }
    return elements.get(id);
  };
  let onReady;
  let requestedFunction = "";
  const document = {
    addEventListener(event, callback) {
      if (event === "DOMContentLoaded") onReady = callback;
    },
    getElementById,
    querySelectorAll() {
      return [];
    }
  };
  const window = {
    SGXSupabase: {
      init: () => ({ connected: true, mode: "test" }),
      getSession: async () => ({ user: { email_confirmed_at: "2026-01-01T00:00:00Z" } }),
      getClient: () => ({
        functions: {
          invoke: async name => {
            requestedFunction = name;
            return { data: { openai_configured: true }, error: null };
          }
        }
      })
    },
    SGXDashboard: { render() {} },
    SGX_CONFIG: { BACKEND_API_BASE: "" }
  };

  runInNewContext(appSource, {
    document,
    window,
    fetch: async () => {
      throw new Error("FastAPI should not be called when its URL is unset.");
    }
  });
  onReady();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(requestedFunction, "sgx-chat");
  assert.equal(getElementById("backend-status-text").textContent, "AI Chat: connected");
});

test("SGX Clear reloads the page while New Conversation only clears chat", async () => {
  const elements = new Map();
  const listeners = new Map();
  let onReady;
  let reloadCount = 0;
  let clearCount = 0;
  const getElementById = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: false,
        classList: { add() {} },
        addEventListener(event, callback) {
          listeners.set(`${id}:${event}`, callback);
        },
        textContent: "",
        title: ""
      });
    }
    return elements.get(id);
  };
  const document = {
    addEventListener(event, callback) {
      if (event === "DOMContentLoaded") onReady = callback;
    },
    getElementById,
    querySelectorAll() {
      return [];
    }
  };
  const window = {
    SGXSupabase: {
      init: () => ({ connected: true, mode: "test" }),
      getSession: async () => ({ user: { email_confirmed_at: "2027-01-01T00:00:00Z" } })
    },
    location: { reload() { reloadCount += 1; } },
    SGXDashboard: { render() {} },
    SGXChat: { clear() { clearCount += 1; } },
    SGXLive: { render() {}, refresh() {}, start() {} },
    SGXFanRooms: { loadRooms() {} },
    SGX_I18N: { en: { title: "Test", placeholder: "Ask" } },
    SGX_CONFIG: { BACKEND_API_BASE: "/api", apiUrl: path => `/api/${path}` }
  };

  runInNewContext(appSource, {
    document,
    window,
    fetch: async () => ({ ok: true })
  });
  await onReady();
  listeners.get("btn-clear-chat:click")();
  assert.equal(reloadCount, 1);
  assert.equal(clearCount, 0);

  listeners.get("btn-new-chat:click")();
  assert.equal(reloadCount, 1);
  assert.equal(clearCount, 1);
});
