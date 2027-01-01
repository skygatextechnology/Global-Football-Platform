from typing import Any
from ..services.openai_service import generate_football_reply


def query_historical_records(query: str, records: list[dict[str, Any]], language: str = "en") -> str:
    context = f"Target era: 1960-2027 | Matching records: {records[:20]}"
    return generate_football_reply(query, language=language, context=context)