window.SGXFanRooms = (function () {
  const FAVORITES_KEY = "gfp_favorite_teams";
  let rooms = [];
  let favoriteTeams = [];
  let activeSlug = "real-madrid";
  let pollTimer = null;
  let realtimeChannel = null;
  let roomButtons = [];
  let favoritePickerBound = false;

  async function invoke(action, values = {}) {
    const client = window.SGXSupabase?.getClient?.();
    if (!client?.functions?.invoke) {
      throw new Error("Supabase is unavailable. Please try again later.");
    }

    const { data, error } = await client.functions.invoke("sgx-fan-rooms", {
      body: { action, ...values }
    });
    if (error) {
      let message = error.message || "The fan rooms service is unavailable.";
      if (error.context && typeof error.context.clone === "function") {
        try {
          const responseBody = await error.context.clone().json();
          if (typeof responseBody?.error === "string") message = responseBody.error;
        } catch {
          // Keep the SDK error when the response has no JSON error body.
        }
      }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data || {};
  }

  function readFavoriteTeams() {
    try {
      const entries = JSON.parse(window.localStorage.getItem(FAVORITES_KEY) || "[]");
      if (!Array.isArray(entries)) throw new Error("Saved favorites are not a list.");
      return {
        teams: entries.slice(0, 25).filter(team =>
          typeof team?.name === "string" && team.name.trim() &&
          team.name.length <= 200 &&
          typeof team.slug === "string" &&
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(team.slug)
        ),
        error: null
      };
    } catch (error) {
      console.error("Could not read saved favorite teams:", error);
      return { teams: [], error: "Saved favorite teams could not be loaded." };
    }
  }

  function setFavoriteStatus(message) {
    const status = document.getElementById("fan-favorite-status");
    if (status) status.textContent = message;
  }

  function renderFavoritePicker(error) {
    const picker = document.getElementById("fan-favorite-team");
    if (!picker) return;

    picker.replaceChildren();
    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = favoriteTeams.length ? "Choose a favorite team" : "No favorite teams saved";
    picker.appendChild(prompt);

    favoriteTeams.forEach(team => {
      const option = document.createElement("option");
      option.value = team.slug;
      option.textContent = team.name;
      picker.appendChild(option);
    });
    picker.disabled = favoriteTeams.length === 0;
    picker.value = favoriteTeams[0]?.slug || "";

    if (!favoritePickerBound) {
      picker.addEventListener("change", () => {
        const team = favoriteTeams.find(candidate => candidate.slug === picker.value);
        if (team) openFavoriteRoom(team);
      });
      favoritePickerBound = true;
    }

    setFavoriteStatus(error || (favoriteTeams.length
      ? "Choose one of your saved teams to open its fan room."
      : "Add favorite teams on My Teams to choose a club room."));
  }

  function renderRooms() {
    const listEl = document.getElementById("fan-room-list");
    listEl.replaceChildren();
    roomButtons = [];

    rooms.forEach(room => {
      const button = document.createElement("button");
      button.className = `sgx-fan-room-btn${room.slug === activeSlug ? " active" : ""}`;
      button.dataset.slug = room.slug;
      button.addEventListener("click", () => selectRoom(room.slug));

      const name = document.createElement("strong");
      name.textContent = room.club_name;
      button.appendChild(name);

      if (favoriteTeams.some(team => team.slug === room.slug)) {
        const favorite = document.createElement("span");
        favorite.className = "sgx-fan-room-favorite";
        favorite.textContent = "Your favorite";
        button.appendChild(favorite);
      }

      const league = document.createElement("span");
      league.textContent = room.league || "Club";
      button.appendChild(league);
      listEl.appendChild(button);
      roomButtons.push(button);
    });
  }

  async function loadRooms() {
    const listEl = document.getElementById("fan-room-list");
    const favorites = readFavoriteTeams();
    favoriteTeams = favorites.teams;
    renderFavoritePicker(favorites.error);

    try {
      const data = await invoke("list_rooms");
      rooms = Array.isArray(data.rooms) ? data.rooms : [];
    } catch (error) {
      rooms = [];
      listEl.textContent = `Unable to load fan rooms: ${error.message}`;
      document.getElementById("fan-messages").textContent = "";
      return;
    }

    const firstFavorite = favoriteTeams[0];
    if (firstFavorite) {
      try {
        await ensureFavoriteRoom(firstFavorite);
        activeSlug = firstFavorite.slug;
      } catch (error) {
        setFavoriteStatus(`Unable to open ${firstFavorite.name}: ${error.message}`);
      }
    } else {
      activeSlug = rooms.some(room => room.slug === "real-madrid")
        ? "real-madrid"
        : rooms[0]?.slug || "";
    }

    if (rooms.length === 0) {
      listEl.textContent = "No fan rooms are available. Check the Supabase fan rooms setup.";
      document.getElementById("fan-messages").textContent = "";
      return;
    }

    renderRooms();
    await selectRoom(activeSlug || rooms[0].slug);
  }

  async function ensureFavoriteRoom(team) {
    const data = await invoke("ensure_room", {
      room_slug: team.slug,
      club_name: team.name.trim(),
      league: typeof team.country === "string" && team.country.trim()
        ? team.country.trim()
        : "Club"
    });
    const room = data.room;
    if (!room?.slug) throw new Error("The fan room could not be created.");
    const existingIndex = rooms.findIndex(candidate => candidate.slug === room.slug);
    if (existingIndex < 0) rooms.push(room);
    else rooms[existingIndex] = room;
    renderRooms();
  }

  async function openFavoriteRoom(team) {
    try {
      await ensureFavoriteRoom(team);
      await selectRoom(team.slug);
      setFavoriteStatus(`Showing your favorite team: ${team.name}.`);
    } catch (error) {
      setFavoriteStatus(`Unable to open ${team.name}: ${error.message}`);
    }
  }

  async function fetchMessages() {
    const box = document.getElementById("fan-messages");
    if (!activeSlug) return;
    try {
      const data = await invoke("list_messages", { room_slug: activeSlug });
      const messages = Array.isArray(data.messages) ? data.messages : [];
      box.replaceChildren();
      if (messages.length === 0) {
        const empty = document.createElement("p");
        empty.className = "sgx-muted";
        empty.textContent = "No messages yet in this club room. Start the conversation.";
        box.appendChild(empty);
      } else {
        messages.forEach(message => {
          const item = document.createElement("div");
          item.className = "sgx-msg sgx-msg-ai";

          const sender = document.createElement("strong");
          sender.textContent = message.sender_name || "Fan";
          item.appendChild(sender);

          const text = document.createElement("div");
          text.textContent = message.message || "";
          item.appendChild(text);

          const metadata = document.createElement("div");
          metadata.className = "sgx-msg-meta";
          metadata.textContent = message.created_at || "";
          item.appendChild(metadata);
          box.appendChild(item);
        });
      }
      box.scrollTop = box.scrollHeight;
    } catch (error) {
      box.textContent = `Unable to load fan messages: ${error.message}`;
    }
  }

  function subscribeRealtime() {
    const client = window.SGXSupabase?.getClient?.();
    if (!client || typeof client.channel !== "function") return;
    if (realtimeChannel) client.removeChannel(realtimeChannel);
    realtimeChannel = client
      .channel(`fan-room-${activeSlug}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "ai_fan_messages", filter: `room_slug=eq.${activeSlug}` },
        () => fetchMessages()
      )
      .subscribe();
  }

  async function selectRoom(slug) {
    if (!slug) return;
    activeSlug = slug;
    const room = rooms.find(candidate => candidate.slug === slug);
    document.getElementById("fan-room-subtitle").textContent =
      room ? `${room.club_name} Fan Room (${room.league || "Club"})` : slug;

    roomButtons.forEach(button => {
      button.classList.toggle("active", button.dataset.slug === slug);
    });

    const picker = document.getElementById("fan-favorite-team");
    if (picker) picker.value = favoriteTeams.some(team => team.slug === slug) ? slug : "";

    await fetchMessages();
    subscribeRealtime();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(fetchMessages, 5000);
  }

  async function postMessage(text) {
    const box = document.getElementById("fan-messages");
    const sender = document.getElementById("fan-nickname").value.trim();
    try {
      await invoke("post_message", {
        room_slug: activeSlug,
        sender_name: sender || null,
        message: text
      });
      await fetchMessages();
    } catch (error) {
      const warning = document.createElement("p");
      warning.className = "sgx-muted";
      warning.textContent = `Unable to post message: ${error.message}`;
      box.appendChild(warning);
      box.scrollTop = box.scrollHeight;
    }
  }

  return { loadRooms, postMessage };
})();
