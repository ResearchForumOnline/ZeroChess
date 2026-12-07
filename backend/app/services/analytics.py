from __future__ import annotations

from uuid import uuid4

from sqlalchemy.orm import Session

from app.db.models import AnalyticsEvent
from app.domain.schemas import AnalyticsEventIn


class AnalyticsService:
    def __init__(self, session: Session):
        self.session = session

    def record(self, payload: AnalyticsEventIn) -> None:
        event = AnalyticsEvent(
            id=uuid4().hex[:24],
            event=payload.event,
            session_id=payload.session_id,
            game_id=payload.game_id,
            room_code=payload.room_code,
            payload=payload.metadata,
        )
        self.session.add(event)
        self.session.commit()
