from __future__ import annotations

import json
import platform
import re
import shutil
import threading
import time
from dataclasses import dataclass
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

import chess

from app.config import Settings
from app.domain.schemas import (
    CoachingSummary,
    ColorName,
    DifficultyPreset,
    GameMode,
    GameStatus,
    GameVariant,
    OpsOracleResponse,
    OracleOverlayResponse,
)
from app.services.analysis import build_coaching, color_name, evaluate_material


@dataclass
class PayloadCacheEntry:
    fresh_until: float
    stale_until: float
    payload: Any


@dataclass
class TimedEntry:
    expires_at: float
    payload: Any


class OpenAICompatibleTinyClient:
    def __init__(
        self,
        *,
        enabled: bool,
        base_url: str,
        model: str,
        api_key: str,
        timeout_ms: int,
        wait_timeout_ms: int,
        concurrency: int,
        max_tokens: int,
        temperature: float,
        cache_seconds: int,
        stale_seconds: int,
        backoff_seconds: int,
    ) -> None:
        self.enabled = enabled
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout_seconds = max(timeout_ms / 1000, 0.5)
        self.wait_timeout_seconds = max(wait_timeout_ms / 1000, 0.2)
        self.concurrency = max(concurrency, 1)
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.cache_seconds = max(cache_seconds, 1)
        self.stale_seconds = max(stale_seconds, self.cache_seconds)
        self.backoff_seconds = max(backoff_seconds, 1)
        self.cache: dict[str, PayloadCacheEntry] = {}
        self.health_cache_seconds = min(max(cache_seconds, 5), 20)
        self._health_status: TimedEntry | None = None
        self._lock = threading.Lock()
        self._inflight: dict[str, threading.Event] = {}
        self._semaphore = threading.BoundedSemaphore(self.concurrency)
        self._failure_streak = 0
        self._cooldown_until = 0.0

    def is_enabled(self) -> bool:
        return self.enabled and bool(self.base_url) and bool(self.model)

    def cached_count(self) -> int:
        self._purge_cache()
        with self._lock:
            return len(self.cache)

    def complete_json(self, *, cache_key: str, system_prompt: str, user_payload: dict[str, Any] | str) -> tuple[dict[str, Any] | None, bool]:
        content, cached = self.complete_text(
            cache_key=cache_key,
            system_prompt=system_prompt,
            user_payload=user_payload,
        )
        if content is None:
            return None, False
        parsed = self._extract_json_object(content)
        if parsed is None:
            return None, cached
        return parsed, cached

    def complete_text(self, *, cache_key: str, system_prompt: str, user_payload: dict[str, Any] | str) -> tuple[str | None, bool]:
        if not self.is_enabled():
            return None, False
        self._purge_cache()
        now = time.time()
        payload = self._lookup_cached_payload(cache_key, now=now, allow_stale=False)
        if payload is not None:
            return payload, True

        request_gate: threading.Event | None = None
        owner = False
        with self._lock:
            payload = self._lookup_cached_payload_locked(cache_key, now=now, allow_stale=False)
            if payload is not None:
                return payload, True
            if self._cooldown_until > now:
                stale = self._lookup_cached_payload_locked(cache_key, now=now, allow_stale=True)
                return stale, True if stale is not None else False
            existing = self._inflight.get(cache_key)
            if existing is not None:
                request_gate = existing
            else:
                request_gate = threading.Event()
                self._inflight[cache_key] = request_gate
                owner = True

        if not owner and request_gate is not None:
            request_gate.wait(timeout=min(self.timeout_seconds, self.wait_timeout_seconds))
            payload = self._lookup_cached_payload(cache_key, now=time.time(), allow_stale=True)
            return (payload, True) if payload is not None else (None, False)

        body = {
            "model": self.model,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            "messages": [
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": user_payload if isinstance(user_payload, str) else json.dumps(user_payload, ensure_ascii=True),
                },
            ],
        }
        request = Request(
            url=f"{self.base_url}/chat/completions",
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            method="POST",
        )

        acquired_slot = False
        try:
            acquired_slot = self._semaphore.acquire(timeout=self.wait_timeout_seconds)
            if not acquired_slot:
                stale = self._handle_busy(cache_key, request_gate)
                return (stale, True) if stale is not None else (None, False)
            with urlopen(request, timeout=self.timeout_seconds) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except (TimeoutError, URLError, HTTPError, json.JSONDecodeError):
            stale = self._handle_failure(cache_key, request_gate)
            return (stale, True) if stale is not None else (None, False)
        finally:
            if acquired_slot:
                self._semaphore.release()

        content = (
            payload.get("choices", [{}])[0]
            .get("message", {})
            .get("content", "")
        )
        if not isinstance(content, str) or not content.strip():
            stale = self._handle_failure(cache_key, request_gate)
            return (stale, True) if stale is not None else (None, False)
        cleaned = content.strip()
        now = time.time()
        with self._lock:
            self.cache[cache_key] = PayloadCacheEntry(
                fresh_until=now + self.cache_seconds,
                stale_until=now + self.cache_seconds + self.stale_seconds,
                payload=cleaned,
            )
            self._failure_streak = 0
            self._cooldown_until = 0.0
            if request_gate is not None:
                request_gate.set()
                self._inflight.pop(cache_key, None)
        return cleaned, False

    def ping(self) -> bool:
        if not self.is_enabled():
            return False
        now = time.time()
        with self._lock:
            if self._health_status and self._health_status.expires_at > now:
                return bool(self._health_status.payload)

        request = Request(
            url=f"{self.base_url}/models",
            headers={"Authorization": f"Bearer {self.api_key}"},
            method="GET",
        )
        try:
            with urlopen(request, timeout=min(self.timeout_seconds, 1.5)) as response:
                live = 200 <= getattr(response, "status", 200) < 300
        except (TimeoutError, URLError, HTTPError):
            live = False

        with self._lock:
            self._health_status = TimedEntry(
                expires_at=now + self.health_cache_seconds,
                payload=live,
            )
        return live

    def _extract_json_object(self, raw: str) -> dict[str, Any] | None:
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.strip("`")
            if "\n" in cleaned:
                cleaned = cleaned.split("\n", 1)[1]
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end == -1 or end <= start:
            return None
        try:
            parsed = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError:
            return None
        return parsed if isinstance(parsed, dict) else None

    def _purge_cache(self) -> None:
        now = time.time()
        with self._lock:
            expired = [key for key, value in self.cache.items() if value.stale_until <= now]
            for key in expired:
                self.cache.pop(key, None)

    def _lookup_cached_payload(self, cache_key: str, *, now: float, allow_stale: bool) -> str | None:
        with self._lock:
            return self._lookup_cached_payload_locked(cache_key, now=now, allow_stale=allow_stale)

    def _lookup_cached_payload_locked(self, cache_key: str, *, now: float, allow_stale: bool) -> str | None:
        cached = self.cache.get(cache_key)
        if cached is None:
            return None
        if cached.fresh_until > now or (allow_stale and cached.stale_until > now):
            return cached.payload if isinstance(cached.payload, str) else None
        return None

    def _handle_failure(self, cache_key: str, request_gate: threading.Event | None) -> str | None:
        now = time.time()
        with self._lock:
            self._failure_streak += 1
            if self._failure_streak >= 2:
                self._cooldown_until = now + self.backoff_seconds
            stale = self._lookup_cached_payload_locked(cache_key, now=now, allow_stale=True)
            if request_gate is not None:
                request_gate.set()
                self._inflight.pop(cache_key, None)
            return stale

    def _handle_busy(self, cache_key: str, request_gate: threading.Event | None) -> str | None:
        now = time.time()
        with self._lock:
            stale = self._lookup_cached_payload_locked(cache_key, now=now, allow_stale=True)
            if request_gate is not None:
                request_gate.set()
                self._inflight.pop(cache_key, None)
            return stale


class GameOracleService:
    def __init__(self, settings: Settings) -> None:
        self.client = OpenAICompatibleTinyClient(
            enabled=settings.coach_oracle_enabled,
            base_url=settings.coach_oracle_base_url,
            model=settings.coach_oracle_model,
            api_key=settings.coach_oracle_api_key,
            timeout_ms=settings.coach_oracle_timeout_ms,
            wait_timeout_ms=settings.coach_oracle_wait_timeout_ms,
            concurrency=settings.coach_oracle_concurrency,
            max_tokens=settings.coach_oracle_max_tokens,
            temperature=settings.coach_oracle_temperature,
            cache_seconds=settings.coach_oracle_cache_seconds,
            stale_seconds=settings.coach_oracle_stale_seconds,
            backoff_seconds=settings.coach_oracle_backoff_seconds,
        )

    def is_enabled(self) -> bool:
        return self.client.is_enabled()

    def is_live(self) -> bool:
        return self.client.ping()

    def overlay_for_position(
        self,
        *,
        board: chess.Board,
        mode: GameMode,
        variant: GameVariant,
        status: GameStatus,
        difficulty: DifficultyPreset,
        perspective: ColorName | None,
        room_code: str | None = None,
        feedback: str | None = None,
    ) -> OracleOverlayResponse:
        baseline = build_coaching(board, perspective, difficulty, feedback=feedback)
        if not self.client.is_enabled():
            return OracleOverlayResponse(coaching=baseline, source="heuristic", model=None, cached=False)

        view = perspective or color_name(board.turn)
        feedback_key = re.sub(r"\s+", " ", feedback or "").strip().lower()[:120] or "-"
        cache_key = "|".join(
            [
                board.fen(),
                "w" if board.turn == chess.WHITE else "b",
                mode.value,
                variant.value,
                status.value,
                view.value,
                difficulty.value,
                feedback_key,
            ]
        )
        payload, cached = self.client.complete_text(
            cache_key=cache_key,
            system_prompt=(
                "Rewrite the coaching in two short sentences. "
                "Keep the same advice. Do not invent moves, tactics, or threats."
            ),
            user_payload=(
                f"headline: {baseline.headline}\n"
                f"summary: {baseline.summary}\n"
                f"tips: {' | '.join(baseline.tips[:3]) or 'none'}\n"
                f"warnings: {' | '.join(baseline.warnings[:2]) or 'none'}\n"
                f"turn: {color_name(board.turn).value}\n"
                f"in_check: {board.is_check()}"
            ),
        )
        if payload is None:
            return OracleOverlayResponse(
                coaching=baseline,
                source="heuristic",
                model=self.client.model,
                cached=False,
            )

        coaching = _coaching_from_oracle_text(payload, baseline)
        return OracleOverlayResponse(
            coaching=coaching,
            source="tiny-llm",
            model=self.client.model,
            cached=cached,
        )


def _clean_line(value: Any, fallback: str, max_chars: int) -> str:
    if not isinstance(value, str):
        return fallback
    cleaned = " ".join(value.replace("\n", " ").split())
    if not cleaned:
        return fallback
    return _truncate_text(cleaned, max_chars)


def _clean_list(value: Any, fallback: list[str], limit: int, max_chars: int) -> list[str]:
    if not isinstance(value, list):
        return fallback[:limit]
    output: list[str] = []
    for item in value:
        if not isinstance(item, str):
            continue
        cleaned = " ".join(item.replace("\n", " ").split())
        if cleaned:
            output.append(_truncate_text(cleaned, max_chars))
        if len(output) >= limit:
            break
    return output or fallback[:limit]


def _clean_status(value: Any, fallback: str) -> str:
    if isinstance(value, str) and value in {"healthy", "degraded", "critical"}:
        return value
    return fallback


def _coaching_from_oracle_text(raw: str, baseline: CoachingSummary) -> CoachingSummary:
    parser = OpenAICompatibleTinyClient._extract_json_object
    parsed = parser(OpenAICompatibleTinyClient, raw)
    if parsed and any(key in parsed for key in {"headline", "summary", "tips", "warnings"}):
        return CoachingSummary(
            headline=_clean_line(parsed.get("headline"), baseline.headline, 72),
            summary=_clean_line(parsed.get("summary"), baseline.summary, 180),
            tips=_clean_list(parsed.get("tips"), baseline.tips, 3, 110),
            warnings=_clean_list(parsed.get("warnings"), baseline.warnings, 2, 110),
            safe_moves=baseline.safe_moves,
        )

    labeled = _extract_labeled_fields(raw)
    if labeled:
        return CoachingSummary(
            headline=_clean_line(labeled.get("headline"), baseline.headline, 72),
            summary=_clean_line(labeled.get("summary"), baseline.summary, 180),
            tips=_split_inline_list(labeled.get("tips"), baseline.tips, 3, 110),
            warnings=_split_inline_list(labeled.get("warnings"), baseline.warnings, 2, 110),
            safe_moves=baseline.safe_moves,
        )

    cleaned = " ".join(raw.replace("```", " ").replace("\n", " ").split())
    if not cleaned:
        return baseline
    sentences = [segment.strip() for segment in re.split(r"(?<=[.!?])\s+", cleaned) if segment.strip()]
    headline = baseline.headline
    summary = _truncate_text(cleaned, 180)
    if sentences:
        first = sentences[0].strip()
        short_headline = first and len(first) <= 60 and len(first.split()) <= 10
        if short_headline:
            headline = _truncate_text(first, 72)
            if len(sentences) > 1:
                trailing = " ".join(sentences[1:]).strip()
                if trailing:
                    summary = _truncate_text(trailing, 180)
            elif len(first) <= 180:
                summary = _truncate_text(first, 180)
    return CoachingSummary(
        headline=headline,
        summary=summary,
        tips=baseline.tips,
        warnings=baseline.warnings,
        safe_moves=baseline.safe_moves,
    )


def _extract_labeled_fields(raw: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in raw.splitlines():
        if ":" not in line:
            continue
        key, remainder = line.split(":", 1)
        key_clean = key.strip().lower()
        if key_clean in {"headline", "summary", "tips", "warnings"}:
            cleaned = " ".join(remainder.split())
            if cleaned:
                values[key_clean] = cleaned
    return values


def _split_inline_list(value: str | None, fallback: list[str], limit: int, max_chars: int) -> list[str]:
    if not isinstance(value, str) or not value.strip():
        return fallback[:limit]
    parts = [segment.strip() for segment in re.split(r"[|;]", value) if segment.strip()]
    if not parts:
        return fallback[:limit]
    return [_truncate_text(part, max_chars) for part in parts[:limit]]


def _truncate_text(value: str, max_chars: int) -> str:
    if len(value) <= max_chars:
        return value.rstrip()
    clipped = value[: max_chars + 1]
    if " " in clipped:
        clipped = clipped.rsplit(" ", 1)[0]
    return clipped.rstrip(" ,.;:-")
