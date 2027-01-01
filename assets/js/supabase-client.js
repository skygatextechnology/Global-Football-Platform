import { APP_CONFIG } from "./config.js";

let cachedClient = null;

export function isSupabaseConfigured() {
  return Boolean(APP_CONFIG.supabaseUrl && APP_CONFIG.supabaseAnonKey);
}

export async function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;

  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const projectRef = new URL(APP_CONFIG.supabaseUrl).hostname.split(".")[0];
  cachedClient = createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseAnonKey, {
    auth: { storageKey: `sb-${projectRef}-auth-token` }
  });
  return cachedClient;
}