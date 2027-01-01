from datetime import datetime, timezone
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
        res = (
            sb.table("matches")
            .select(
                "id,status,elapsed_minutes,"
                "home_team:teams!matches_home_team_id_fkey(name_en,short_name),"
                "away_team:teams!matches_away_team_id_fkey(name_en,short_name),"
                "competitions(name_en),"
                "match_scores(home_current_score,away_current_score,home_fulltime,away_fulltime)"
            )
            .in_("status", [
                "live", "first_half", "halftime", "second_half", "extra_time", "penalty_shootout",
                "LIVE", "1H", "HT", "2H", "ET", "P",
            ])
            .execute()
        )
        matches = []
        for row in res.data or []:
            scores = row.get("match_scores") or {}
            home_team = row.get("home_team") or {}
            away_team = row.get("away_team") or {}
            competition = row.get("competitions") or {}
            matches.append({
                "match_id": str(row.get("id", "")),
                "home_team": home_team.get("name_en") or home_team.get("short_name") or "Home",
                "away_team": away_team.get("name_en") or away_team.get("short_name") or "Away",
                "home_score": scores.get("home_current_score")
                if scores.get("home_current_score") is not None
                else scores.get("home_fulltime", 0),
                "away_score": scores.get("away_current_score")
                if scores.get("away_current_score") is not None
                else scores.get("away_fulltime", 0),
                "status": row.get("status", "LIVE"),
                "minute": row.get("elapsed_minutes"),
                "league": competition.get("name_en") or "",
            })
        return matches
    except Exception:
        logger.exception("Could not load live matches from Supabase")
        return []


def upsert_match_if_changed(match_id: str, payload: dict[str, Any]) -> bool:
    sb = get_supabase()
    if not sb or not match_id:
        return False
    try:
        existing = sb.table("matches").select("*").eq("id", match_id).limit(1).execute()
        current = (existing.data or [None])[0]
        if current and all(current.get(k) == v for k, v in payload.items()):
            return False
        payload_with_ts = {**payload, "updated_at": datetime.now(timezone.utc).isoformat()}
        sb.table("matches").update(payload_with_ts).eq("id", match_id).execute()
        return True
    except Exception:
        return False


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