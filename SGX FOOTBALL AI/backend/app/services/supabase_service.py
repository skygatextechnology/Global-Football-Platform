from datetime import datetime, timedelta, timezone
import logging
from typing import Any, Optional
from supabase import Client, create_client
from ..config import settings

_client: Optional[Client] = None
logger = logging.getLogger(__name__)


def get_supabase() -> Optional[Client]:
    global _client
    if _client is not None:
        return _client
    if settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY:
        _client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)
        return _client
    return None


def log_sync_event(status: str, updated_count: int, details: str = "") -> None:
    sb = get_supabase()
    if not sb:
        return
    try:
        sb.table("ai_sync_logs").insert({
            "status": status,
            "updated_count": updated_count,
            "details": details,
            "synced_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
    except Exception:
        pass


def get_live_matches_from_db() -> list[dict[str, Any]]:
    sb = get_supabase()
    if not sb:
        return []
    try:
        recent_after = (
            datetime.now(timezone.utc)
            - timedelta(seconds=settings.LIVE_SYNC_INTERVAL_SECONDS * 3)
        ).isoformat()
        res = (
            sb.table("ai_live_match_updates")
            .select(
                "provider_match_id,home_team,away_team,league,home_score,away_score,"
                "status,minute,ai_summary,ai_generated_at,provider_updated_at"
            )
            .gte("provider_updated_at", recent_after)
            .order("provider_updated_at", desc=True)
            .execute()
        )
        return [
            {
                "match_id": str(row.get("provider_match_id", "")),
                "home_team": row.get("home_team") or "Home",
                "away_team": row.get("away_team") or "Away",
                "home_score": row.get("home_score"),
                "away_score": row.get("away_score"),
                "status": row.get("status", "LIVE"),
                "minute": row.get("minute"),
                "league": row.get("league") or "",
                "ai_summary": row.get("ai_summary"),
                "ai_generated_at": row.get("ai_generated_at"),
                "provider_updated_at": row.get("provider_updated_at"),
            }
            for row in res.data or []
        ]
    except Exception:
        logger.exception("Could not load live matches from Supabase")
        return []


def upsert_live_match_updates(matches: list[dict[str, Any]]) -> int:
    if not matches:
        return 0
    sb = get_supabase()
    if not sb:
        raise RuntimeError("Supabase is not configured for live-match persistence.")

    now = datetime.now(timezone.utc).isoformat()
    rows = []
    for match in matches:
        match_id = str(match.get("match_id", "")).strip()
        if not match_id:
            raise ValueError("A live match is missing its provider match ID.")
        row = {
            "provider_match_id": match_id,
            "home_team": match["home_team"],
            "away_team": match["away_team"],
            "league": match.get("league") or "",
            "home_score": match.get("home_score"),
            "away_score": match.get("away_score"),
            "status": match["status"],
            "minute": match.get("minute"),
            "provider_updated_at": match.get("provider_updated_at") or now,
            "updated_at": now,
        }
        if match.get("ai_summary") is not None:
            row["ai_summary"] = match["ai_summary"]
            row["ai_generated_at"] = match.get("ai_generated_at")
        rows.append(row)

    try:
        sb.table("ai_live_match_updates").upsert(
            rows,
            on_conflict="provider_match_id",
        ).execute()
    except Exception as exc:
        logger.exception("Could not save live-match updates to Supabase")
        raise RuntimeError("Could not save live-match updates to Supabase.") from exc
    return len(rows)


def list_fan_rooms() -> list[dict[str, Any]]:
    sb = get_supabase()
    if not sb:
        return []
    try:
        res = sb.table("ai_fan_rooms").select("*").order("club_name").execute()
        return res.data or []
    except Exception:
        return []


def list_fan_messages(room_slug: str, limit: int = 50) -> list[dict[str, Any]]:
    sb = get_supabase()
    if not sb:
        return []
    try:
        res = (
            sb.table("ai_fan_messages")
            .select("*")
            .eq("room_slug", room_slug)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        rows = res.data or []
        rows.reverse()
        return rows
    except Exception:
        return []


def insert_fan_message(room_slug: str, sender_name: str, message: str, user_id: Optional[str] = None) -> Optional[dict[str, Any]]:
    sb = get_supabase()
    if not sb:
        return None
    try:
        row = {
            "room_slug": room_slug,
            "user_id": user_id,
            "sender_name": sender_name.strip()[:60] or "Fan",
            "message": message.strip()[:2000],
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        res = sb.table("ai_fan_messages").insert(row).execute()
        return (res.data or [row])[0]
    except Exception:
        return None