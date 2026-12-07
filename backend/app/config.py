from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "ZeroChess API"
    env: str = "development"
    debug: bool = False
    base_url: str = "http://127.0.0.1:8000"
    frontend_url: str = "http://127.0.0.1:5173"
    api_prefix: str = "/api"
    database_url: str = "sqlite:///./thegame.db"
    stockfish_path: str = "stockfish"
    fairy_stockfish_path: str = ""
    ai_move_time_ms: int = 250
    ai_queue_wait_ms: int = 140
    stockfish_cache_seconds: int = 21600
    engine_concurrency: int = 1
    coach_oracle_enabled: bool = False
    coach_oracle_base_url: str = "http://127.0.0.1:8091/v1"
    coach_oracle_model: str = "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf"
    coach_oracle_api_key: str = "sk-no-key-required"
    coach_oracle_timeout_ms: int = 2600
    coach_oracle_wait_timeout_ms: int = 700
    coach_oracle_concurrency: int = 1
    coach_oracle_max_tokens: int = 72
    coach_oracle_temperature: float = 0.25
    coach_oracle_cache_seconds: int = 900
    coach_oracle_stale_seconds: int = 7200
    coach_oracle_backoff_seconds: int = 4










    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://127.0.0.1:5173", "http://127.0.0.1:8000"]
    )

    model_config = SettingsConfigDict(
        env_prefix="THEGAME_",
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @property
    def websocket_base(self) -> str:
        if self.base_url.startswith("https://"):
            return self.base_url.replace("https://", "wss://", 1)
        if self.base_url.startswith("http://"):
            return self.base_url.replace("http://", "ws://", 1)
        return self.base_url



@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
