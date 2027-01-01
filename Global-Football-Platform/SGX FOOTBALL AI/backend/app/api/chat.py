from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from ..services.auth_service import get_verified_user
from ..services.openai_service import generate_football_reply
from ..services.supabase_service import get_live_matches_from_db

router = APIRouter()


class ChatRequest(BaseModel):
    message: str
    language: str = "en"


@router.post("/chat")
async def chat_endpoint(req: ChatRequest, user: dict = Depends(get_verified_user)):
    live = get_live_matches_from_db()
    context = f"Currently active live matches in DB: {len(live)}" if live else ""
    reply = generate_football_reply(req.message, req.language, context)
    return {
        "reply": reply,
        "language": req.language,
        "user_id": user["id"],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }