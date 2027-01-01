window.SGXLive = (function () {
  let timer = null;
  let latestMatches = [];

  function formatScoreValue(value) {
    const numericValue = Number(value);
    return document.getElementById("lang-select")?.value === "ar" && Number.isFinite(numericValue)
      ? new Intl.NumberFormat("ar-u-nu-arab", { useGrouping: false }).format(numericValue)
      : String(value);
  }

  function formatDigits(value) {
    const text = String(value || "");
    return document.getElementById("lang-select")?.value === "ar"
      ? text.replace(/\d/g, digit => "٠١٢٣٤٥٦٧٨٩"[Number(digit)])
      : text;
  }

  function renderMatches(container) {
    container.innerHTML = latestMatches.map(m => `
      <div class="sgx-card">
        <h4>${m.home_team} vs ${m.away_team}</h4>
        <div class="sgx-metric-val">${formatScoreValue(m.home_score)} - ${formatScoreValue(m.away_score)}</div>
        <p class="sgx-muted">${m.status} • ${formatDigits(m.minute)}</p>
      </div>
    `).join("") || `<div class="sgx-card"><p class="sgx-muted">No live matches currently active.</p></div>`;
  }

  async function refresh() {
    const container = document.getElementById("live-matches-container");
    const lastSyncEl = document.getElementById("live-last-sync");
    try {
      const data = await window.SGXFootballData.fetchLiveMatches();
      latestMatches = data.matches || [];
      lastSyncEl.textContent = data.last_sync || new Date().toLocaleTimeString();
      renderMatches(container);
    } catch (err) {
      container.innerHTML = `<div class="sgx-card"><p class="sgx-muted">${err.message}</p></div>`;
    }
  }

  function start() {
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(refresh, window.SGX_CONFIG.LIVE_SYNC_INTERVAL_MS);
  }

  function render() {
    const container = document.getElementById("live-matches-container");
    if (container) renderMatches(container);
  }

  return { start, refresh, render };
})();