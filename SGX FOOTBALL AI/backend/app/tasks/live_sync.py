import asyncio
import logging
from datetime import datetime, timezone
from ..config import settings
from ..services.football_api_service import fetch_external_live_matches
from ..services.openai_service import generate_live_match_update
from ..services.supabase_service import (
    get_live_matches_from_db,
    log_sync_event,
    upsert_live_match_updates,
)

logger = logging.getLogger(__name__)

sync_state = {
    "last_sync": None,
    "interval_seconds": settings.LIVE_SYNC_INTERVAL_SECONDS,
    "last_status": "idle",
    "failed_jobs": 0,
    "total_updates": 0,
    "live_matches": None,
    "database_update": {
        "status": "waiting",
        "match_count": 0,
        "ai_saved": 0,
        "error": None,
    },
    "ai_update": {
        "status": "waiting",
        "analysis": None,
        "generated_at": None,
        "match_count": 0,
        "error": None,
    },
}


def _normalize_fixture(item: dict) -> dict:
    fixture = item.get("fixture") or {}
    teams = item.get("teams") or {}
    goals = item.get("goals") or {}
    status = fixture.get("status") or {}
    league = item.get("league") or {}
    return {
        "match_id": str(fixture.get("id", "")),
        "home_team": (teams.get("home") or {}).get("name") or "Home",
        "away_team": (teams.get("away") or {}).get("name") or "Away",
        "home_score": goals.get("home") if goals.get("home") is not None else 0,
        "away_score": goals.get("away") if goals.get("away") is not None else 0,
        "status": status.get("short") or "LIVE",
        "minute": status.get("elapsed"),
        "league": league.get("name") or "",
    }


async def _update_live_ai(matches: list[dict]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    sync_state["ai_update"] = {
        "status": "analyzing",
        "analysis": None,
        "generated_at": None,
        "match_count": len(matches),
        "error": None,
    }
    if not matches:
        sync_state["ai_update"] = {
            "status": "no_live_matches",
            "analysis": "No live matches are currently available to analyze.",
            "generated_at": now,
            "match_count": 0,
            "error": None,
        }
        return
    if not settings.OPENAI_API_KEY:
        sync_state["ai_update"] = {
            "status": "unconfigured",
            "analysis": None,
            "generated_at": None,
            "match_count": len(matches),
            "error": "OPENAI_API_KEY is not configured on the backend.",
        }
        return

    try:
        summaries = await asyncio.to_thread(generate_live_match_update, matches)
        generated_at = datetime.now(timezone.utc).isoformat()
        for match in matches:
            match_id = str(match["match_id"])
            match["ai_summary"] = summaries[match_id]
            match["ai_generated_at"] = generated_at

        try:
            upsert_live_match_updates(matches)
        except Exception:
            logger.exception("Could not save OpenAI live-match updates to Supabase")
            sync_state["database_update"].update(
                status="error",
                error="OpenAI summaries could not be saved to Supabase.",
            )
            sync_state["ai_update"] = {
                "status": "persist_error",
                "analysis": None,
                "generated_at": generated_at,
                "match_count": len(matches),
                "error": "OpenAI generated updates, but saving them to Supabase failed.",
            }
            return

        analysis = "\n".join(
            f"- {match['home_team']} vs {match['away_team']}: {match['ai_summary']}"
            for match in matches
        )
        sync_state["ai_update"] = {
            "status": "ready",
            "analysis": analysis,
            "generated_at": generated_at,
            "match_count": len(matches),
            "error": None,
        }
        sync_state["database_update"].update(
            status="saved",
            match_count=len(matches),
            ai_saved=len(matches),
            error=None,
        )
    except Exception:
        logger.exception("OpenAI live-match update failed")
        sync_state["ai_update"] = {
            "status": "error",
            "analysis": None,
            "generated_at": None,
            "match_count": len(matches),
            "error": "OpenAI update failed. It will retry on the next live sync.",
        }


async def run_single_sync() -> None:
    try:
        fixtures = await fetch_external_live_matches()
        live_matches = []
        for item in fixtures:
            fixture = item.get("fixture", {})
            fixture_id = str(fixture.get("id", ""))
            if not fixture_id:
                continue
            match = _normalize_fixture(item)
            live_matches.append(match)

        provider_configured = bool(
            settings.FOOTBALL_API_BASE_URL and settings.FOOTBALL_API_KEY
        )
        if provider_configured:
            provider_updated_at = datetime.now(timezone.utc).isoformat()
            for match in live_matches:
                match["provider_updated_at"] = provider_updated_at
            sync_state["live_matches"] = live_matches
            try:
                stored_count = upsert_live_match_updates(live_matches)
                sync_state["database_update"] = {
                    "status": "saved",
                    "match_count": stored_count,
                    "ai_saved": 0,
                    "error": None,
                }
            except Exception:
                logger.exception("Could not save provider live-match data to Supabase")
                sync_state["database_update"] = {
                    "status": "error",
                    "match_count": 0,
                    "ai_saved": 0,
                    "error": "Provider match data could not be saved to Supabase.",
                }
        else:
            sync_state["live_matches"] = get_live_matches_from_db()
            sync_state["database_update"] = {
                "status": "provider_unconfigured",
                "match_count": len(sync_state["live_matches"]),
                "ai_saved": 0,
                "error": "Live provider credentials are not configured.",
            }

        sync_state["last_sync"] = datetime.now(timezone.utc).isoformat()
        sync_state["total_updates"] += sync_state["database_update"]["match_count"]
        if provider_configured:
            await _update_live_ai(sync_state["live_matches"])
        else:
            sync_state["ai_update"] = {
                "status": "provider_unconfigured",
                "analysis": None,
                "generated_at": None,
                "match_count": len(sync_state["live_matches"]),
                "error": "OpenAI needs fresh provider match data before generating updates.",
            }
        sync_state["last_status"] = (
            "ok" if sync_state["database_update"]["status"] == "saved" else "partial"
        )
        log_sync_event(
            "ok" if sync_state["last_status"] == "ok" else "error",
            sync_state["database_update"]["match_count"],
            f"Checked {len(fixtures)} live fixtures; database status: "
            f"{sync_state['database_update']['status']}",
        )
    except Exception as exc:
        sync_state["last_status"] = "error"
        sync_state["failed_jobs"] += 1
        sync_state["database_update"] = {
            "status": "error",
            "match_count": 0,
            "ai_saved": 0,
            "error": "Live provider data could not be saved to Supabase.",
        }
        logger.exception("Live match sync failed")
        sync_state["ai_update"] = {
            "status": "error",
            "analysis": None,
            "generated_at": None,
            "match_count": 0,
            "error": "Live data refresh failed. It will retry on the next sync.",
        }
        log_sync_event("error", 0, str(exc))


async def live_sync_loop() -> None:
    loop = asyncio.get_running_loop()
    while True:
        cycle_started = loop.time()
        await run_single_sync()
        elapsed = loop.time() - cycle_started
        await asyncio.sleep(max(0, settings.LIVE_SYNC_INTERVAL_SECONDS - elapsed))