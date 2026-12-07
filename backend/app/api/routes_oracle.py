from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.domain.schemas import ColorName, OracleOverlayResponse
from app.services.game_manager import GameManager


router = APIRouter(tags=["oracle"])


@router.get("/api/oracle/games/{game_id}", response_model=OracleOverlayResponse)
def game_oracle_overlay(game_id: str, request: Request, db: Session = Depends(get_db)) -> OracleOverlayResponse:
    manager = GameManager(db, request.app.state.stockfish, request.app.state.game_oracle)
    return manager.build_oracle_overlay(game_id)


@router.get("/api/oracle/rooms/{room_code}", response_model=OracleOverlayResponse)
def room_oracle_overlay(
    room_code: str,
    request: Request,
    perspective: ColorName | None = None,
) -> OracleOverlayResponse:
    return request.app.state.room_hub.build_oracle_overlay(room_code, perspective)
