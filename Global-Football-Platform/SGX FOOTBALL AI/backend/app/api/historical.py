from fastapi import APIRouter, Query
from ..engines.historical_intelligence import query_historical_records
from ..services.supabase_service import get_supabase

router = APIRouter()


@router.get("/historical/coverage")
async def historical_coverage():
    return {"coverage_start": 1960, "coverage_end": 2027, "source": "existing_supabase"}


@router.get("/historical/search")
async def historical_search(q: str = Query(..., min_length=2), language: str = "en"):
    sb = get_supabase()
    records = []
    if sb:
        try:
            res = sb.table("matches").select("*").limit(20).execute()
            records = res.data or []
        except Exception:
            records = []
    answer = query_historical_records(q, records, language=language)
    return {"query": q, "answer": answer, "record_count": len(records)}