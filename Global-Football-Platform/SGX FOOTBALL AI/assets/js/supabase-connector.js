// Reuses existing Global Football Platform Supabase client when available.
window.SGXSupabase = (function () {
  let client = null;

  function init() {
    if (window.supabaseClient) {
      client = window.supabaseClient;
      return { mode: "reused-global", connected: true };
    }
    if (window.parent && window.parent !== window && window.parent.supabaseClient) {
      client = window.parent.supabaseClient;
      return { mode: "reused-parent", connected: true };
    }

    const url = window.SGX_CONFIG.SUPABASE_URL;
    const key = window.SGX_CONFIG.SUPABASE_ANON_KEY;
    if (url && key && window.supabase?.createClient) {
      client = window.supabase.createClient(url, key);
      return { mode: "standalone-adapter", connected: true };
    }

    return { mode: "backend-only", connected: false };
  }

  async function getAuthHeaders() {
    if (!client?.auth?.getSession) return {};
    try {
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch (_) {
      return {};
    }
  }

  return {
    init,
    getClient: () => client,
    getAuthHeaders
  };
})();