from __future__ import annotations

import random
from datetime import datetime, timezone
from uuid import uuid4

import chess
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.schemas import (
    ColorName,
    CreateSoloGameRequest,
    DifficultyPreset,
    GameMode,
    GameState,
    GameStatus,
    GameVariant,
    SideChoice,
)
from app.db.models import GameRecord
from app.engines.stockfish import StockfishService
from app.services.analysis import (
    build_game_state,
    color_name,
    create_starting_board,
    move_to_record,
    opposite_color,
    restore_board,
    score_candidate_moves,
    winner_from_board,
)
from app.services.clocks import (
    activate_clock,
    advance_clock_after_move,
    charge_active_clock,
    clock_snapshot,
    flagged_winner,
    initialize_clock_details,
)
from app.services.oracles import GameOracleService
from app.services.replays import build_pgn


class GameManager:
    def __init__(self, session: Session, stockfish: StockfishService, game_oracle: GameOracleService | None = None):
        self.session = session
        self.stockfish = stockfish
        self.game_oracle = game_oracle

    def create_solo_game(self, payload: CreateSoloGameRequest) -> GameState:
        human_side = self._choose_side(payload.side)
        board = create_starting_board(payload.variant)
        game_id = uuid4().hex[:16]
        details = {
            "difficulty": payload.difficulty.value,
            "human_side": human_side.value,
            "starting_fen": board.fen(),
            "chess960": board.chess960,
            "clock_preset": payload.clock_preset,
            "clock": initialize_clock_details(payload.clock_preset, turn=color_name(board.turn), active=True),
        }
        record = GameRecord(
            id=game_id,
            mode=GameMode.zero_solo.value,
            variant=payload.variant.value,
            status=GameStatus.active.value,
            fen=board.fen(),
            pgn="",
            move_history=[],
            players=[
                {"name": "You", "seat": human_side.value, "connected": True, "is_host": True},
                {
                    "name": f"AI {payload.difficulty.value.title()}",
                    "seat": opposite_color(human_side).value,
                    "connected": True,
                    "is_host": False,
                },
            ],
            details=details,
            winner=None,
        )
        self.session.add(record)
        self.session.commit()
        self.session.refresh(record)
        if human_side == ColorName.black:
            self._play_ai_turn(record, board, payload.difficulty)
        return self._serialize(record, perspective=human_side)

    def get_game(self, game_id: str) -> GameState:
        record = self._require_game(game_id)
        human_side = ColorName(record.details.get("human_side", "white"))
        return self._serialize(record, perspective=human_side)

    def apply_solo_move(self, game_id: str, uci: str) -> GameState:
        record = self._require_game(game_id)
        if record.mode != GameMode.zero_solo.value:
            raise HTTPException(status_code=400, detail="This endpoint only supports solo games.")
        board = self._load_board(record)
        if board.is_game_over():
            return self._serialize(record, perspective=ColorName(record.details["human_side"]))

        clock_state = charge_active_clock(record.details, active=True)
        if clock_state and clock_state.flagged is not None:
            self._persist_record(record, board)
            return self._serialize(record, perspective=ColorName(record.details["human_side"]))

        human_side = ColorName(record.details["human_side"])
        if color_name(board.turn) != human_side:
            raise HTTPException(status_code=409, detail="It is not the human player's turn.")

        human_move = self._parse_move(board, uci)
        feedback = self._apply_move(record, board, human_move)
        difficulty = DifficultyPreset(record.details.get("difficulty", DifficultyPreset.learner.value))
        if not board.is_game_over():
            self._play_ai_turn(record, board, difficulty)
        return self._serialize(record, perspective=human_side, feedback=feedback)

    def request_assist_move(self, game_id: str) -> GameState:
        record = self._require_game(game_id)
        if record.mode != GameMode.zero_solo.value:
            raise HTTPException(status_code=400, detail="This endpoint only supports solo games.")

        board = self._load_board(record)
        human_side = ColorName(record.details["human_side"])
        difficulty = DifficultyPreset(record.details.get("difficulty", DifficultyPreset.learner.value))
        if board.is_game_over():
            return self._serialize(record, perspective=human_side)
        clock_state = charge_active_clock(record.details, active=True)
        if clock_state and clock_state.flagged is not None:
            self._persist_record(record, board)
            return self._serialize(record, perspective=human_side)
        if color_name(board.turn) != human_side:
            return self._serialize(
                record,
                perspective=human_side,
                feedback="Oracle assist is waiting for your side to move.",
            )

        assist_move = self.stockfish.choose_move(board, difficulty)
        self._apply_move(record, board, assist_move)
        if not board.is_game_over():
            self._play_ai_turn(record, board, difficulty)
        return self._serialize(
            record,
            perspective=human_side,
            feedback="Oracle assist played the move for your side.",
        )

    def create_room_record(
        self,
        *,
        mode: GameMode,
        variant: GameVariant,
        host_name: str,
        host_side: SideChoice,
        clock_preset: str,
        room_code: str,
        host_token: str,
    ) -> GameRecord:
        board = create_starting_board(variant)
        chosen_side = self._choose_side(host_side)
        record = GameRecord(
            id=uuid4().hex[:16],
            mode=mode.value,
            variant=variant.value,
            status=GameStatus.waiting.value,
            room_code=room_code,
            fen=board.fen(),
            pgn="",
            move_history=[],
            players=[],
            details={
                "starting_fen": board.fen(),
                "host_name": host_name,
                "host_side": chosen_side.value,
                "host_token": host_token,
                "chess960": board.chess960,
                "clock_preset": clock_preset,
                "clock": initialize_clock_details(clock_preset, turn=color_name(board.turn), active=False),
            },
            winner=None,
        )
        self.session.add(record)
        self.session.commit()
        self.session.refresh(record)
        return record

    def build_replay(self, game_id: str) -> GameRecord:
        return self._require_game(game_id)

    def build_oracle_overlay(self, game_id: str):
        record = self._require_game(game_id)
        board = self._load_board(record)
        human_side = ColorName(record.details.get("human_side", "white"))
        difficulty = DifficultyPreset(record.details.get("difficulty", DifficultyPreset.learner.value))
        if self.game_oracle is None:
            raise HTTPException(status_code=503, detail="Game oracle service is not configured.")
        return self.game_oracle.overlay_for_position(
            board=board,
            mode=GameMode(record.mode),
            variant=GameVariant(record.variant),
            status=GameStatus(record.status),
            difficulty=difficulty,
            perspective=human_side,
            room_code=record.room_code,
        )

    def _choose_side(self, side: SideChoice) -> ColorName:
        if side == SideChoice.random:
            return random.choice([ColorName.white, ColorName.black])
        return ColorName(side.value)

    def _require_game(self, game_id: str) -> GameRecord:
        record = self.session.scalar(select(GameRecord).where(GameRecord.id == game_id))
        if record is None:
            raise HTTPException(status_code=404, detail="Game not found.")
        return record

    def _load_board(self, record: GameRecord) -> chess.Board:
        return restore_board(record.fen, chess960=bool(record.details.get("chess960", False)))

    def _parse_move(self, board: chess.Board, uci: str) -> chess.Move:
        normalized = uci.strip().lower()
        candidates = []
        for move in board.legal_moves:
            if move.uci() == normalized:
                return move
            if move.uci()[:4] == normalized[:4]:
                candidates.append(move)
        if len(candidates) == 1:
            return candidates[0]
        queen_promotion = next((move for move in candidates if move.promotion == chess.QUEEN), None)
        if queen_promotion is not None:
            return queen_promotion
        raise HTTPException(status_code=400, detail=f"Illegal move: {uci}")

    def _apply_move(self, record: GameRecord, board: chess.Board, move: chess.Move) -> str:
        ranked = score_candidate_moves(board, color_name(board.turn))
        best_move = ranked[0][0] if ranked else None
        mover = color_name(board.turn)
        move_record = move_to_record(board, move)
        was_capture = board.is_capture(move)
        board.push(move)
        advance_clock_after_move(
            record.details,
            moved_color=mover,
            next_turn=color_name(board.turn),
            active=not board.is_game_over(),
        )
        note = "Smooth development keeps your position easier to play."
        if best_move is not None and move != best_move:
            if board.is_check():
                note = "The move works, but keep asking whether your own king is still safe afterwards."
            else:
                note = "Playable move. Compare it with the coaching suggestions to see if a calmer square existed."
        if was_capture:
            note = "Nice capture. After winning material, look for the opponent's counterplay next."
        self._persist_record(record, board, appended_move=move_record)
        return note

    def _play_ai_turn(self, record: GameRecord, board: chess.Board, difficulty: DifficultyPreset) -> None:
        if board.is_game_over():
            return
        clock_state = charge_active_clock(record.details, active=True)
        if clock_state and clock_state.flagged is not None:
            self._persist_record(record, board)
            return
        move = self.stockfish.choose_move(board, difficulty)
        mover = color_name(board.turn)
        move_record = move_to_record(board, move)
        board.push(move)
        advance_clock_after_move(
            record.details,
            moved_color=mover,
            next_turn=color_name(board.turn),
            active=not board.is_game_over(),
        )
        self._persist_record(record, board, appended_move=move_record)

    def _persist_record(self, record: GameRecord, board: chess.Board, appended_move=None) -> None:
        history = list(record.move_history)
        if appended_move is not None:
            history.append(appended_move.model_dump(mode="json"))
        record.move_history = history
        record.fen = board.fen()
        timeout_winner = flagged_winner(record.details)
        record.winner = timeout_winner or winner_from_board(board)
        record.status = GameStatus.finished.value if board.is_game_over() or timeout_winner else GameStatus.active.value
        if board.is_game_over() or timeout_winner:
            record.finished_at = datetime.now(timezone.utc)
        record.details = dict(record.details)
        record.pgn = build_pgn(
            starting_fen=record.details["starting_fen"],
            move_history=history,
            mode=GameMode(record.mode),
            variant=GameVariant(record.variant),
            chess960=bool(record.details.get("chess960", False)),
        )
        self.session.add(record)
        self.session.commit()
        self.session.refresh(record)

    def _serialize(
        self,
        record: GameRecord,
        *,
        perspective: ColorName | None = None,
        feedback: str | None = None,
    ) -> GameState:
        board = self._load_board(record)
        difficulty = DifficultyPreset(record.details.get("difficulty", DifficultyPreset.learner.value))
        active = not board.is_game_over() and record.status != GameStatus.waiting.value
        snapshot = clock_snapshot(record.details, active=active)
        if snapshot and snapshot.flagged is None and active and snapshot.running is None:
            snapshot = activate_clock(record.details, turn=color_name(board.turn))
        return build_game_state(
            game_id=record.id,
            mode=GameMode(record.mode),
            variant=GameVariant(record.variant),
            status=GameStatus(record.status),
            board=board,
            move_history=record.move_history,
            players=record.players,
            perspective=perspective,
            your_color=perspective,
            room_code=record.room_code,
            difficulty=difficulty,
            feedback=feedback,
            clock=snapshot,
            winner_override=flagged_winner(record.details),
        )
