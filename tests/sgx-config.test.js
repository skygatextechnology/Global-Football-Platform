import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const configSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/config.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../SGX FOOTBALL AI/assets/js/app.js", import.meta.url), "utf8");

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
    SGXSupabase: { init: () => ({ connected: false, mode: "backend-only" }) },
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
