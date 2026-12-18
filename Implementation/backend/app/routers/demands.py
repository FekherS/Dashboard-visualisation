from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app.audit import add_api_log
from app.database import get_db
from app.ingestion import IngestionValidationError, summarize_measurements
from app.models import (
    Component,
    DataPoint,
    Demand,
    DemandHistory,
    DemandOrigin,
    DemandStatus,
    Project,
    Revision,
    SimulationResult,
    SimulationStatus,
    TriggerMetric,
)
from app.schemas import (
    DemandCreate,
    DemandHistoryRead,
    DemandHistoryRefreshRead,
    DemandRead,
    DemandUpdate,
)


router = APIRouter(prefix="/api", tags=["demands"])
DbSession = Annotated[Session, Depends(get_db)]


def require_record(db: Session, model: type, record_id: int, label: str):
    record = db.get(model, record_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found",
        )
    return record


def _result_summary(
    db: Session,
    simulation_result: SimulationResult,
) -> tuple[SimulationStatus, float, float] | None:
    points = db.scalars(
        select(DataPoint)
        .where(DataPoint.simulation_result_id == simulation_result.id)
        .order_by(DataPoint.freq)
    ).all()
    try:
        return summarize_measurements(
            (point.freq, point.magnitude) for point in points
        )
    except IngestionValidationError:
        return None


def _history_with_current_data(
    db: Session,
    demand: Demand,
    history: DemandHistory,
) -> dict:
    simulation_result = db.scalar(
        select(SimulationResult).where(
            SimulationResult.revision_id == history.revision_id,
            SimulationResult.component_id == demand.component_id,
        )
    )
    current_result = None
    current_peak_magnitude = None
    current_associated_peak_freq = None
    if simulation_result is not None:
        summary = _result_summary(db, simulation_result)
        if summary is not None:
            (
                current_result,
                current_peak_magnitude,
                current_associated_peak_freq,
            ) = summary

    return {
        "id": history.id,
        "demand_id": history.demand_id,
        "revision_id": history.revision_id,
        "result": history.result,
        "peak_magnitude": history.peak_magnitude,
        "associated_peak_freq": history.associated_peak_freq,
        "current_result": current_result,
        "current_peak_magnitude": current_peak_magnitude,
        "current_associated_peak_freq": current_associated_peak_freq,
        "matches_current_data": (
            current_result is not None
            and history.result == current_result
            and history.peak_magnitude == current_peak_magnitude
            and history.associated_peak_freq == current_associated_peak_freq
        ),
    }


def _list_history(db: Session, demand: Demand) -> list[dict]:
    records = db.scalars(
        select(DemandHistory)
        .where(DemandHistory.demand_id == demand.id)
        .join(Revision)
        .order_by(Revision.seq_number.desc())
    ).all()
    return [
        _history_with_current_data(db, demand, record)
        for record in records
    ]


def _latest_results_by_component(
    db: Session,
    component_ids: set[int],
) -> dict[int, tuple[SimulationResult, int]]:
    if not component_ids:
        return {}

    latest_revisions = (
        select(
            SimulationResult.component_id.label("component_id"),
            func.max(Revision.seq_number).label("seq_number"),
        )
        .join(Revision, SimulationResult.revision_id == Revision.id)
        .where(SimulationResult.component_id.in_(component_ids))
        .group_by(SimulationResult.component_id)
        .subquery()
    )
    rows = db.execute(
        select(SimulationResult, Revision.seq_number)
        .join(Revision, SimulationResult.revision_id == Revision.id)
        .join(
            latest_revisions,
            and_(
                latest_revisions.c.component_id == SimulationResult.component_id,
                latest_revisions.c.seq_number == Revision.seq_number,
            ),
        )
    ).all()
    return {
        simulation_result.component_id: (simulation_result, revision_number)
        for simulation_result, revision_number in rows
    }


def _demand_reads_with_latest_data(
    db: Session,
    demands: list[Demand],
) -> list[DemandRead]:
    latest_results = _latest_results_by_component(
        db,
        {demand.component_id for demand in demands},
    )
    demand_reads = []
    for demand in demands:
        demand_read = DemandRead.model_validate(demand)
        latest = latest_results.get(demand.component_id)
        if latest is not None:
            simulation_result, revision_number = latest
            demand_read = demand_read.model_copy(update={
                "latest_revision_number": revision_number,
                "latest_result": simulation_result.result,
                "latest_peak_magnitude": simulation_result.peak_magnitude,
                "latest_peak_frequency": simulation_result.peak_freq,
            })
        demand_reads.append(demand_read)
    return demand_reads


@router.get("/demands", response_model=list[DemandRead])
def list_demands(
    db: DbSession,
    demand_status: DemandStatus | Literal["not_closed"] | None = Query(
        default=None,
        alias="status",
    ),
    component_id: int | None = None,
    project_id: int | None = None,
) -> list[DemandRead]:
    query = select(Demand).order_by(Demand.id.desc())
    if demand_status == "not_closed":
        query = query.where(Demand.status != DemandStatus.RESOLVED)
    elif demand_status is not None:
        query = query.where(Demand.status == demand_status)
    if component_id is not None:
        query = query.where(Demand.component_id == component_id)
    if project_id is not None:
        query = query.where(Demand.project_id == project_id)
    demands = list(db.scalars(query).all())
    return _demand_reads_with_latest_data(db, demands)


@router.post(
    "/demands",
    response_model=DemandRead,
    status_code=status.HTTP_201_CREATED,
)
def create_demand(payload: DemandCreate, db: DbSession) -> DemandRead:
    component = require_record(db, Component, payload.component_id, "Component")
    project = require_record(db, Project, component.project_id, "Project")
    if payload.project_id is not None and payload.project_id != project.id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The demand project and component must belong together",
        )
    revision = require_record(
        db,
        Revision,
        payload.started_revision_id,
        "Revision",
    )
    if revision.project_id != project.id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The demand component and source revision must belong to the same project",
        )

    simulation_results = list(
        db.scalars(
            select(SimulationResult)
            .join(Revision)
            .options(selectinload(SimulationResult.data_points))
            .where(
                SimulationResult.component_id == component.id,
                Revision.project_id == project.id,
                Revision.seq_number >= revision.seq_number,
            )
            .order_by(Revision.seq_number)
        ).all()
    )
    source_result = next(
        (
            result for result in simulation_results
            if result.revision_id == revision.id
        ),
        None,
    )
    trigger_details = {}
    if payload.origin_type == DemandOrigin.FINDING:
        if source_result is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="A failure demand requires component data in the selected revision",
            )
        try:
            source_status, peak_magnitude, peak_freq = summarize_measurements(
                (point.freq, point.magnitude)
                for point in source_result.data_points
            )
        except IngestionValidationError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"The selected revision cannot be assessed: {error}",
            ) from error
        if source_status != SimulationStatus.FAIL:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Failure trigger is only available for a failing component",
            )
        trigger_details = {
            "trigger_metric": TriggerMetric.MAGNITUDE,
            "trigger_value": peak_magnitude,
            "trigger_freq": peak_freq,
            "trigger_limit": 15,
        }

    demand = Demand(
        component_id=component.id,
        project_id=project.id,
        short_description=payload.short_description,
        long_description=payload.long_description,
        origin_type=payload.origin_type,
        started_revision_id=revision.id,
        status=payload.status,
        **trigger_details,
    )
    db.add(demand)
    db.flush()

    for result in simulation_results:
        try:
            result_status, peak_magnitude, peak_freq = summarize_measurements(
                (point.freq, point.magnitude)
                for point in result.data_points
            )
        except IngestionValidationError as error:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Cannot seed demand history from revision "
                    f"{result.revision.seq_number}: {error}"
                ),
            ) from error
        db.add(
            DemandHistory(
                demand_id=demand.id,
                revision_id=result.revision_id,
                result=result_status,
                peak_magnitude=peak_magnitude,
                associated_peak_freq=peak_freq,
            )
        )
    add_api_log(
        db,
        api="/api/demands",
        action="demand.create",
        message=(
            f"Demand {demand.id} created for project {project.id}, "
            f"component {component.id}, revision {revision.seq_number} "
            f"({payload.origin_type.value} trigger)."
        ),
    )
    db.commit()
    db.refresh(demand)
    return _demand_reads_with_latest_data(db, [demand])[0]


@router.get("/demands/{demand_id}", response_model=DemandRead)
def get_demand(demand_id: int, db: DbSession) -> DemandRead:
    demand = require_record(db, Demand, demand_id, "Demand")
    return _demand_reads_with_latest_data(db, [demand])[0]


@router.patch("/demands/{demand_id}", response_model=DemandRead)
def update_demand(
    demand_id: int,
    payload: DemandUpdate,
    db: DbSession,
) -> DemandRead:
    demand = require_record(db, Demand, demand_id, "Demand")
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(demand, field, value)
    add_api_log(
        db,
        api="/api/demands/{demand_id}",
        action="demand.update",
        message=(
            f"Demand {demand.id} updated fields: "
            f"{', '.join(changes) if changes else 'none'}."
        ),
    )
    db.commit()
    db.refresh(demand)
    return _demand_reads_with_latest_data(db, [demand])[0]


@router.get(
    "/demands/{demand_id}/history",
    response_model=list[DemandHistoryRead],
)
def list_demand_history(demand_id: int, db: DbSession) -> list[dict]:
    demand = require_record(db, Demand, demand_id, "Demand")
    return _list_history(db, demand)


@router.post(
    "/demands/{demand_id}/history/refresh",
    response_model=DemandHistoryRefreshRead,
)
def refresh_demand_history(
    demand_id: int,
    db: DbSession,
) -> DemandHistoryRefreshRead:
    demand = require_record(db, Demand, demand_id, "Demand")
    start_revision = (
        db.get(Revision, demand.started_revision_id)
        if demand.started_revision_id is not None
        else None
    )
    query = (
        select(SimulationResult)
        .join(Revision)
        .options(selectinload(SimulationResult.data_points))
        .where(
            SimulationResult.component_id == demand.component_id,
            Revision.project_id == demand.project_id,
        )
        .order_by(Revision.seq_number)
    )
    if start_revision is not None:
        query = query.where(Revision.seq_number >= start_revision.seq_number)
    simulation_results = db.scalars(query).all()

    added_count = 0
    updated_count = 0
    for result in simulation_results:
        try:
            current_result, peak_magnitude, peak_freq = summarize_measurements(
                (point.freq, point.magnitude)
                for point in result.data_points
            )
        except IngestionValidationError as error:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Cannot refresh history from revision "
                    f"{result.revision.seq_number}: {error}"
                ),
            ) from error

        history = db.scalar(
            select(DemandHistory).where(
                DemandHistory.demand_id == demand.id,
                DemandHistory.revision_id == result.revision_id,
            )
        )
        if history is None:
            db.add(
                DemandHistory(
                    demand_id=demand.id,
                    revision_id=result.revision_id,
                    result=current_result,
                    peak_magnitude=peak_magnitude,
                    associated_peak_freq=peak_freq,
                )
            )
            added_count += 1
        elif (
            history.result != current_result
            or history.peak_magnitude != peak_magnitude
            or history.associated_peak_freq != peak_freq
        ):
            history.result = current_result
            history.peak_magnitude = peak_magnitude
            history.associated_peak_freq = peak_freq
            updated_count += 1

    add_api_log(
        db,
        api="/api/demands/{demand_id}/history/refresh",
        action="demand.history.refresh",
        message=(
            f"Demand {demand.id} history refreshed: {added_count} added, "
            f"{updated_count} updated."
        ),
    )
    db.commit()
    db.refresh(demand)
    return DemandHistoryRefreshRead(
        history=_list_history(db, demand),
        added_count=added_count,
        updated_count=updated_count,
    )
