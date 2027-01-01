// Reuses existing Global Football Platform Supabase client when available.
window.SGXSupabase = (function () {
  let client = null;
  let session = null;

  function renderAccount(user) {
    const accountLink = document.getElementById("sgx-account-link");
    if (!accountLink) return;
    if (!user) {
      accountLink.textContent = "Sign in / Register";
      return;
    }

    const metadata = user.user_metadata || {};
    const name = metadata.username || metadata.display_name || user.email?.split("@")[0] || "Member";
    accountLink.textContent = `Welcome, ${name}`;
  }

  function init() {
    if (window.supabaseClient) {
      client = window.supabaseClient;
      return connect("reused-global");
    } else if (window.parent && window.parent !== window && window.parent.supabaseClient) {
      client = window.parent.supabaseClient;
      return connect("reused-parent");
    }

    const url = window.SGX_CONFIG.SUPABASE_URL;
    const key = window.SGX_CONFIG.SUPABASE_ANON_KEY;
    if (!url || !key || !window.supabase?.createClient) {
      return { mode: "backend-only", connected: false };
    }

    const projectRef = new URL(url).hostname.split(".")[0];
    client = window.supabase.createClient(url, key, {
      auth: { storageKey: `sb-${projectRef}-auth-token` }
    });
    return connect("shared-project");
  }

  function connect(mode) {
    client.auth.onAuthStateChange((_event, nextSession) => {
      session = nextSession;
      renderAccount(session?.user || null);
    });
    client.auth.getSession()
      .then(({ data, error }) => {
        if (error) throw error;
        session = data.session;
        renderAccount(session?.user || null);
      })
      .catch(error => {
        console.error("Could not restore the Global Football Platform session in SGX:", error);
      });
    return { mode, connected: true };
  }

  async function getSession() {
    if (!client?.auth?.getSession) return null;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    session = data.session;
    renderAccount(session?.user || null);
    return session;
  }

  async function getAuthHeaders() {
    const currentSession = await getSession();
    const token = currentSession?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  return {
    init,
    getClient: () => client,
    getSession,
    getAuthHeaders
  };
})();