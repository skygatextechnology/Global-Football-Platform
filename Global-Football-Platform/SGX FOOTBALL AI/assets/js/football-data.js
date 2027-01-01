window.SGXFootballData = {
  async fetchLiveMatches() {
    const res = await fetch(`${window.SGX_CONFIG.BACKEND_API_BASE}/live-matches`);
    if (!res.ok) throw new Error("Unable to load live matches from backend.");
    return res.json();
  }
};