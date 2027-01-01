from typing import Any
import httpx
from ..config import settings


async def fetch_external_live_matches() -> list[dict[str, Any]]:
    if not settings.FOOTBALL_API_BASE_URL or not settings.FOOTBALL_API_KEY:
        return []

    headers = {"x-apisports-key": settings.FOOTBALL_API_KEY}
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(f"{settings.FOOTBALL_API_BASE_URL}/fixtures?live=all", headers=headers)
        resp.raise_for_status()
        payload = resp.json()
        return payload.get("response", [])