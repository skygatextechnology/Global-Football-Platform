import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .api import analysis, chat, fan_rooms, historical, live_matches, prediction, reports
from .tasks.live_sync import live_sync_loop


@asynccontextmanager
async def lifespan(app: FastAPI):
    sync_task = asyncio.create_task(live_sync_loop())
    yield
    sync_task.cancel()
    try:
        await sync_task
    except asyncio.CancelledError:
        pass


app = FastAPI(
    title=settings.PROJECT_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat.router, prefix="/api", tags=["Chat"])
app.include_router(analysis.router, prefix="/api", tags=["Analysis"])
app.include_router(prediction.router, prefix="/api", tags=["Prediction"])
app.include_router(live_matches.router, prefix="/api", tags=["Live Matches"])
app.include_router(historical.router, prefix="/api", tags=["Historical"])
app.include_router(reports.router, prefix="/api", tags=["Reports"])
app.include_router(fan_rooms.router, prefix="/api", tags=["Fan Rooms"])


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "sync_interval_seconds": settings.LIVE_SYNC_INTERVAL_SECONDS,
        "supabase_configured": bool(settings.SUPABASE_URL and settings.SUPABASE_SERVICE_ROLE_KEY),
        "openai_configured": bool(settings.OPENAI_API_KEY),
    }