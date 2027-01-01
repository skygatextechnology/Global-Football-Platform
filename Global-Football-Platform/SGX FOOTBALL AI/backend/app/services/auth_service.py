from typing import Any
from fastapi import Header, HTTPException
from .supabase_service import get_supabase


def get_verified_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """
    Requires a valid Supabase Bearer token belonging to a verified (email-confirmed) user.
    Rejects unauthenticated, invalid, or unverified requests.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in to chat.")

    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Missing access token.")

    sb = get_supabase()
    if not sb:
        raise HTTPException(status_code=503, detail="Authentication service unavailable.")

    try:
        user_resp = sb.auth.get_user(token)
        user = getattr(user_resp, "user", None)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")

    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session token.")

    # Require verified/confirmed email for registered users
    email_confirmed_at = getattr(user, "email_confirmed_at", None) or getattr(user, "confirmed_at", None)
    if not email_confirmed_at:
        raise HTTPException(status_code=403, detail="Please verify your email address before chatting.")

    user_meta = getattr(user, "user_metadata", None) or {}
    return {
        "id": str(user.id),
        "email": getattr(user, "email", ""),
        "display_name": user_meta.get("full_name") or user_meta.get("name") or getattr(user, "email", "Fan").split("@")[0],
    }