window.SGXDashboard = {
  render(supabaseStatus) {
    const el = document.getElementById("admin-metrics");
    el.innerHTML = `
      <div class="sgx-card"><h4>Supabase Mode</h4><div class="sgx-metric-val">${supabaseStatus.mode}</div></div>
      <div class="sgx-card"><h4>Live Sync Interval</h4><div class="sgx-metric-val">20s</div></div>
      <div class="sgx-card"><h4>Historical Target</h4><div class="sgx-metric-val">1960–2027</div></div>
      <div class="sgx-card"><h4>Languages</h4><div class="sgx-metric-val">EN / AR / FR / DE</div></div>
    `;
  }
};