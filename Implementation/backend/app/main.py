from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator

from fastapi import FastAPI, HTTPException, status
from sqlalchemy import text

from app.audit import record_api_log
from app.database import SessionLocal, engine, initialize_schema
from app.routers.demands import router as demands_router
from app.routers.logs import router as logs_router
from app.routers.projects import router as projects_router
from app.ingestion import (
    IngestionInProgressError,
    InputDirectoryError,
    synchronize_files,
)
from app.schemas import IngestionReport


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    initialize_schema(engine)
    yield


app = FastAPI(
    title="Engineering Dashboard API",
    description="Simulation data API with on-demand CSV synchronization.",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(projects_router)
app.include_router(demands_router)
app.include_router(logs_router)


@app.post("/api/ingest", response_model=IngestionReport, tags=["ingestion"])
def ingest_data() -> IngestionReport:
    try:
        report = synchronize_files()
        record_api_log(
            SessionLocal,
            api="/api/ingest",
            action="run.completed",
            message=(
                f"Checked {report.total_files} files: {report.new} new, "
                f"{report.changed} changed, {report.unchanged} unchanged, "
                f"{report.failed} failed."
            ),
            level="ERROR" if report.failed else "INFO",
        )
        return report
    except InputDirectoryError as error:
        record_api_log(
            SessionLocal,
            api="/api/ingest",
            action="run.failed",
            message=str(error),
            level="ERROR",
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(error),
        ) from error
    except IngestionInProgressError as error:
        record_api_log(
            SessionLocal,
            api="/api/ingest",
            action="run.rejected",
            message=str(error),
            level="WARNING",
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error


@app.get("/api/health", tags=["health"])
def health_check() -> dict[str, str]:
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}