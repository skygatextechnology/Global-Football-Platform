import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    PROJECT_NAME: str = "SGX FOOTBALL AI"
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_SERVICE_ROLE_KEY: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    OPENAI_TIMEOUT_SECONDS: float = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "18"))
    FOOTBALL_API_BASE_URL: str = os.getenv("FOOTBALL_API_BASE_URL", "")
    FOOTBALL_API_KEY: str = os.getenv("FOOTBALL_API_KEY", "")
    LIVE_SYNC_INTERVAL_SECONDS: int = int(os.getenv("LIVE_SYNC_INTERVAL_SECONDS", "20"))
    ALLOWED_ORIGINS: list[str] = [
        o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()
    ]

settings = Settings()