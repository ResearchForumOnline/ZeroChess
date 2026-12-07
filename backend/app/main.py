from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes_games import router as games_router
from app.api.routes_health import router as health_router
from app.api.routes_oracle import router as oracle_router
from app.api.routes_rooms import router as rooms_router
from app.config import get_settings
from app.db.session import SessionLocal, init_db
from app.domain.schemas import DifficultyPreset
from app.engines.stockfish import StockfishService
from app.services.rooms import RoomHub
from app.services.oracles import GameOracleService


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, debug=settings.debug, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.settings = settings
    app.state.stockfish = StockfishService(settings)
    app.state.game_oracle = GameOracleService(settings)
    app.state.room_hub = RoomHub(SessionLocal, app.state.stockfish, app.state.game_oracle)
    app.state.ai_presets = [
        DifficultyPreset.learner,
        DifficultyPreset.casual,
        DifficultyPreset.tricky,
        DifficultyPreset.strong,
        DifficultyPreset.monster,
    ]
    app.include_router(health_router)
    app.include_router(games_router)
    app.include_router(rooms_router)
    app.include_router(oracle_router)

    @app.get("/")
    def root():
        return {"service": settings.app_name, "docs": "/docs"}

    return app


app = create_app()
