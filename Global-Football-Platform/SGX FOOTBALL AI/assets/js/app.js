document.addEventListener("DOMContentLoaded", () => {
  const sbStatus = window.SGXSupabase.init();
  const dot = document.getElementById("supabase-dot");
  const sbText = document.getElementById("supabase-status-text");

  dot.classList.add(sbStatus.connected ? "dot-ok" : "dot-err");
  sbText.textContent = sbStatus.connected ? `Supabase: ${sbStatus.mode}` : "Supabase: backend-only";

  window.SGXDashboard.render(sbStatus);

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

  document.getElementById("btn-clear-chat").addEventListener("click", () => window.SGXChat.clear());
  document.getElementById("btn-new-chat").addEventListener("click", () => window.SGXChat.clear());
  document.getElementById("btn-refresh-live").addEventListener("click", () => window.SGXLive.refresh());
});