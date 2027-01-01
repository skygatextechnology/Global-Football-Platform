from ..services.openai_service import generate_football_reply


def answer_football_knowledge(question: str, language: str = "en") -> str:
    context = "Scope: Association football history (1960-2027), clubs, national teams, competitions, rules, records."
    return generate_football_reply(question, language=language, context=context)