// Central configuration adapter (no secrets hardcoded)
const isLocalDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const backendApiBase = window.SGX_BACKEND_URL || (isLocalDevelopment ? "http://localhost:8000/api" : "");

window.SGX_CONFIG = {
  MODULE_NAME: "SGX FOOTBALL AI",
  BACKEND_API_BASE: backendApiBase.replace(/\/+$/, ""),
  apiUrl(path) {
    if (!this.BACKEND_API_BASE) {
      throw new Error("SGX_BACKEND_URL is not configured for this deployment.");
    }
    return `${this.BACKEND_API_BASE}/${path.replace(/^\/+/, "")}`;
  },
  LIVE_SYNC_INTERVAL_MS: 20000,
  SUPPORTED_LANGUAGES: ["en", "ar", "fr", "de"],
  // In integration mode, the main website's existing client/config is auto-detected.
  // In standalone mode, set window.ENV_SUPABASE_URL & window.ENV_SUPABASE_ANON_KEY externally if needed.
  SUPABASE_URL: window.ENV_SUPABASE_URL || window.parent?.SUPABASE_URL || "",
  SUPABASE_ANON_KEY: window.ENV_SUPABASE_ANON_KEY || window.parent?.SUPABASE_ANON_KEY || ""
};