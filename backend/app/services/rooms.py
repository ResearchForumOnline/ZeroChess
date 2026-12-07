from __future__ import annotations

import asyncio
import random
from datetime import datetime, timezone
from dataclasses import dataclass, field
from uuid import uuid4

import chess
from fastapi import HTTPException, WebSocket
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.domain.schemas import (
    ColorName,
    CreateRoomRequest,
    DifficultyPreset,
    GameMode,
    GameState,
    GameStatus,
    GameVariant,
    RoomTicket,
    SideChoice,
)
from app.db.models import GameRecord
from app.engines.stockfish import StockfishService
from app.services.analysis import (
    build_game_state,
    color_name,
    move_to_record,
    opposite_color,
    restore_board,
    winner_from_board,
)
from app.services.clocks import (
    activate_clock,
    advance_clock_after_move,
    charge_active_clock,
    clock_snapshot,
    flagged_winner,
    initialize_clock_details,
    pause_clock,
)
from app.services.game_manager import GameManager
from app.services.oracles import GameOracleService
from app.services.replays import build_pgn


@dataclass
class ConnectedPlayer:
    client_id: str
    name: str
    seat: ColorName | None
    token: str | None
    websocket: WebSocket
    is_host: bool = False


@dataclass
class LiveRoom:
    code: str
    game_id: str
    mode: GameMode
    variant: GameVariant
    board: chess.Board
    move_history: list[dict]
    details: dict
    players: dict[str, ConnectedPlayer] = field(default_factory=dict)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class RoomHub:
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        stockfish: StockfishService,
        game_oracle: GameOracleService | None = None,
    ):
        self.session_factory = session_factory
        self.stockfish = stockfish
        self.game_oracle = game_oracle
        self.rooms: dict[str, LiveRoom] = {}

    def active_rooms(self) -> int:
        return len(self.rooms)

    def create_room(self, payload: CreateRoomRequest, *, base_url: str, websocket_base: str) -> RoomTicket:
        room_code = self._generate_room_code()
        host_token = uuid4().hex[:16]
        with self.session_factory() as session:
            manager = GameManager(session, self.stockfish, self.game_oracle)
            record = manager.create_room_record(
                mode=payload.mode,
                variant=payload.variant,
                host_name=payload.host_name,
                host_side=payload.host_side,
                clock_preset=payload.clock_preset,
                room_code=room_code,
                host_token=host_token,
            )
            room = self._hydrate_from_record(record)
            self.rooms[room_code] = room
            state = self._serialize_room(room, your_color=None)
        return RoomTicket(
            room_code=room_code,
            game_id=record.id,
            invite_url=f"{base_url}/#room/{room_code}",
            websocket_url=f"{websocket_base}/ws/rooms/{room_code}",
            host_token=host_token,
            state=state,
        )

    def get_room_state(self, room_code: str) -> GameState:
        room = self._get_or_restore_room(room_code)
        return self._serialize_room(room, your_color=None)

    def build_oracle_overlay(self, room_code: str, perspective: ColorName | None):
        room = self._get_or_restore_room(room_code)
        if self.game_oracle is None:
            raise HTTPException(status_code=503, detail="Game oracle service is not configured.")
        if room.board.is_game_over():
            status = GameStatus.finished
        elif len([player for player in room.players.values() if player.seat is not None]) >= 2:
            status = GameStatus.active
        else:
            status = GameStatus.waiting
        return self.game_oracle.overlay_for_position(
            board=room.board,
            mode=room.mode,
            variant=room.variant,
            status=status,
            difficulty=DifficultyPreset.learner,
            perspective=perspective,
            room_code=room.code,
        )

    async def connect(
        self,
        *,
        room_code: str,
        websocket: WebSocket,
        name: str,
        seat_choice: SideChoice,
        token: str | None,
    ) -> tuple[str, ColorName | None]:
        room = self._get_or_restore_room(room_code)
        await websocket.accept()
        async with room.lock:
            client_id = uuid4().hex[:16]
            assigned = self._assign_seat(room, seat_choice, token)
            player = ConnectedPlayer(
                client_id=client_id,
                name=name,
                seat=assigned,
                token=token,
                websocket=websocket,
                is_host=token == room.details.get("host_token"),
            )
            room.players[client_id] = player
            if self._room_is_active(room):
                activate_clock(room.details, turn=color_name(room.board.turn))
            await self._persist_room(room)
        await self.broadcast(room)
        return client_id, assigned

    async def disconnect(self, room_code: str, client_id: str) -> None:
        room = self.rooms.get(room_code)
        if room is None:
            return
        async with room.lock:
            room.players.pop(client_id, None)
            if not self._room_is_active(room):
                pause_clock(room.details)
            await self._persist_room(room)
        await self.broadcast(room)

    async def handle_move(self, room_code: str, client_id: str, uci: str) -> None:
        room = self._get_or_restore_room(room_code)
        should_broadcast = False
        async with room.lock:
            if self._clock_expired(room):
                await self._persist_room(room)
                should_broadcast = True
            else:
                player = room.players.get(client_id)
                if player is None:
                    raise HTTPException(status_code=404, detail="Player not connected.")
                if player.seat is None:
                    raise HTTPException(status_code=403, detail="Spectators cannot make moves.")
                if color_name(room.board.turn) != player.seat:
                    raise HTTPException(status_code=409, detail="It is not your turn.")
                move = self._parse_move(room.board, uci)
                mover = color_name(room.board.turn)
                move_record = move_to_record(room.board, move)
                room.board.push(move)
                room.move_history.append(move_record.model_dump(mode="json"))
                advance_clock_after_move(
                    room.details,
                    moved_color=mover,
                    next_turn=color_name(room.board.turn),
                    active=self._room_is_active(room) and not room.board.is_game_over(),
                )
                await self._persist_room(room)
        if should_broadcast:
            await self.broadcast(room)
            return
        await self.broadcast(room)

    async def handle_auto_move(self, room_code: str, client_id: str) -> None:
        room = self._get_or_restore_room(room_code)
        should_broadcast = False
        async with room.lock:
            if self._clock_expired(room):
                await self._persist_room(room)
                should_broadcast = True
            else:
                player = room.players.get(client_id)
                if player is None:
                    raise HTTPException(status_code=404, detail="Player not connected.")
                if player.seat is None:
                    raise HTTPException(status_code=403, detail="Spectators cannot request moves.")
                if color_name(room.board.turn) != player.seat:
                    raise HTTPException(status_code=409, detail="It is not your turn.")
                move = self.stockfish.choose_move(room.board, DifficultyPreset.casual)
                mover = color_name(room.board.turn)
                move_record = move_to_record(room.board, move)
                room.board.push(move)
                room.move_history.append(move_record.model_dump(mode="json"))
                advance_clock_after_move(
                    room.details,
                    moved_color=mover,
                    next_turn=color_name(room.board.turn),
                    active=self._room_is_active(room) and not room.board.is_game_over(),
                )
                await self._persist_room(room)
        if should_broadcast:
            await self.broadcast(room)
            return
        await self.broadcast(room)

    async def broadcast(self, room: LiveRoom) -> None:
        stale: list[str] = []
        for client_id, player in list(room.players.items()):
            try:
                state = self._serialize_room(room, your_color=player.seat)
                await player.websocket.send_json({"type": "state", "state": state.model_dump(mode="json")})
            except Exception:
                stale.append(client_id)
        if stale:
            async with room.lock:
                for client_id in stale:
                    room.players.pop(client_id, None)
                await self._persist_room(room)

    def _serialize_room(self, room: LiveRoom, your_color: ColorName | None) -> GameState:
        players = [
            {
                "name": player.name,
                "seat": player.seat.value if player.seat else None,
                "connected": True,
                "is_host": player.is_host,
            }
            for player in room.players.values()
        ]
        active_room = self._room_is_active(room)
        snapshot = clock_snapshot(room.details, active=active_room and not room.board.is_game_over())
        if snapshot and snapshot.flagged is None and active_room and snapshot.running is None:
            snapshot = activate_clock(room.details, turn=color_name(room.board.turn))
        timeout_winner = flagged_winner(room.details)
        if room.board.is_game_over() or timeout_winner:
            status = GameStatus.finished
        elif active_room:
            status = GameStatus.active
        else:
            status = GameStatus.waiting
        return build_game_state(
            game_id=room.game_id,
            mode=room.mode,
            variant=room.variant,
            status=status,
            board=room.board,
            move_history=room.move_history,
            players=players,
            perspective=your_color,
            your_color=your_color,
            room_code=room.code,
            difficulty=DifficultyPreset.learner,
            clock=snapshot,
            winner_override=timeout_winner,
        )

    async def _persist_room(self, room: LiveRoom) -> None:
        with self.session_factory() as session:
            record = session.scalar(select(GameRecord).where(GameRecord.id == room.game_id))
            if record is None:
                return
            players = [
                {
                    "name": player.name,
                    "seat": player.seat.value if player.seat else None,
                    "connected": True,
                    "is_host": player.is_host,
                }
                for player in room.players.values()
            ]
            record.players = players
            record.fen = room.board.fen()
            record.move_history = list(room.move_history)
            record.details = dict(room.details)
            timeout_winner = flagged_winner(room.details)
            record.winner = timeout_winner or winner_from_board(room.board)
            if room.board.is_game_over() or timeout_winner:
                record.status = GameStatus.finished.value
                record.finished_at = datetime.now(timezone.utc)
            elif self._room_is_active(room):
                record.status = GameStatus.active.value
                record.finished_at = None
            else:
                record.status = GameStatus.waiting.value
                record.finished_at = None
            record.pgn = build_pgn(
                starting_fen=record.details["starting_fen"],
                move_history=record.move_history,
                mode=GameMode(record.mode),
                variant=GameVariant(record.variant),
                chess960=bool(record.details.get("chess960", False)),
            )
            session.add(record)
            session.commit()

    def _get_or_restore_room(self, room_code: str) -> LiveRoom:
        room = self.rooms.get(room_code)
        if room is not None:
            return room
        with self.session_factory() as session:
            record = session.scalar(select(GameRecord).where(GameRecord.room_code == room_code))
            if record is None:
                raise HTTPException(status_code=404, detail="Room not found.")
            room = self._hydrate_from_record(record)
            self.rooms[room_code] = room
            return room

    def _hydrate_from_record(self, record: GameRecord) -> LiveRoom:
        board = restore_board(record.fen, chess960=bool(record.details.get("chess960", False)))
        return LiveRoom(
            code=record.room_code or "",
            game_id=record.id,
            mode=GameMode(record.mode),
            variant=GameVariant(record.variant),
            board=board,
            move_history=list(record.move_history),
            details=dict(record.details)
            if record.details
            else {
                "starting_fen": record.fen,
                "chess960": board.chess960,
                "clock_preset": "off",
                "clock": initialize_clock_details("off", turn=color_name(board.turn), active=False),
            },
        )

    def _parse_move(self, board: chess.Board, uci: str) -> chess.Move:
        cleaned = uci.strip().lower()
        for move in board.legal_moves:
            if move.uci() == cleaned:
                return move
        promotion_fallback = [move for move in board.legal_moves if move.uci()[:4] == cleaned[:4]]
        queen_move = next((move for move in promotion_fallback if move.promotion == chess.QUEEN), None)
        if queen_move:
            return queen_move
        raise HTTPException(status_code=400, detail=f"Illegal move: {uci}")

    def _assign_seat(self, room: LiveRoom, seat_choice: SideChoice, token: str | None) -> ColorName | None:
        occupied = {player.seat for player in room.players.values() if player.seat is not None}
        reserved_host = ColorName(room.details["host_side"])
        if token == room.details.get("host_token"):
            if reserved_host not in occupied:
                return reserved_host
            return None
        if seat_choice == SideChoice.random:
            for side in (ColorName.white, ColorName.black):
                if side not in occupied and side != reserved_host:
                    return side
            if reserved_host not in occupied:
                return reserved_host
            return None
        desired = ColorName(seat_choice.value)
        if desired == reserved_host and token != room.details.get("host_token") and desired not in occupied:
            other = opposite_color(desired)
            return other if other not in occupied else None
        if desired not in occupied:
            return desired
        other = opposite_color(desired)
        return other if other not in occupied else None

    def _generate_room_code(self) -> str:
        alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
        while True:
            code = "".join(random.choice(alphabet) for _ in range(6))
            if code in self.rooms:
                continue
            with self.session_factory() as session:
                exists = session.scalar(select(GameRecord.id).where(GameRecord.room_code == code))
            if exists is None:
                return code

    def _room_is_active(self, room: LiveRoom) -> bool:
        if room.board.is_game_over() or flagged_winner(room.details):
            return False
        return len([player for player in room.players.values() if player.seat is not None]) >= 2

    def _clock_expired(self, room: LiveRoom) -> bool:
        snapshot = charge_active_clock(room.details, active=self._room_is_active(room))
        return bool(snapshot and snapshot.flagged is not None)
