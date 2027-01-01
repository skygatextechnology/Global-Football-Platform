from typing import Any
from ..services.openai_service import generate_football_reply


def compare_teams(team_a: str, team_b: str, db_records: list[dict[str, Any]], language: str = "en") -> str:
    context = f"Verified DB team records count: {len(db_records)} | Records: {db_records[:10]}"
    prompt = f"Compare {team_a} and {team_b} across form, tactical identity, and verified records. Note any missing data."
    return generate_football_reply(prompt, language=language, context=context)