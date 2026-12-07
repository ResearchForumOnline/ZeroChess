from __future__ import annotations

from datetime import UTC, datetime

import chess
import chess.pgn

from app.domain.schemas import GameMode, GameVariant, ReplayPayload


def build_pgn(
    *,
    starting_fen: str,
    move_history: list[dict],
    mode: GameMode,
    variant: GameVariant,
    chess960: bool = False,
) -> str:
    game = chess.pgn.Game()
    game.headers["Event"] = f"TheGame {mode.value}"
    if chess960:
        game.headers["Variant"] = "Chess960"
    else:
        game.headers["Variant"] = "Standard"
        if variant.value != "classic":
            game.headers["TheGameVariant"] = variant.value
    game.headers["Date"] = datetime.now(UTC).strftime("%Y.%m.%d")
    board = chess.Board(starting_fen, chess960=chess960)
    if starting_fen != chess.STARTING_FEN or chess960:
        game.headers["SetUp"] = "1"
        game.headers["FEN"] = starting_fen
    node = game
    for item in move_history:
        move = chess.Move.from_uci(item["uci"])
        node = node.add_variation(move)
        board.push(move)
    game.headers["Result"] = board.result(claim_draw=True)
    return str(game)


def build_replay_payload(record) -> ReplayPayload:
    return ReplayPayload(
        game_id=record.id,
        mode=GameMode(record.mode),
        variant=GameVariant(record.variant),
        pgn=record.pgn,
        winner=record.winner,
        move_history=record.move_history,
        created_at=record.created_at,
        finished_at=record.finished_at,
    )
