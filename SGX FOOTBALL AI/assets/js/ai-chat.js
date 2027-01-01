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
      const client = window.SGXSupabase.getClient();
      if (!client) throw new Error("Supabase is not configured for AI Chat.");
      const session = await window.SGXSupabase.getSession();
      if (!session) {
        throw new Error("Sign in on the Global Football Platform first, then reopen SGX Football AI.");
      }
      const { data, error } = await client.functions.invoke("sgx-chat", {
        body: { message: prompt, language }
      });
      if (error) {
        let message = error.message || "AI Chat request failed.";
        if (error.context && typeof error.context.json === "function") {
          const details = await error.context.json().catch(() => ({}));
          message = details.error || details.detail || message;
        }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      if (!data?.reply) throw new Error("AI Chat returned an empty response.");
      appendMessage("ai", data.reply, `Timestamp: ${data.timestamp || new Date().toISOString()}`);
    } catch (err) {
      appendMessage("ai", `Error: ${err.message}`);
    }
  }

  function clear() {
    container().innerHTML = "";
  }

  return { send, clear };
})();