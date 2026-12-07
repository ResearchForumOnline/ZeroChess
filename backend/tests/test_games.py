from fastapi.testclient import TestClient

from app.db.base import Base
from app.db.session import engine, init_db
from app.main import app


def make_client() -> TestClient:
    Base.metadata.drop_all(bind=engine)
    init_db()
    return TestClient(app)


def read_until_type(socket, target: str, attempts: int = 5):
    for _ in range(attempts):
        payload = socket.receive_json()
        if payload["type"] == target:
            return payload
    raise AssertionError(f"Did not receive payload type {target}")


def test_solo_game_can_be_created_and_played():
    with make_client() as client:
        response = client.post(
            "/api/solo/new",
            json={"side": "white", "difficulty": "learner", "variant": "zero_classic"},
        )
        assert response.status_code == 200
        state = response.json()
        move = next(item["uci"] for item in state["legal_moves"] if item["uci"].startswith("e2"))
        move_response = client.post(f"/api/solo/{state['game_id']}/move", json={"uci": move})
        assert move_response.status_code == 200
        moved_state = move_response.json()
        assert len(moved_state["move_history"]) >= 2


def test_solo_assist_can_play_for_human_side():
    with make_client() as client:
        state = client.post(
            "/api/solo/new",
            json={"side": "white", "difficulty": "learner", "variant": "zero_classic"},
        ).json()
        response = client.post(f"/api/solo/{state['game_id']}/assist")
        assert response.status_code == 200
        assisted_state = response.json()
        assert len(assisted_state["move_history"]) >= 2


def test_room_ticket_is_returned():
    with make_client() as client:
        response = client.post(
            "/api/rooms",
            json={"host_name": "Host", "mode": "classic_duel", "variant": "classic", "host_side": "white"},
        )
        assert response.status_code == 200
        ticket = response.json()
        assert ticket["room_code"]
        assert ticket["host_token"]


def test_game_oracle_overlay_returns_coaching_payload():
    with make_client() as client:
        state = client.post(
            "/api/solo/new",
            json={"side": "white", "difficulty": "learner", "variant": "zero_classic"},
        ).json()
        response = client.get(f"/api/oracle/games/{state['game_id']}")
        assert response.status_code == 200
        payload = response.json()
        assert payload["coaching"]["headline"]
        assert payload["coaching"]["safe_moves"]
        assert payload["source"] in {"heuristic", "tiny-llm"}


def test_room_websocket_flow_broadcasts_moves():
    with make_client() as client:
        ticket = client.post(
            "/api/rooms",
            json={"host_name": "Host", "mode": "classic_duel", "variant": "classic", "host_side": "white"},
        ).json()
        room_code = ticket["room_code"]
        host_token = ticket["host_token"]

        with client.websocket_connect(
            f"/ws/rooms/{room_code}?name=Host&seat=white&token={host_token}"
        ) as host_socket:
            host_state = read_until_type(host_socket, "state")["state"]
            host_seat = read_until_type(host_socket, "seat")["seat"]
            assert host_seat == "white"
            assert host_state["status"] == "waiting"

            with client.websocket_connect(f"/ws/rooms/{room_code}?name=Guest&seat=black") as guest_socket:
                guest_state = read_until_type(guest_socket, "state")["state"]
                guest_seat = read_until_type(guest_socket, "seat")["seat"]
                assert guest_seat == "black"
                assert guest_state["status"] == "active"

                host_update = read_until_type(host_socket, "state")["state"]
                assert host_update["status"] == "active"

                host_socket.send_json({"type": "move", "uci": "e2e4"})
                host_after_move = read_until_type(host_socket, "state")["state"]
                guest_after_move = read_until_type(guest_socket, "state")["state"]
                assert host_after_move["move_history"][-1]["uci"] == "e2e4"
                assert guest_after_move["move_history"][-1]["uci"] == "e2e4"


def test_room_websocket_auto_move_plays_for_current_seat():
    with make_client() as client:
        ticket = client.post(
            "/api/rooms",
            json={"host_name": "Host", "mode": "classic_duel", "variant": "classic", "host_side": "white"},
        ).json()
        room_code = ticket["room_code"]
        host_token = ticket["host_token"]

        with client.websocket_connect(
            f"/ws/rooms/{room_code}?name=Host&seat=white&token={host_token}"
        ) as host_socket:
            read_until_type(host_socket, "state")
            read_until_type(host_socket, "seat")
            with client.websocket_connect(f"/ws/rooms/{room_code}?name=Guest&seat=black") as guest_socket:
                read_until_type(guest_socket, "state")
                read_until_type(guest_socket, "seat")
                read_until_type(host_socket, "state")

                host_socket.send_json({"type": "auto_move"})
                host_after_move = read_until_type(host_socket, "state")["state"]
                guest_after_move = read_until_type(guest_socket, "state")["state"]
                assert len(host_after_move["move_history"]) == 1
                assert host_after_move["move_history"][-1]["player"] == "white"
                assert guest_after_move["move_history"][-1]["player"] == "white"


def test_commerce_and_operator_routes_are_absent():
    with make_client() as client:
        assert client.get('/api/store').status_code == 404
        assert client.post('/api/store/orders', json={}).status_code == 404
        assert client.get('/api/admin/summary').status_code == 404
        assert client.post('/api/analytics/events', json={}).status_code == 404
