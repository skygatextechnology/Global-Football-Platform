from fastapi import APIRouter
from ..services.supabase_service import get_live_matches_from_db
from ..tasks.live_sync import sync_state

router = APIRouter()


@router.get("/live-matches")
async def list_live_matches():
    matches = sync_state["live_matches"]
    if matches is None:
        matches = get_live_matches_from_db()
    return {
        "last_sync": sync_state["last_sync"],
        "interval_seconds": sync_state["interval_seconds"],
        "count": len(matches),
        "matches": matches,
        "database_update": sync_state["database_update"],
        "ai_update": sync_state["ai_update"],
    }