from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from ..services.auth_service import get_verified_user
from ..services.supabase_service import insert_fan_message, list_fan_messages, list_fan_rooms

router = APIRouter()

DEFAULT_ROOMS = [
    {"slug": "real-madrid", "club_name": "Real Madrid", "league": "La Liga"},
    {"slug": "barcelona", "club_name": "FC Barcelona", "league": "La Liga"},
    {"slug": "manchester-city", "club_name": "Manchester City", "league": "Premier League"},
    {"slug": "liverpool", "club_name": "Liverpool FC", "league": "Premier League"},
    {"slug": "arsenal", "club_name": "Arsenal FC", "league": "Premier League"},
    {"slug": "bayern-munich", "club_name": "Bayern Munich", "league": "Bundesliga"},
    {"slug": "psg", "club_name": "Paris Saint-Germain", "league": "Ligue 1"},
    {"slug": "inter-milan", "club_name": "Inter Milan", "league": "Serie A"},
    {"slug": "al-hilal", "club_name": "Al Hilal", "league": "Saudi Pro League"},
    {"slug": "al-ahly", "club_name": "Al Ahly SC", "league": "Egyptian Premier League"},
]


class FanMessageCreate(BaseModel):
    sender_name: str | None = None
    message: str


@router.get("/fan-rooms")
async def get_rooms():
    rooms = list_fan_rooms()
    return {"rooms": rooms or DEFAULT_ROOMS}


@router.get("/fan-rooms/{room_slug}/messages")
async def get_room_messages(room_slug: str, limit: int = 50):
    messages = list_fan_messages(room_slug, limit=min(max(limit, 1), 200))
    return {"room_slug": room_slug, "messages": messages}


@router.post("/fan-rooms/{room_slug}/messages")
async def post_room_message(
    room_slug: str,
    payload: FanMessageCreate,
    user: dict = Depends(get_verified_user),
):
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    # Use verified user ID from JWT; never trust a client-supplied user_id
    sender = (payload.sender_name or "").strip() or user["display_name"]
    saved = insert_fan_message(room_slug, sender, payload.message, user_id=user["id"])
    if not saved:
        raise HTTPException(status_code=503, detail="Database unavailable for fan chat persistence.")
    return {"message": saved}