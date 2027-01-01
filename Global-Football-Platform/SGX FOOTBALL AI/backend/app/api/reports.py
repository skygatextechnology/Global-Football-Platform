from fastapi import APIRouter
from ..services.supabase_service import get_supabase

router = APIRouter()


@router.get("/reports")
async def list_reports():
    sb = get_supabase()
    if not sb:
        return {"reports": []}
    try:
        res = sb.table("ai_analysis_reports").select("*").order("created_at", desc=True).limit(30).execute()
        return {"reports": res.data or []}
    except Exception:
        return {"reports": []}