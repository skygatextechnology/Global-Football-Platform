from openai import OpenAI
from ..config import settings

SYSTEM_PROMPT = """You are SGX FOOTBALL AI, the official association football intelligence assistant for Global Football Platform (Sky GateX Technology).
Rules:
1. Answer exclusively about association football (1960–2027, history, tactics, clubs, national teams, players, coaches, records, live matches).
2. Support English, Arabic, French, and German. Automatically reply in the user's language unless another language is requested.
3. Never invent historical records, live scores, or player statistics. If data is unavailable, state that clearly.
4. Keep responses structured, accurate, and grounded in verified football data."""


def generate_football_reply(message: str, language: str = "en", context: str = "") -> str:
    if not settings.OPENAI_API_KEY:
        return "OpenAI API key is not configured on the backend (.env). Add OPENAI_API_KEY to enable live AI responses."

    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    user_content = message if not context else f"Context from Global Football Platform:\n{context}\n\nUser Question ({language}): {message}"

    try:
        response = client.responses.create(
            model=settings.OPENAI_MODEL,
            instructions=f"{SYSTEM_PROMPT}\nTarget language code: {language}",
            input=user_content,
        )
        return response.output_text
    except Exception as exc:
        return f"AI service error: {exc}"