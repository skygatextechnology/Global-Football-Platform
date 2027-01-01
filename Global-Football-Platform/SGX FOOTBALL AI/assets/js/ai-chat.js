window.SGXChat = (function () {
  const container = () => document.getElementById("chat-messages");

  function appendMessage(role, text, meta = "") {
    const welcome = container().querySelector(".sgx-welcome");
    if (welcome) welcome.remove();
    const div = document.createElement("div");
    div.className = `sgx-msg sgx-msg-${role}`;
    div.textContent = text;
    if (meta) {
      const m = document.createElement("div");
      m.className = "sgx-msg-meta";
      m.textContent = meta;
      div.appendChild(m);
    }
    container().appendChild(div);
    container().scrollTop = container().scrollHeight;
  }

  async function send(prompt, language) {
    appendMessage("user", prompt);
    try {
      const authHeaders = await window.SGXSupabase.getAuthHeaders();
      const res = await fetch(`${window.SGX_CONFIG.BACKEND_API_BASE}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ message: prompt, language })
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        appendMessage("ai", data.detail || "Only verified registered users can use AI Chat. Please sign in and verify your email.");
        return;
      }
      if (!res.ok) throw new Error(data.detail || "Backend chat endpoint returned an error.");
      appendMessage("ai", data.reply, `Timestamp: ${data.timestamp || new Date().toISOString()}`);
    } catch (err) {
      appendMessage("ai", `Error: ${err.message}. Ensure the Python FastAPI backend is running.`);
    }
  }

  function clear() {
    container().innerHTML = "";
  }

  return { send, clear };
})();