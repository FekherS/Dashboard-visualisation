from collections.abc import Callable
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import ApiLog


SessionFactory = Callable[[], Session]


def add_api_log(
    db: Session,
    api: str,
    action: str,
    message: str,
    level: str = "INFO",
) -> ApiLog:
    entry = ApiLog(
        timestamp=datetime.now(timezone.utc).isoformat(),
        api=api,
        action=action,
        level=level,
        message=message,
    )
    db.add(entry)
    return entry


def record_api_log(
    session_factory: SessionFactory,
    api: str,
    action: str,
    message: str,
    level: str = "INFO",
) -> None:
    with session_factory() as db:
        with db.begin():
            add_api_log(db, api, action, message, level)
