document.addEventListener("DOMContentLoaded", async () => {
  const sbStatus = window.SGXSupabase.init();
  const authGate = document.getElementById("sgx-auth-gate");
  const appShell = document.getElementById("sgx-app-shell");
  if (!sbStatus.connected) return;

  try {
    const session = await window.SGXSupabase.getSession();
    const user = session?.user;
    if (!user || !(user.email_confirmed_at || user.confirmed_at)) {
      window.location.replace("../account.html?mode=register&next=sgx");
      return;
    }
  } catch (error) {
    console.error("Could not verify the SGX account:", error);
    if (authGate) {
      authGate.querySelector("h1").textContent = "Unable to verify your account";
      authGate.querySelector("p").textContent = "Please sign in again to continue to SGX Football AI.";
    }
    return;
  }

  if (authGate) authGate.hidden = true;
  if (appShell) appShell.hidden = false;
  const dot = document.getElementById("supabase-dot");
  const sbText = document.getElementById("supabase-status-text");

  dot.classList.add(sbStatus.connected ? "dot-ok" : "dot-err");
  sbText.textContent = sbStatus.connected ? `Supabase: ${sbStatus.mode}` : "Supabase: backend-only";

  window.SGXDashboard.render(sbStatus);
  checkBackendStatus();

  document.querySelectorAll(".sgx-nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".sgx-nav-item, .sgx-view").forEach(el => el.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`view-${btn.dataset.view}`).classList.add("active");
      if (btn.dataset.view === "live") window.SGXLive.start();
      if (btn.dataset.view === "fans") window.SGXFanRooms.loadRooms();
    });
  });

  const langSelect = document.getElementById("lang-select");
  langSelect.addEventListener("change", () => {
    const t = window.SGX_I18N[langSelect.value] || window.SGX_I18N.en;
    document.documentElement.dir = t.dir;
    document.documentElement.lang = langSelect.value;
    document.getElementById("ui-header-title").textContent = t.title;
    document.getElementById("chat-input").placeholder = t.placeholder;
    window.SGXLive.render();
  });

  document.getElementById("chat-form").addEventListener("submit", e => {
    e.preventDefault();
    const input = document.getElementById("chat-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    window.SGXChat.send(text, langSelect.value);
  });

  document.getElementById("fan-form").addEventListener("submit", async e => {
    e.preventDefault();
    const input = document.getElementById("fan-input");
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    await window.SGXFanRooms.postMessage(text);
  });

  document.querySelectorAll(".sgx-quick-card").forEach(card => {
    card.addEventListener("click", () => window.SGXChat.send(card.dataset.prompt, langSelect.value));
  });

  document.getElementById("btn-clear-chat").addEventListener("click", () => window.location.reload());
  document.getElementById("btn-new-chat").addEventListener("click", () => window.SGXChat.clear());
  document.getElementById("btn-refresh-live").addEventListener("click", () => window.SGXLive.refresh());
});

async function checkBackendStatus() {
  const dot = document.getElementById("backend-dot");
  const statusText = document.getElementById("backend-status-text");

  if (!window.SGX_CONFIG.BACKEND_API_BASE) {
    const client = window.SGXSupabase.getClient();
    if (!client) {
      dot.classList.add("dot-err");
      statusText.textContent = "AI Chat: Supabase unavailable";
      return;
    }
    try {
      const { data, error } = await client.functions.invoke("sgx-chat", {
        body: { action: "health" }
      });
      if (error) throw error;
      if (data?.openai_configured) {
        dot.classList.add("dot-ok");
        statusText.textContent = "AI Chat: connected";
      } else {
        dot.classList.add("dot-err");
        statusText.textContent = "AI Chat: OpenAI key required";
      }
    } catch (err) {
      dot.classList.add("dot-err");
      statusText.textContent = "AI Chat: not connected";
      statusText.title = err.message;
    }
    return;
  }

  try {
    const res = await fetch(window.SGX_CONFIG.apiUrl("health"));
    if (!res.ok) throw new Error(`Health endpoint returned HTTP ${res.status}.`);
    dot.classList.add("dot-ok");
    statusText.textContent = "SGX backend: connected";
  } catch (err) {
    dot.classList.add("dot-err");
    statusText.textContent = window.SGX_CONFIG.BACKEND_API_BASE
      ? "SGX backend: unavailable"
      : "SGX backend: URL not configured";
    statusText.title = err.message;
  }
}