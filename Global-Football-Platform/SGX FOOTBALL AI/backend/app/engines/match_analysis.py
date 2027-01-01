from typing import Any
from ..services.openai_service import generate_football_reply


def analyze_match(match: dict[str, Any], phase: str = "pre-match", language: str = "en") -> str:
    summary = (
        f"Phase: {phase}\n"
        f"Match: {match.get('home_team', 'Home')} vs {match.get('away_team', 'Away')}\n"
        f"Score: {match.get('home_score', 0)} - {match.get('away_score', 0)}\n"
        f"Status: {match.get('status', 'SCHEDULED')} ({match.get('minute', '')})\n"
        f"Stats: {match.get('statistics', {})}"
    )
    prompt = f"Provide a structured {phase} tactical and statistical analysis based strictly on this data."
    return generate_football_reply(prompt, language=language, context=summary)