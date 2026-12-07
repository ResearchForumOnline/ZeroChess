from app.domain.schemas import ColorName, DifficultyPreset, GameMode, GameStatus, GameVariant
from app.services.analysis import build_coaching, build_game_state, create_starting_board


def test_zero_shift_is_chess960_ready():
    board = create_starting_board(GameVariant.zero_shift)
    assert board.chess960 is True


def test_coaching_produces_safe_moves_for_side_to_move():
    board = create_starting_board(GameVariant.zero_classic)
    coaching = build_coaching(board, ColorName.white, DifficultyPreset.learner)
    assert coaching.safe_moves
    assert coaching.headline


def test_game_state_serializes_board_and_players():
    board = create_starting_board(GameVariant.classic)
    state = build_game_state(
        game_id="game123",
        mode=GameMode.zero_solo,
        variant=GameVariant.classic,
        status=GameStatus.active,
        board=board,
        move_history=[],
        players=[{"name": "You", "seat": "white", "connected": True, "is_host": True}],
        perspective=ColorName.white,
        your_color=ColorName.white,
    )
    assert len(state.pieces) == 32
    assert state.players[0].name == "You"


def test_health_exposes_oracle_flags():
    from fastapi.testclient import TestClient

    from app.db.session import init_db
    from app.main import app

    init_db()
    with TestClient(app) as client:
        response = client.get("/api/health")
        assert response.status_code == 200
        payload = response.json()
        assert "coach_oracle_enabled" in payload
        assert "ops_oracle_enabled" in payload
