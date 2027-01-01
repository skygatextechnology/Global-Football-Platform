window.SGXLive = (function () {
  let timer = null;

  async function refresh() {
    const container = document.getElementById("live-matches-container");
    const lastSyncEl = document.getElementById("live-last-sync");
    try {
      const data = await window.SGXFootballData.fetchLiveMatches();
      lastSyncEl.textContent = data.last_sync || new Date().toLocaleTimeString();
      container.innerHTML = (data.matches || []).map(m => `
        <div class="sgx-card">
          <h4>${m.home_team} vs ${m.away_team}</h4>
          <div class="sgx-metric-val">${m.home_score} - ${m.away_score}</div>
          <p class="sgx-muted">${m.status} • ${m.minute || ""}</p>
        </div>
      `).join("") || `<div class="sgx-card"><p class="sgx-muted">No live matches currently active.</p></div>`;
    } catch (err) {
      container.innerHTML = `<div class="sgx-card"><p class="sgx-muted">${err.message}</p></div>`;
    }
  }

  function start() {
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(refresh, window.SGX_CONFIG.LIVE_SYNC_INTERVAL_MS);
  }

  return { start, refresh };
})();