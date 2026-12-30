import { ProviderManager } from "../providers/provider-manager.js";
import { OpenLigaDbAdapter } from "../providers/adapters/openligadb-adapter.js";

async function runLiveSync() {
  const manager = new ProviderManager([
    new OpenLigaDbAdapter()
  ]);

  try {
    const { provider, data } = await manager.executeWithFailover("getLiveMatches");
    console.log(`[sync:live] Provider=${provider} LiveMatches=${data.length} CheckedAt=${new Date().toISOString()}`);
  } catch (err) {
    console.error("[sync:live] Failed:", err.message);
    process.exitCode = 1;
  }
}

runLiveSync();