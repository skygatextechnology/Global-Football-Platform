window.SGXLive = (function () {
  let timer = null;

  function showMessage(container, message) {
    const card = document.createElement("div");
    card.className = "sgx-card";
    const text = document.createElement("p");
    text.className = "sgx-muted";
    text.textContent = message;
    card.appendChild(text);
    container.replaceChildren(card);
  }

  function renderMatches(container, matches) {
    if (!matches.length) {
      showMessage(container, "No live matches currently active.");
      return;
    }

    const cards = matches.map(match => {
      const card = document.createElement("div");
      card.className = "sgx-card";
      const title = document.createElement("h4");
      title.textContent = `${match.home_team} vs ${match.away_team}`;
      const score = document.createElement("div");
      score.className = "sgx-metric-val";
      score.textContent = `${match.home_score} - ${match.away_score}`;
      const status = document.createElement("p");
      status.className = "sgx-muted";
      status.textContent = `${match.status} • ${match.minute || ""}`;
      card.append(title, score, status);
      if (match.ai_summary) {
        const summary = document.createElement("p");
        summary.className = "sgx-muted";
        summary.textContent = match.ai_summary;
        card.appendChild(summary);
      }
      return card;
    });
    container.replaceChildren(...cards);
  }

  async function refresh() {
    const container = document.getElementById("live-matches-container");
    const lastSyncEl = document.getElementById("live-last-sync");
    const aiStatusEl = document.getElementById("live-ai-status");
    try {
      const data = await window.SGXFootballData.fetchLiveMatches();
      lastSyncEl.textContent = data.last_sync || new Date().toLocaleTimeString();
      const aiUpdate = data.ai_update || {};
      if (aiUpdate.status === "ready" || aiUpdate.status === "no_live_matches") {
        aiStatusEl.textContent = `${aiUpdate.analysis}\n\nUpdated: ${aiUpdate.generated_at || "—"}`;
      } else if (aiUpdate.status === "analyzing") {
        aiStatusEl.textContent = "OpenAI is reviewing the latest live match data...";
      } else {
        aiStatusEl.textContent = aiUpdate.error || "OpenAI update is waiting for the next sync.";
      }
      renderMatches(container, data.matches || []);
    } catch (err) {
      showMessage(container, err.message);
    }
  }

  function start() {
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(refresh, window.SGX_CONFIG.LIVE_SYNC_INTERVAL_MS);
  }

  return { start, refresh };
})();