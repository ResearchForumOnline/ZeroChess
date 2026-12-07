from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.domain.schemas import ClockMode, ClockState, ColorName


@dataclass(frozen=True)
class ClockPreset:
    key: str
    label: str
    mode: ClockMode
    initial_ms: int
    increment_ms: int = 0
    warning_ms: int = 30000


CLOCK_PRESETS: dict[str, ClockPreset] = {
    "off": ClockPreset("off", "Untimed", ClockMode.off, 0, 0, 0),
    "countdown_3": ClockPreset("countdown_3", "Countdown 3:00", ClockMode.countdown, 3 * 60 * 1000),
    "countdown_5": ClockPreset("countdown_5", "Countdown 5:00", ClockMode.countdown, 5 * 60 * 1000),
    "countdown_10": ClockPreset("countdown_10", "Countdown 10:00", ClockMode.countdown, 10 * 60 * 1000),
    "clock_3_2": ClockPreset("clock_3_2", "On The Clock 3+2", ClockMode.on_the_clock, 3 * 60 * 1000, 2000),
    "clock_5_3": ClockPreset("clock_5_3", "On The Clock 5+3", ClockMode.on_the_clock, 5 * 60 * 1000, 3000),
    "clock_10_5": ClockPreset("clock_10_5", "On The Clock 10+5", ClockMode.on_the_clock, 10 * 60 * 1000, 5000),
}
DEFAULT_CLOCK_PRESET = "off"


def resolve_clock_preset(name: str | None) -> ClockPreset:
    if not name:
        return CLOCK_PRESETS[DEFAULT_CLOCK_PRESET]
    return CLOCK_PRESETS.get(name, CLOCK_PRESETS[DEFAULT_CLOCK_PRESET])


def initialize_clock_details(
    preset_name: str | None,
    *,
    turn: ColorName | None,
    active: bool,
    now: datetime | None = None,
) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    preset = resolve_clock_preset(preset_name)
    running = turn.value if active and preset.mode != ClockMode.off and turn is not None else None
    last_started_at = now.isoformat() if running else None
    return {
        "preset": preset.key,
        "label": preset.label,
        "mode": preset.mode.value,
        "initial_ms": preset.initial_ms,
        "increment_ms": preset.increment_ms,
        "warning_ms": preset.warning_ms,
        "white_ms": preset.initial_ms,
        "black_ms": preset.initial_ms,
        "running": running,
        "last_started_at": last_started_at,
        "flagged": None,
    }


def ensure_clock_details(
    details: dict[str, Any],
    *,
    turn: ColorName | None,
    active: bool,
    now: datetime | None = None,
) -> dict[str, Any]:
    clock = details.get("clock")
    if isinstance(clock, dict) and isinstance(clock.get("preset"), str):
        return clock
    preset_name = str(details.get("clock_preset") or DEFAULT_CLOCK_PRESET)
    clock = initialize_clock_details(preset_name, turn=turn, active=active, now=now)
    details["clock_preset"] = preset_name
    details["clock"] = clock
    return clock


def clock_snapshot(
    details: dict[str, Any],
    *,
    active: bool,
    now: datetime | None = None,
) -> ClockState | None:
    now = now or datetime.now(timezone.utc)
    clock = ensure_clock_details(details, turn=None, active=active, now=now)
    preset = resolve_clock_preset(str(clock.get("preset")))
    if preset.mode == ClockMode.off:
        return None

    white_ms = max(0, int(clock.get("white_ms", preset.initial_ms)))
    black_ms = max(0, int(clock.get("black_ms", preset.initial_ms)))
    running = parse_color(clock.get("running"))
    flagged = parse_color(clock.get("flagged"))

    if active and running is not None and flagged is None:
        started_at = parse_datetime(clock.get("last_started_at"))
        if started_at is not None:
            elapsed_ms = max(0, int((now - started_at).total_seconds() * 1000))
            if running == ColorName.white:
                white_ms = max(0, white_ms - elapsed_ms)
                if white_ms == 0:
                    flagged = ColorName.white
            else:
                black_ms = max(0, black_ms - elapsed_ms)
                if black_ms == 0:
                    flagged = ColorName.black

    return ClockState(
        preset=preset.key,
        label=preset.label,
        mode=preset.mode,
        initial_ms=preset.initial_ms,
        increment_ms=preset.increment_ms,
        warning_ms=preset.warning_ms,
        white_ms=white_ms,
        black_ms=black_ms,
        running=running if active else None,
        flagged=flagged,
        server_now=now,
    )


def charge_active_clock(
    details: dict[str, Any],
    *,
    active: bool,
    now: datetime | None = None,
) -> ClockState | None:
    now = now or datetime.now(timezone.utc)
    snapshot = clock_snapshot(details, active=active, now=now)
    if snapshot is None:
        return None
    clock = ensure_clock_details(details, turn=None, active=active, now=now)
    clock["white_ms"] = snapshot.white_ms
    clock["black_ms"] = snapshot.black_ms
    if snapshot.flagged is not None:
        clock["flagged"] = snapshot.flagged.value
        clock["running"] = None
        clock["last_started_at"] = None
    elif active and snapshot.running is not None:
        clock["running"] = snapshot.running.value
        clock["last_started_at"] = now.isoformat()
    return snapshot


def activate_clock(
    details: dict[str, Any],
    *,
    turn: ColorName | None,
    now: datetime | None = None,
) -> ClockState | None:
    now = now or datetime.now(timezone.utc)
    if turn is None:
        return pause_clock(details, now=now)
    clock = ensure_clock_details(details, turn=turn, active=True, now=now)
    preset = resolve_clock_preset(str(clock.get("preset")))
    if preset.mode == ClockMode.off:
        return None
    if clock.get("flagged"):
        return clock_snapshot(details, active=True, now=now)
    clock["running"] = turn.value
    clock["last_started_at"] = now.isoformat()
    return clock_snapshot(details, active=True, now=now)


def pause_clock(details: dict[str, Any], *, now: datetime | None = None) -> ClockState | None:
    now = now or datetime.now(timezone.utc)
    snapshot = charge_active_clock(details, active=True, now=now)
    if snapshot is None:
        return None
    clock = ensure_clock_details(details, turn=None, active=False, now=now)
    clock["running"] = None
    clock["last_started_at"] = None
    return clock_snapshot(details, active=False, now=now)


def advance_clock_after_move(
    details: dict[str, Any],
    *,
    moved_color: ColorName,
    next_turn: ColorName | None,
    active: bool,
    now: datetime | None = None,
) -> ClockState | None:
    now = now or datetime.now(timezone.utc)
    snapshot = charge_active_clock(details, active=active, now=now)
    if snapshot is None:
        return None
    clock = ensure_clock_details(details, turn=next_turn, active=active, now=now)
    preset = resolve_clock_preset(str(clock.get("preset")))
    if snapshot.flagged is not None:
        return snapshot
    if preset.mode == ClockMode.on_the_clock and preset.increment_ms > 0:
        bank_key = f"{moved_color.value}_ms"
        clock[bank_key] = int(clock.get(bank_key, preset.initial_ms)) + preset.increment_ms
    if active and next_turn is not None:
        clock["running"] = next_turn.value
        clock["last_started_at"] = now.isoformat()
    else:
        clock["running"] = None
        clock["last_started_at"] = None
    return clock_snapshot(details, active=active, now=now)


def flagged_winner(details: dict[str, Any]) -> str | None:
    clock = details.get("clock")
    if not isinstance(clock, dict):
        return None
    flagged = parse_color(clock.get("flagged"))
    if flagged is None:
        return None
    return ColorName.black.value if flagged == ColorName.white else ColorName.white.value


def parse_color(value: Any) -> ColorName | None:
    if value in {ColorName.white.value, ColorName.white}:
        return ColorName.white
    if value in {ColorName.black.value, ColorName.black}:
        return ColorName.black
    return None


def parse_datetime(value: Any) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)
