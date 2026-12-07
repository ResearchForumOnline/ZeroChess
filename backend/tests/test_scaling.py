import json
import time
from urllib.error import URLError

import chess

from app.config import Settings
from app.domain.schemas import ColorName, DifficultyPreset, GameMode, GameStatus, GameVariant
from app.engines.stockfish import StockfishService
from app.services import oracles as oracle_module
from app.services.oracles import GameOracleService, OpenAICompatibleTinyClient, PayloadCacheEntry


def test_stockfish_learner_cache_reuses_fallback_move():
    service = StockfishService(Settings(stockfish_path="missing-stockfish"))
    calls = {"count": 0}

    def fake_fallback(board: chess.Board, difficulty: DifficultyPreset) -> chess.Move:
        calls["count"] += 1
        return chess.Move.from_uci("e2e4")

    service._fallback_move = fake_fallback  # type: ignore[method-assign]

    first = service.choose_move(chess.Board(), DifficultyPreset.learner)
    second = service.choose_move(chess.Board(), DifficultyPreset.learner)

    assert first.uci() == "e2e4"
    assert second.uci() == "e2e4"
    assert calls["count"] == 1


def test_game_oracle_cache_key_shares_positions_across_rooms():
    service = GameOracleService(Settings(coach_oracle_enabled=True))
    captured_keys: list[str] = []

    def fake_complete_text(*, cache_key: str, system_prompt: str, user_payload: dict[str, str] | str):
        captured_keys.append(cache_key)
        return None, False

    service.client.complete_text = fake_complete_text  # type: ignore[method-assign]
    board = chess.Board()

    service.overlay_for_position(
        board=board,
        mode=GameMode.classic_duel,
        variant=GameVariant.classic,
        status=GameStatus.active,
        difficulty=DifficultyPreset.casual,
        perspective=ColorName.white,
        room_code="ROOM01",
    )
    service.overlay_for_position(
        board=board,
        mode=GameMode.classic_duel,
        variant=GameVariant.classic,
        status=GameStatus.active,
        difficulty=DifficultyPreset.casual,
        perspective=ColorName.white,
        room_code="ROOM99",
    )

    assert len(captured_keys) == 2
    assert captured_keys[0] == captured_keys[1]


def test_tiny_client_returns_stale_cache_when_backend_fails():
    client = OpenAICompatibleTinyClient(
        enabled=True,
        base_url="http://127.0.0.1:8091/v1",
        model="tiny-model",
        api_key="sk-no-key-required",
        timeout_ms=800,
        wait_timeout_ms=250,
        concurrency=1,
        max_tokens=32,
        temperature=0.1,
        cache_seconds=30,
        stale_seconds=120,
        backoff_seconds=2,
    )
    original_urlopen = oracle_module.urlopen

    class FakeResponse:
        def __init__(self, payload: dict):
            self.payload = payload
            self.status = 200

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def read(self) -> bytes:
            return json.dumps(self.payload).encode("utf-8")

    calls = {"count": 0}

    def fake_urlopen(request, timeout=0):
        calls["count"] += 1
        if calls["count"] == 1:
            return FakeResponse({"choices": [{"message": {"content": "Stay calm and develop."}}]})
        raise URLError("offline")

    oracle_module.urlopen = fake_urlopen
    try:
        first, first_cached = client.complete_text(
            cache_key="position-1",
            system_prompt="Say something short.",
            user_payload="board state",
        )
        assert first == "Stay calm and develop."
        assert first_cached is False

        client.cache["position-1"] = PayloadCacheEntry(
            fresh_until=time.time() - 1,
            stale_until=time.time() + 30,
            payload="Stay calm and develop.",
        )

        second, second_cached = client.complete_text(
            cache_key="position-1",
            system_prompt="Say something short.",
            user_payload="board state",
        )
        assert second == "Stay calm and develop."
        assert second_cached is True
    finally:
        oracle_module.urlopen = original_urlopen


def test_tiny_client_returns_stale_cache_when_oracle_slot_busy():
    client = OpenAICompatibleTinyClient(
        enabled=True,
        base_url="http://127.0.0.1:8091/v1",
        model="tiny-model",
        api_key="sk-no-key-required",
        timeout_ms=800,
        wait_timeout_ms=120,
        concurrency=1,
        max_tokens=32,
        temperature=0.1,
        cache_seconds=30,
        stale_seconds=120,
        backoff_seconds=2,
    )
    client.cache["busy-position"] = PayloadCacheEntry(
        fresh_until=time.time() - 1,
        stale_until=time.time() + 30,
        payload="Cached coach copy.",
    )

    assert client._semaphore.acquire(blocking=False)
    try:
        result, cached = client.complete_text(
            cache_key="busy-position",
            system_prompt="Say something short.",
            user_payload="board state",
        )
    finally:
        client._semaphore.release()

    assert result == "Cached coach copy."
    assert cached is True
