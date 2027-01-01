from fastapi import APIRouter
from pydantic import BaseModel
from ..engines.match_analysis import analyze_match

router = APIRouter()


class MatchAnalysisRequest(BaseModel):
    home_team: str
    away_team: str
    home_score: int = 0
    away_score: int = 0
    status: str = "SCHEDULED"
    minute: str = ""
    phase: str = "pre-match"
    language: str = "en"


@router.post("/analysis/match")
async def match_analysis_endpoint(req: MatchAnalysisRequest):
    analysis = analyze_match(req.model_dump(), phase=req.phase, language=req.language)
    return {"analysis": analysis, "phase": req.phase}


@router.get("/analysis/status")
async def analysis_status():
    return {"module": "match_analysis", "status": "ready"}