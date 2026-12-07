from __future__ import annotations

import random
from datetime import datetime, timezone
from typing import Any

import chess

from app.domain.schemas import (
    CoachingSummary,
    ClockState,
    ColorName,
    DifficultyPreset,
    GameMode,
    GameState,
    GameStatus,
    GameVariant,
    MoveOption,
    MoveRecord,
    PlayerView,
    PieceView,
)


PIECE_NAMES = {
    chess.PAWN: "pawn",
    chess.KNIGHT: "knight",
    chess.BISHOP: "bishop",
    chess.ROOK: "rook",
    chess.QUEEN: "queen",
    chess.KING: "king",
}
PIECE_VALUES = {
    chess.PAWN: 1.0,
    chess.KNIGHT: 3.2,
    chess.BISHOP: 3.3,
    chess.ROOK: 5.2,
    chess.QUEEN: 9.4,
    chess.KING: 0.0,
}
CURATED_CHESS960 = [0, 54, 112, 241, 330, 518, 734, 959]
CENTER_SQUARES = {chess.D4, chess.E4, chess.D5, chess.E5}
EXTENDED_CENTER = {
    chess.C3,
    chess.D3,
    chess.E3,
    chess.F3,
    chess.C4,
    chess.D4,
    chess.E4,
    chess.F4,
    chess.C5,
    chess.D5,
    chess.E5,
    chess.F5,
    chess.C6,
    chess.D6,
    chess.E6,
    chess.F6,
}
HOME_SQUARES = {
    ColorName.white: {
        "king": chess.E1,
        "queen": chess.D1,
        "knights": {chess.B1, chess.G1},
        "bishops": {chess.C1, chess.F1},
    },
    ColorName.black: {
        "king": chess.E8,
        "queen": chess.D8,
        "knights": {chess.B8, chess.G8},
        "bishops": {chess.C8, chess.F8},
    },
}


def color_name(color: bool) -> ColorName:
    return ColorName.white if color == chess.WHITE else ColorName.black


def opposite_color(color: ColorName) -> ColorName:
    return ColorName.black if color == ColorName.white else ColorName.white


def create_starting_board(variant: GameVariant) -> chess.Board:
    if variant == GameVariant.zero_shift:
        board = chess.Board.from_chess960_pos(random.choice(CURATED_CHESS960))
        board.chess960 = True
        return board
    return chess.Board()


def restore_board(fen: str, *, chess960: bool = False) -> chess.Board:
    return chess.Board(fen=fen, chess960=chess960)


def board_piece_views(board: chess.Board) -> list[PieceView]:
    pieces = []
    for square, piece in sorted(board.piece_map().items()):
        pieces.append(
            PieceView(
                square=chess.square_name(square),
                kind=PIECE_NAMES[piece.piece_type],
                color=color_name(piece.color),
            )
        )
    return pieces


def attacked_squares(board: chess.Board, color: ColorName) -> list[str]:
    bit_color = chess.WHITE if color == ColorName.white else chess.BLACK
    output: set[str] = set()
    for square in chess.SQUARES:
        if board.color_at(square) == bit_color:
            for target in board.attacks(square):
                output.add(chess.square_name(target))
    return sorted(output)


def move_to_option(board: chess.Board, move: chess.Move, note: str | None = None) -> MoveOption:
    piece = board.piece_at(move.from_square)
    return MoveOption(
        uci=move.uci(),
        san=board.san(move),
        from_square=chess.square_name(move.from_square),
        to_square=chess.square_name(move.to_square),
        piece=PIECE_NAMES[piece.piece_type] if piece else "piece",
        capture=board.is_capture(move),
        promotion=PIECE_NAMES[move.promotion] if move.promotion else None,
        note=note,
    )


def move_to_record(board: chess.Board, move: chess.Move) -> MoveRecord:
    option = move_to_option(board, move)
    mover = color_name(board.turn)
    after = board.copy(stack=True)
    after.push(move)
    return MoveRecord(
        **option.model_dump(),
        ply=after.ply(),
        player=mover,
        fen_after=after.fen(),
        timestamp=datetime.now(timezone.utc),
        check=after.is_check(),
        checkmate=after.is_checkmate(),
    )


def evaluate_material(board: chess.Board, perspective: ColorName) -> float:
    score = 0.0
    for piece in board.piece_map().values():
        direction = 1.0 if color_name(piece.color) == perspective else -1.0
        score += PIECE_VALUES[piece.piece_type] * direction
    return score


def evaluate_position(board: chess.Board, perspective: ColorName) -> float:
    score = evaluate_material(board, perspective)
    perspective_bool = chess.WHITE if perspective == ColorName.white else chess.BLACK
    enemy_bool = not perspective_bool
    center_control = 0
    for square in CENTER_SQUARES:
        if board.is_attacked_by(perspective_bool, square):
            center_control += 1
        if board.is_attacked_by(enemy_bool, square):
            center_control -= 1
    score += center_control * 0.18
    if board.turn == perspective_bool:
        score += len(list(board.legal_moves)) * 0.012
    if board.is_check():
        if board.turn == perspective_bool:
            score -= 0.55
        else:
            score += 0.55
    return score


def score_candidate_moves(board: chess.Board, perspective: ColorName) -> list[tuple[chess.Move, str, float]]:
    ranked: list[tuple[chess.Move, str, float]] = []
    moving_color = color_name(board.turn)
    for move in board.legal_moves:
        note_bits: list[str] = []
        piece = board.piece_at(move.from_square)
        simulated = board.copy(stack=True)
        simulated.push(move)
        score = evaluate_position(simulated, perspective)
        if move.to_square in CENTER_SQUARES:
            score += 0.35
            note_bits.append("claims the center")
        elif move.to_square in EXTENDED_CENTER and piece and piece.piece_type in {chess.KNIGHT, chess.BISHOP}:
            score += 0.18
            note_bits.append("improves development")
        if board.is_capture(move):
            captured = board.piece_at(move.to_square)
            if captured is not None:
                score += PIECE_VALUES[captured.piece_type] * 0.25
                note_bits.append("wins material")
        if simulated.is_check():
            score += 0.4
            note_bits.append("gives check")
        if piece and piece.piece_type == chess.QUEEN and board.fullmove_number < 8:
            score -= 0.25
            note_bits.append("brings the queen out early")
        defenders = len(simulated.attackers(board.turn, move.to_square))
        attackers = len(simulated.attackers(not board.turn, move.to_square))
        if piece and attackers > defenders and PIECE_VALUES[piece.piece_type] >= 3:
            score -= 0.42
            note_bits.append("lands on a pressured square")
        if board.is_castling(move):
            score += 0.5
            note_bits.append("improves king safety")
        if moving_color != perspective:
            score *= -1
        ranked.append((move, ", ".join(note_bits) if note_bits else "solid and flexible", score))
    ranked.sort(key=lambda item: item[2], reverse=True)
    return ranked


def opening_tips(board: chess.Board, perspective: ColorName) -> tuple[list[str], list[str]]:
    tips: list[str] = []
    warnings: list[str] = []
    side_bool = chess.WHITE if perspective == ColorName.white else chess.BLACK
    home = HOME_SQUARES[perspective]
    if board.fullmove_number <= 10:
        minors_home = 0
        for square in home["knights"] | home["bishops"]:
            piece = board.piece_at(square)
            if piece and piece.color == side_bool:
                minors_home += 1
        if minors_home >= 3:
            tips.append("Develop your knights and bishops before launching repeated flank pawn pushes.")
        queen_square = next(
            (
                square
                for square, piece in board.piece_map().items()
                if piece.color == side_bool and piece.piece_type == chess.QUEEN
            ),
            None,
        )
        if queen_square is not None and queen_square != home["queen"]:
            warnings.append("Your queen is already out. Keep it safe so it does not get chased around.")
        king_square = board.king(side_bool)
        if king_square == home["king"] and board.fullmove_number >= 6:
            tips.append("Look for a safe moment to castle to improve king safety.")
    center_pawns = {chess.D2, chess.E2} if perspective == ColorName.white else {chess.D7, chess.E7}
    unmoved_center = 0
    for square in center_pawns:
        piece = board.piece_at(square)
        if piece and piece.color == side_bool and piece.piece_type == chess.PAWN:
            unmoved_center += 1
    if unmoved_center == 2:
        tips.append("Center pawns are still home. Advancing one can open space for your pieces.")
    return tips, warnings


def build_coaching(
    board: chess.Board,
    perspective: ColorName | None,
    difficulty: DifficultyPreset,
    feedback: str | None = None,
) -> CoachingSummary:
    perspective = perspective or color_name(board.turn)
    tips, warnings = opening_tips(board, perspective)
    safe_moves: list[MoveOption] = []
    headline = "Keep the board calm and readable."
    summary = "The overlays are tuned for beginners: legal moves, danger zones, and simple coaching."

    if board.is_checkmate():
        winner = opposite_color(color_name(board.turn))
        headline = f"{winner.value.title()} wins by checkmate."
        summary = "The king has no legal escape. Review the replay to see which lane collapsed first."
    elif board.is_stalemate():
        headline = "The game is drawn by stalemate."
        summary = "The side to move has no legal moves, but the king is not in check."
    elif board.is_check():
        if board.turn == (chess.WHITE if perspective == ColorName.white else chess.BLACK):
            headline = "Your king is in check."
            summary = "Start with forcing replies: capture the attacker, block the line, or move the king."
            warnings.insert(0, "Only legal check responses are available right now.")
        else:
            headline = "Your pressure is working."
            summary = "The opponent is in check, so keep an eye on forcing follow-ups rather than flashy moves."
    else:
        turn_name = color_name(board.turn).value.title()
        headline = f"{turn_name} to move."
        summary = "Focus on king safety, piece activity, and staying off heavily attacked squares."

    if feedback:
        tips.insert(0, feedback)

    if board.turn == (chess.WHITE if perspective == ColorName.white else chess.BLACK) and not board.is_game_over():
        ranked = score_candidate_moves(board, perspective)
        safe_moves = [move_to_option(board, move, note=note) for move, note, _ in ranked[:3]]
        if difficulty == DifficultyPreset.learner and safe_moves:
            tips.append("Learner mode prefers sturdy moves over sharp engine lines.")

    return CoachingSummary(
        headline=headline,
        summary=summary,
        tips=tips[:5],
        warnings=warnings[:4],
        safe_moves=safe_moves,
    )


def winner_from_board(board: chess.Board) -> str | None:
    if not board.is_game_over():
        return None
    if board.is_checkmate():
        return opposite_color(color_name(board.turn)).value
    return "draw"


def build_game_state(
    *,
    game_id: str,
    mode: GameMode,
    variant: GameVariant,
    status: GameStatus,
    board: chess.Board,
    move_history: list[dict[str, Any]],
    players: list[dict[str, Any]] | None = None,
    perspective: ColorName | None = None,
    your_color: ColorName | None = None,
    room_code: str | None = None,
    difficulty: DifficultyPreset = DifficultyPreset.learner,
    feedback: str | None = None,
    clock: ClockState | None = None,
    winner_override: str | None = None,
) -> GameState:
    parsed_history = [MoveRecord.model_validate(item) for item in move_history]
    coaching = build_coaching(board, perspective, difficulty, feedback=feedback)
    current_status = status
    if board.is_game_over():
        current_status = GameStatus.finished
    elif clock and clock.flagged is not None:
        current_status = GameStatus.finished
    elif room_code and len([player for player in players or [] if player.get("seat")]) < 2:
        current_status = GameStatus.waiting
    else:
        current_status = GameStatus.active

    winner = winner_override or winner_from_board(board)

    return GameState(
        game_id=game_id,
        mode=mode,
        variant=variant,
        status=current_status,
        fen=board.fen(),
        turn=color_name(board.turn),
        you_are=your_color,
        room_code=room_code,
        winner=winner,
        is_chess960=board.chess960,
        in_check=board.is_check(),
        is_checkmate=board.is_checkmate(),
        is_stalemate=board.is_stalemate(),
        pieces=board_piece_views(board),
        legal_moves=[move_to_option(board, move) for move in board.legal_moves],
        move_history=parsed_history,
        attacked_by_white=attacked_squares(board, ColorName.white),
        attacked_by_black=attacked_squares(board, ColorName.black),
        coaching=coaching,
        players=[PlayerView.model_validate(player) for player in players or []],
        last_move=parsed_history[-1] if parsed_history else None,
        replay_ready=bool(move_history),
        clock=clock,
    )
