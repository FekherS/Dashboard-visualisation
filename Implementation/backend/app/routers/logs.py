from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiLog
from app.schemas import ApiLogPage


router = APIRouter(prefix="/api", tags=["logs"])
DbSession = Annotated[Session, Depends(get_db)]


@router.get("/logs", response_model=ApiLogPage)
def list_api_logs(
    db: DbSession,
    api: Annotated[str | None, Query(max_length=160)] = None,
    action: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict:
    filters = []
    if api is not None:
        filters.append(ApiLog.api == api)
    if action is not None:
        filters.append(ApiLog.action == action)

    query = select(ApiLog)
    count_query = select(func.count()).select_from(ApiLog)
    if filters:
        query = query.where(*filters)
        count_query = count_query.where(*filters)

    entries = db.scalars(
        query.order_by(ApiLog.timestamp.desc(), ApiLog.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "entries": list(entries),
        "total": db.scalar(count_query) or 0,
        "apis": list(db.scalars(select(ApiLog.api).distinct().order_by(ApiLog.api))),
        "actions": list(
            db.scalars(
                select(ApiLog.action).distinct().order_by(ApiLog.action)
            )
        ),
    }
