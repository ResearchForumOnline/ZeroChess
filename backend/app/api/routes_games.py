from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.domain.schemas import (
    CreateSoloGameRequest,
    GameMode,
    GameState,
    GameVariant,
    PublicConfigResponse,
    QualityPreset,
    ReplayPayload,
    SoloMoveRequest,
)
from app.services.game_manager import GameManager
from app.services.replays import build_replay_payload


router = APIRouter(tags=["games"])


@router.get("/api/config/public", response_model=PublicConfigResponse)
def public_config(request: Request) -> PublicConfigResponse:
    settings = request.app.state.settings
    return PublicConfigResponse(
        api_base=settings.base_url,
        websocket_base=settings.websocket_base,
        ai_presets=request.app.state.ai_presets,
        quality_presets=[QualityPreset.lite, QualityPreset.balanced, QualityPreset.ultra],
        modes=[GameMode.zero_solo, GameMode.classic_duel, GameMode.zero_duel],
        variants=[GameVariant.classic, GameVariant.zero_classic, GameVariant.zero_shift],




    )


@router.post("/api/solo/new", response_model=GameState)
def create_solo_game(
    payload: CreateSoloGameRequest, request: Request, db: Session = Depends(get_db)
) -> GameState:
    manager = GameManager(db, request.app.state.stockfish)
    return manager.create_solo_game(payload)


@router.get("/api/games/{game_id}", response_model=GameState)
def get_game(game_id: str, request: Request, db: Session = Depends(get_db)) -> GameState:
    manager = GameManager(db, request.app.state.stockfish)
    return manager.get_game(game_id)


@router.post("/api/solo/{game_id}/move", response_model=GameState)
def move_in_solo(
    game_id: str, payload: SoloMoveRequest, request: Request, db: Session = Depends(get_db)
) -> GameState:
    manager = GameManager(db, request.app.state.stockfish)
    return manager.apply_solo_move(game_id, payload.uci)


@router.post("/api/solo/{game_id}/assist", response_model=GameState)
def assist_in_solo(game_id: str, request: Request, db: Session = Depends(get_db)) -> GameState:
    manager = GameManager(db, request.app.state.stockfish)
    return manager.request_assist_move(game_id)


@router.get("/api/replays/{game_id}", response_model=ReplayPayload)
def get_replay(game_id: str, request: Request, db: Session = Depends(get_db)) -> ReplayPayload:
    manager = GameManager(db, request.app.state.stockfish)
    record = manager.build_replay(game_id)
    return build_replay_payload(record)
