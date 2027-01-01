window.SGXFootballData = {
  async fetchLiveMatches() {
    const res = await fetch(window.SGX_CONFIG.apiUrl("live-matches"));
    if (!res.ok) throw new Error("Unable to load live matches from backend.");
    return res.json();
  }
};