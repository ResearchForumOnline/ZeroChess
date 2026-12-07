from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.domain.schemas import HealthResponse


router = APIRouter(tags=["health"])


@router.get("/api/health", response_model=HealthResponse)
def healthcheck(request: Request, db: Session = Depends(get_db)) -> HealthResponse:
    database_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_ok = False
    return HealthResponse(
        service=request.app.state.settings.app_name,
        env=request.app.state.settings.env,
        database_ok=database_ok,
        stockfish_available=request.app.state.stockfish.is_available(),
        active_rooms=request.app.state.room_hub.active_rooms(),
        coach_oracle_enabled=request.app.state.game_oracle.is_enabled(),
        coach_oracle_live=request.app.state.game_oracle.is_live(),
        timestamp=datetime.now(timezone.utc),
    )
