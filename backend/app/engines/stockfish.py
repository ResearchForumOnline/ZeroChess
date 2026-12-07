from __future__ import annotations

import shutil
import threading
import time
from dataclasses import dataclass

import chess
import chess.engine

from app.config import Settings
from app.domain.schemas import ColorName, DifficultyPreset
from app.services.analysis import score_candidate_moves


@dataclass(frozen=True)
class EnginePreset:
    skill_level: int
    elo: int
    think_time_ms: int


@dataclass
class MoveCacheEntry:
    expires_at: float
    uci: str


PRESETS: dict[DifficultyPreset, EnginePreset] = {
    DifficultyPreset.learner: EnginePreset(skill_level=1, elo=900, think_time_ms=120),
    DifficultyPreset.casual: EnginePreset(skill_level=4, elo=1150, think_time_ms=160),
    DifficultyPreset.tricky: EnginePreset(skill_level=8, elo=1450, think_time_ms=220),
    DifficultyPreset.strong: EnginePreset(skill_level=14, elo=1750, think_time_ms=300),
    DifficultyPreset.monster: EnginePreset(skill_level=20, elo=2200, think_time_ms=420),
}


class StockfishService:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._semaphore = threading.BoundedSemaphore(max(1, settings.engine_concurrency))
        self._cache_lock = threading.Lock()
        self._move_cache: dict[str, MoveCacheEntry] = {}

    def is_available(self) -> bool:
        path = self.settings.stockfish_path
        return bool(shutil.which(path) or shutil.which(path.split("/")[-1]) or shutil.which(path.split("\\")[-1]))

    def choose_move(self, board: chess.Board, difficulty: DifficultyPreset) -> chess.Move:
        if not any(True for _ in board.legal_moves):
            raise ValueError("No legal moves available")
        cache_key = f"{difficulty.value}|{board.fen()}"
        cached = self._move_from_cache(cache_key, board)
        if cached is not None:
            return cached
        if difficulty == DifficultyPreset.learner:
            move = self._fallback_move(board, difficulty)
            self._store_move_cache(cache_key, move)
            return move
        if not self.is_available():
            move = self._fallback_move(board, difficulty)
            self._store_move_cache(cache_key, move)
            return move
        preset = PRESETS[difficulty]
        limit = chess.engine.Limit(time=max(preset.think_time_ms, self.settings.ai_move_time_ms) / 1000)
        acquired = self._semaphore.acquire(timeout=max(self.settings.ai_queue_wait_ms, 0) / 1000)
        if not acquired:
            move = self._fallback_move(board, difficulty)
            self._store_move_cache(cache_key, move)
            return move
        try:
            try:
                with chess.engine.SimpleEngine.popen_uci(self.settings.stockfish_path) as engine:
                    engine.configure(
                        {
                            "Skill Level": preset.skill_level,
                            "UCI_LimitStrength": True,
                            "UCI_Elo": preset.elo,
                        }
                    )
                    result = engine.play(board, limit)
                    if result.move is not None:
                        self._store_move_cache(cache_key, result.move)
                        return result.move
            except Exception:
                pass
        finally:
            self._semaphore.release()
        move = self._fallback_move(board, difficulty)
        self._store_move_cache(cache_key, move)
        return move

    def _fallback_move(self, board: chess.Board, difficulty: DifficultyPreset) -> chess.Move:
        perspective = ColorName.white if board.turn == chess.WHITE else ColorName.black
        ranked = score_candidate_moves(board, perspective)
        if difficulty in {DifficultyPreset.strong, DifficultyPreset.monster}:
            return ranked[0][0]
        if difficulty == DifficultyPreset.tricky and len(ranked) > 1:
            return ranked[min(1, len(ranked) - 1)][0]
        if difficulty == DifficultyPreset.casual and len(ranked) > 2:
            return ranked[min(2, len(ranked) - 1)][0]
        return ranked[-1][0]

    def _move_from_cache(self, cache_key: str, board: chess.Board) -> chess.Move | None:
        self._purge_cache()
        with self._cache_lock:
            cached = self._move_cache.get(cache_key)
        if not cached:
            return None
        try:
            move = chess.Move.from_uci(cached.uci)
        except ValueError:
            return None
        return move if move in board.legal_moves else None

    def _store_move_cache(self, cache_key: str, move: chess.Move) -> None:
        ttl = max(self.settings.stockfish_cache_seconds, 1)
        with self._cache_lock:
            self._move_cache[cache_key] = MoveCacheEntry(expires_at=time.time() + ttl, uci=move.uci())
            while len(self._move_cache) > 4096:
                self._move_cache.pop(next(iter(self._move_cache)))

    def _purge_cache(self) -> None:
        now = time.time()
        with self._cache_lock:
            expired = [key for key, value in self._move_cache.items() if value.expires_at <= now]
            for key in expired:
                self._move_cache.pop(key, None)
