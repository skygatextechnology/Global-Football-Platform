from fastapi import APIRouter
from pydantic import BaseModel
from ..engines.prediction_engine import ensemble_probabilities, poisson_match_probabilities

router = APIRouter()


class PredictionRequest(BaseModel):
    home_team: str
    away_team: str
    home_xg: float
    away_xg: float
    home_elo: float = 1500.0
    away_elo: float = 1500.0


@router.post("/predict")
async def predict_match(req: PredictionRequest):
    return {
        "home_team": req.home_team,
        "away_team": req.away_team,
        "model": "Ensemble(Poisson+Elo)",
        "poisson": poisson_match_probabilities(req.home_xg, req.away_xg),
        "probabilities": ensemble_probabilities(req.home_xg, req.away_xg, req.home_elo, req.away_elo),
    }