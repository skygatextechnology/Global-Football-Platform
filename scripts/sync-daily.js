import { ProviderManager } from "../providers/provider-manager.js";
import { OpenLigaDbAdapter } from "../providers/adapters/openligadb-adapter.js";
import { FootballDataCsvAdapter } from "../providers/adapters/football-data-csv-adapter.js";
import { OpenDataAdapter } from "../providers/adapters/open-data-adapter.js";
import { validateMatchRecord } from "./validate-data.js";
import { persistProviderData } from "./persist-provider-data.js";

async function runDailySync() {
  const today = new Date().toISOString().slice(0, 10);
  const manager = new ProviderManager([
    new OpenLigaDbAdapter(),
    new FootballDataCsvAdapter(),
    new OpenDataAdapter({ records: [] })
  ]);

  try {
    const { provider, data } = await manager.executeWithFailover("getFixtures", { date: today, dateFrom: today, dateTo: today });
    const valid = data.filter((m) => validateMatchRecord(m).valid);
    await persistProviderData({
      provider,
      cacheKey: `sync-daily:fixtures:${today}`,
      payload: { matches: data, validMatches: valid, invalidCount: data.length - valid.length }
    });
    console.log(`[sync:daily] Provider=${provider} Date=${today} Fetched=${data.length} Valid=${valid.length}`);
  } catch (err) {
    console.error("[sync:daily] Failed:", err.message);
    process.exitCode = 1;
  }
}

runDailySync();