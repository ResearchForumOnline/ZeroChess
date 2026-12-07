from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect

from app.domain.schemas import CreateRoomRequest, RoomTicket, SideChoice


router = APIRouter(tags=["rooms"])


@router.post("/api/rooms", response_model=RoomTicket)
def create_room(payload: CreateRoomRequest, request: Request) -> RoomTicket:
    hub = request.app.state.room_hub
    return hub.create_room(
        payload,
        base_url=request.app.state.settings.frontend_url,
        websocket_base=request.app.state.settings.websocket_base,
    )


@router.get("/api/rooms/{room_code}")
def get_room(room_code: str, request: Request):
    return request.app.state.room_hub.get_room_state(room_code)


@router.websocket("/ws/rooms/{room_code}")
async def room_socket(
    websocket: WebSocket,
    room_code: str,
    name: str = Query("Player"),
    seat: SideChoice = Query(SideChoice.random),
    token: str | None = Query(None),
):
    hub = websocket.app.state.room_hub
    client_id = None
    try:
        client_id, assigned = await hub.connect(
            room_code=room_code,
            websocket=websocket,
            name=name[:24],
            seat_choice=seat,
            token=token,
        )
        await websocket.send_json({"type": "seat", "seat": assigned.value if assigned else None})
        while True:
            message = await websocket.receive_json()
            kind = message.get("type")
            try:
                if kind == "move":
                    await hub.handle_move(room_code, client_id, str(message.get("uci", "")))
                elif kind == "auto_move":
                    await hub.handle_auto_move(room_code, client_id)
                elif kind == "ping":
                    await websocket.send_json({"type": "pong"})
            except HTTPException as exc:
                await websocket.send_json({"type": "error", "detail": exc.detail})
    except WebSocketDisconnect:
        if client_id:
            await hub.disconnect(room_code, client_id)
