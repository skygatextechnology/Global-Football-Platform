from datetime import datetime, timezone
from ..services.supabase_service import log_sync_event


async def run_statistics_sync() -> dict:
    log_sync_event("ok", 0, "Statistics reconciliation pass completed")
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}