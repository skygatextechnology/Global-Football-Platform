export const APP_CONFIG = {
  siteName: "Global Football Platform",
  defaultLanguage: "en",
  supportedLanguages: ["en", "ar", "fr", "de"],
  defaultTheme: "dark",
  historyStartYear: 1960,
  // Public values only — NEVER place secret provider keys here
  supabaseUrl: "https://nwxqwsoquzwybtkuyhjz.supabase.co",
  supabaseAnonKey: "sb_publishable_tManoAIDLFu3WhvgLVRuaw_-An0GZtr",
  matchRefreshIntervalMs: 10000,
  liveRefreshIntervalMs: 20000,
  providerRefreshIntervalMs: 60000,
  apiFootballRefreshIntervalMs: 60 * 60 * 1000
};