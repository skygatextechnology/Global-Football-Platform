import asyncio
from datetime import datetime, timezone
from ..config import settings
from ..services.football_api_service import fetch_external_live_matches
from ..services.supabase_service import log_sync_event, upsert_match_if_changed

sync_state = {
    "last_sync": None,
    "interval_seconds": settings.LIVE_SYNC_INTERVAL_SECONDS,
    "last_status": "idle",
    "failed_jobs": 0,
    "total_updates": 0,
}


async def run_single_sync() -> None:
    try:
        fixtures = await fetch_external_live_matches()
        updated = 0
        for item in fixtures:
            fixture = item.get("fixture", {})
            goals = item.get("goals", {})
            fixture_id = str(fixture.get("id", ""))
            if not fixture_id:
                continue
            changed = upsert_match_if_changed(
                fixture_id,
                {
                    "home_score": goals.get("home", 0),
                    "away_score": goals.get("away", 0),
                    "status": fixture.get("status", {}).get("short", "LIVE"),
                    "minute": fixture.get("status", {}).get("elapsed"),
                },
            )
            if changed:
                updated += 1

        sync_state["last_sync"] = datetime.now(timezone.utc).isoformat()
        sync_state["last_status"] = "ok"
        sync_state["total_updates"] += updated
        log_sync_event("ok", updated, f"Checked {len(fixtures)} live fixtures; {updated} updated")
    except Exception as exc:
        sync_state["last_status"] = "error"
        sync_state["failed_jobs"] += 1
        log_sync_event("error", 0, str(exc))


async def live_sync_loop() -> None:
    while True:
        await run_single_sync()
        await asyncio.sleep(settings.LIVE_SYNC_INTERVAL_SECONDS)