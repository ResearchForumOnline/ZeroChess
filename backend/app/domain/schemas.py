from __future__ import annotations

from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field


class ColorName(str, Enum):
    white = "white"
    black = "black"


class SideChoice(str, Enum):
    white = "white"
    black = "black"
    random = "random"


class GameMode(str, Enum):
    zero_solo = "zero_solo"
    classic_duel = "classic_duel"
    zero_duel = "zero_duel"


class GameVariant(str, Enum):
    classic = "classic"
    zero_classic = "zero_classic"
    zero_shift = "zero_shift"


class DifficultyPreset(str, Enum):
    learner = "learner"
    casual = "casual"
    tricky = "tricky"
    strong = "strong"
    monster = "monster"


class QualityPreset(str, Enum):
    lite = "lite"
    balanced = "balanced"
    ultra = "ultra"


class ClockMode(str, Enum):
    off = "off"
    countdown = "countdown"
    on_the_clock = "on_the_clock"


class GameStatus(str, Enum):
    waiting = "waiting"
    active = "active"
    finished = "finished"


class PieceView(BaseModel):
    square: str
    kind: str
    color: ColorName


class MoveOption(BaseModel):
    uci: str
    san: str
    from_square: str
    to_square: str
    piece: str
    capture: bool = False
    promotion: str | None = None
    note: str | None = None


class MoveRecord(MoveOption):
    ply: int
    player: ColorName
    fen_after: str
    timestamp: datetime
    check: bool = False
    checkmate: bool = False


class CoachingSummary(BaseModel):
    headline: str
    summary: str
    tips: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    safe_moves: list[MoveOption] = Field(default_factory=list)


class OracleOverlayResponse(BaseModel):
    coaching: CoachingSummary
    source: str
    model: str | None = None
    cached: bool = False


class PlayerView(BaseModel):
    name: str
    seat: ColorName | None = None
    connected: bool = False
    is_host: bool = False


class ClockState(BaseModel):
    preset: str
    label: str
    mode: ClockMode
    initial_ms: int
    increment_ms: int = 0
    warning_ms: int = 30000
    white_ms: int
    black_ms: int
    running: ColorName | None = None
    flagged: ColorName | None = None
    server_now: datetime


class GameState(BaseModel):
    model_config = ConfigDict(use_enum_values=True)

    game_id: str
    mode: GameMode
    variant: GameVariant
    status: GameStatus
    fen: str
    turn: ColorName
    you_are: ColorName | None = None
    room_code: str | None = None
    winner: str | None = None
    is_chess960: bool = False
    in_check: bool = False
    is_checkmate: bool = False
    is_stalemate: bool = False
    pieces: list[PieceView]
    legal_moves: list[MoveOption]
    move_history: list[MoveRecord]
    attacked_by_white: list[str]
    attacked_by_black: list[str]
    coaching: CoachingSummary
    players: list[PlayerView] = Field(default_factory=list)
    last_move: MoveRecord | None = None
    replay_ready: bool = False
    clock: ClockState | None = None


class CreateSoloGameRequest(BaseModel):
    side: SideChoice = SideChoice.white
    difficulty: DifficultyPreset = DifficultyPreset.learner
    variant: GameVariant = GameVariant.zero_classic
    clock_preset: str = "off"


class SoloMoveRequest(BaseModel):
    uci: str


class CreateRoomRequest(BaseModel):
    host_name: str = Field(min_length=2, max_length=24)
    mode: GameMode = GameMode.classic_duel
    variant: GameVariant = GameVariant.classic
    host_side: SideChoice = SideChoice.white
    clock_preset: str = "off"


class RoomTicket(BaseModel):
    room_code: str
    game_id: str
    invite_url: str
    websocket_url: str
    host_token: str
    state: GameState


class PublicConfigResponse(BaseModel):
    api_base: str
    websocket_base: str
    ai_presets: list[DifficultyPreset]
    quality_presets: list[QualityPreset]
    modes: list[GameMode]
    variants: list[GameVariant]






class AnalyticsEventIn(BaseModel):
    event: str = Field(min_length=2, max_length=64)
    session_id: str = Field(min_length=4, max_length=128)
    game_id: str | None = None
    room_code: str | None = None
    metadata: dict[str, str | int | float | bool | None] = Field(default_factory=dict)


class ReplayPayload(BaseModel):
    game_id: str
    mode: GameMode
    variant: GameVariant
    pgn: str
    winner: str | None = None
    move_history: list[MoveRecord]
    created_at: datetime
    finished_at: datetime | None = None


class HealthResponse(BaseModel):
    service: str
    env: str
    database_ok: bool
    stockfish_available: bool
    active_rooms: int
    coach_oracle_enabled: bool = False
    coach_oracle_live: bool = False
    ops_oracle_enabled: bool = False
    ops_oracle_live: bool = False
    timestamp: datetime


class AdminSummaryResponse(BaseModel):
    games_total: int
    games_finished: int
    rooms_active: int
    analytics_events: int
    recent_games: list[ReplayPayload]


class OpsOracleResponse(BaseModel):
    status: str
    summary: str
    alerts: list[str] = Field(default_factory=list)
    actions: list[str] = Field(default_factory=list)
    source: str = "heuristic"
    model: str | None = None
    cached: bool = False
    snapshot: dict[str, str | int | float | bool | None] = Field(default_factory=dict)
