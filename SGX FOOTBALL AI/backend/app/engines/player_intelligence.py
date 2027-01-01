from typing import Any
from ..services.openai_service import generate_football_reply


def analyze_player(player_name: str, stats: dict[str, Any], language: str = "en") -> str:
    context = f"Player: {player_name} | Verified stats: {stats}"
    prompt = "Summarize player profile, strengths, role, and verified career statistics. Do not invent numbers."
    return generate_football_reply(prompt, language=language, context=context)