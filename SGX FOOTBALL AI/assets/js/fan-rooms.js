window.SGXFanRooms = (function () {
  let rooms = [];
  let activeSlug = "real-madrid";
  let pollTimer = null;
  let realtimeChannel = null;

  async function loadRooms() {
    const listEl = document.getElementById("fan-room-list");
    try {
      const res = await fetch(window.SGX_CONFIG.apiUrl("fan-rooms"));
      if (!res.ok) throw new Error(`Fan rooms endpoint returned HTTP ${res.status}.`);
      const data = await res.json();
      rooms = data.rooms || [];
      if (rooms.length === 0) {
        listEl.textContent = "No fan rooms are available.";
        document.getElementById("fan-messages").textContent = "";
        return;
      }
    } catch (err) {
      rooms = [];
      listEl.textContent = `Unable to load fan rooms: ${err.message}`;
      document.getElementById("fan-messages").textContent = "";
      return;
    }

    listEl.innerHTML = rooms.map(r => `
      <button class="sgx-fan-room-btn ${r.slug === activeSlug ? "active" : ""}" data-slug="${r.slug}">
        <strong>${r.club_name}</strong>
        <span>${r.league || "Club"}</span>
      </button>
    `).join("");

    listEl.querySelectorAll(".sgx-fan-room-btn").forEach(btn => {
      btn.addEventListener("click", () => selectRoom(btn.dataset.slug));
    });

    await selectRoom(activeSlug);
  }

  async function fetchMessages() {
    const box = document.getElementById("fan-messages");
    try {
      const res = await fetch(window.SGX_CONFIG.apiUrl(`fan-rooms/${encodeURIComponent(activeSlug)}/messages`));
      if (!res.ok) throw new Error(`Fan messages endpoint returned HTTP ${res.status}.`);
      const data = await res.json();
      const msgs = data.messages || [];
      box.innerHTML = msgs.length
        ? msgs.map(m => `
            <div class="sgx-msg sgx-msg-ai">
              <strong>${m.sender_name || "Fan"}</strong>
              <div>${m.message}</div>
              <div class="sgx-msg-meta">${m.created_at || ""}</div>
            </div>
          `).join("")
        : `<p class="sgx-muted">No messages yet in this club room. Start the conversation.</p>`;
      box.scrollTop = box.scrollHeight;
    } catch (err) {
      box.innerHTML = `<p class="sgx-muted">Unable to load fan messages: ${err.message}</p>`;
    }
  }

  function subscribeRealtime() {
    const sb = window.SGXSupabase?.getClient?.();
    if (!sb || typeof sb.channel !== "function") return;
    if (realtimeChannel) sb.removeChannel(realtimeChannel);
    realtimeChannel = sb
      .channel(`fan-room-${activeSlug}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "ai_fan_messages", filter: `room_slug=eq.${activeSlug}` },
        () => fetchMessages()
      )
      .subscribe();
  }

  async function selectRoom(slug) {
    activeSlug = slug;
    const room = rooms.find(r => r.slug === slug);
    document.getElementById("fan-room-subtitle").textContent =
      room ? `${room.club_name} Fan Room (${room.league || "Club"})` : slug;

    document.querySelectorAll(".sgx-fan-room-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.slug === slug);
    });

    await fetchMessages();
    subscribeRealtime();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(fetchMessages, 5000);
  }

  async function postMessage(text) {
    const box = document.getElementById("fan-messages");
    const sender = document.getElementById("fan-nickname").value.trim();
    try {
      const authHeaders = await window.SGXSupabase.getAuthHeaders();
      const res = await fetch(window.SGX_CONFIG.apiUrl(`fan-rooms/${encodeURIComponent(activeSlug)}/messages`), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ sender_name: sender || null, message: text })
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        const warn = document.createElement("p");
        warn.className = "sgx-muted";
        warn.textContent = data.detail || "Only verified registered users can post in club fan rooms.";
        box.appendChild(warn);
        box.scrollTop = box.scrollHeight;
        return;
      }
      if (!res.ok) throw new Error(data.detail || `Fan message endpoint returned HTTP ${res.status}.`);
      await fetchMessages();
    } catch (err) {
      const warn = document.createElement("p");
      warn.className = "sgx-muted";
      warn.textContent = `Unable to post message: ${err.message}`;
      box.appendChild(warn);
      box.scrollTop = box.scrollHeight;
    }
  }

  return { loadRooms, postMessage };
})();