window.SGXFanRooms = (function () {
  let rooms = [];
  let activeSlug = "real-madrid";
  let pollTimer = null;
  let realtimeChannel = null;

  async function loadRooms() {
    const listEl = document.getElementById("fan-room-list");
    try {
      const res = await fetch(`${window.SGX_CONFIG.BACKEND_API_BASE}/fan-rooms`);
      const data = await res.json();
      rooms = data.rooms || [];
    } catch (_) {
      rooms = [{ slug: "real-madrid", club_name: "Real Madrid", league: "La Liga" }];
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
      const res = await fetch(`${window.SGX_CONFIG.BACKEND_API_BASE}/fan-rooms/${encodeURIComponent(activeSlug)}/messages`);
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
    const authHeaders = await window.SGXSupabase.getAuthHeaders();

    const res = await fetch(`${window.SGX_CONFIG.BACKEND_API_BASE}/fan-rooms/${encodeURIComponent(activeSlug)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({ sender_name: sender || null, message: text })
    });

    if (res.status === 401 || res.status === 403) {
      const err = await res.json().catch(() => ({}));
      const warn = document.createElement("p");
      warn.className = "sgx-muted";
      warn.textContent = err.detail || "Only verified registered users can post in club fan rooms.";
      box.appendChild(warn);
      box.scrollTop = box.scrollHeight;
      return;
    }

    if (res.ok) await fetchMessages();
  }

  return { loadRooms, postMessage };
})();