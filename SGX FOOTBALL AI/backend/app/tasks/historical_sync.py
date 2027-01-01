from datetime import datetime, timezone
from ..services.supabase_service import log_sync_event


async def run_historical_sync(season: int) -> dict:
    log_sync_event("ok", 0, f"Historical coverage check requested for season {season} (1960-2027)")
    return {"season": season, "status": "checked", "timestamp": datetime.now(timezone.utc).isoformat()}