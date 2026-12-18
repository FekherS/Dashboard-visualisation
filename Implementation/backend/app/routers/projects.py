from typing import Annotated, TypeVar

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, selectinload

from app.audit import add_api_log
from app.database import get_db
from app.models import (
    Base,
    Component,
    DataPoint,
    Demand,
    DemandStatus,
    Project,
    Revision,
    SimulationResult,
    SimulationStatus,
)
from app.schemas import (
    ComponentRead,
    ComponentAnalysisRead,
    DataPointRead,
    ProjectArchiveUpdate,
    ProjectDashboardRead,
    ProjectRead,
    RevisionAnalysisRead,
    RevisionRead,
    RevisionSummaryRead,
    SimulationResultRead,
)


router = APIRouter(tags=["projects", "simulation"])
DbSession = Annotated[Session, Depends(get_db)]
Record = TypeVar("Record", bound=Base)


def require_record(
    db: Session,
    model: type[Record],
    record_id: int,
    label: str,
) -> Record:
    record = db.get(model, record_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found",
        )
    return record


def revision_snapshot(db: Session, revision: Revision) -> dict:
    components = db.scalars(
        select(Component)
        .where(Component.project_id == revision.project_id)
        .order_by(func.lower(Component.name), Component.name)
    ).all()
    results = db.scalars(
        select(SimulationResult)
        .where(SimulationResult.revision_id == revision.id)
        .options(selectinload(SimulationResult.data_points))
    ).all()
    result_by_component = {result.component_id: result for result in results}

    return {
        "revision": revision,
        "components": [
            {
                "component": component,
                "result": result_by_component.get(component.id),
                "data_points": sorted(
                    result_by_component[component.id].data_points,
                    key=lambda point: point.freq,
                )
                if component.id in result_by_component
                else [],
            }
            for component in components
        ],
    }


@router.get("/api/dashboard", response_model=list[ProjectDashboardRead])
def get_dashboard(db: DbSession) -> list[dict]:
    query = (
        select(Project)
        .options(
            selectinload(Project.components),
            selectinload(Project.revisions)
            .selectinload(Revision.simulation_results)
            .selectinload(SimulationResult.data_points),
        )
        .order_by(Project.archived.asc(), func.lower(Project.name), Project.name)
    )
    projects = db.scalars(query).all()

    return [
        {
            "id": project.id,
            "name": project.name,
            "archived": project.archived,
            "components": [
                {
                    "id": component.id,
                    "project_id": component.project_id,
                    "name": component.name,
                }
                for component in sorted(
                    project.components,
                    key=lambda row: (row.name.casefold(), row.name),
                )
            ],
            "revisions": [
                {
                    "id": revision.id,
                    "project_id": revision.project_id,
                    "seq_number": revision.seq_number,
                    "hash": revision.hash,
                    "simulation_results": [
                        {
                            "id": result.id,
                            "revision_id": result.revision_id,
                            "component_id": result.component_id,
                            "result": result.result,
                            "peak_magnitude": result.peak_magnitude,
                            "peak_freq": result.peak_freq,
                            "data_points": [
                                {
                                    "id": point.id,
                                    "simulation_result_id": point.simulation_result_id,
                                    "freq": point.freq,
                                    "magnitude": point.magnitude,
                                }
                                for point in sorted(
                                    result.data_points,
                                    key=lambda row: row.freq,
                                )
                            ],
                        }
                        for result in sorted(
                            revision.simulation_results,
                            key=lambda row: row.component_id,
                        )
                    ],
                }
                for revision in sorted(project.revisions, key=lambda row: row.seq_number)
            ],
        }
        for project in projects
    ]


@router.get("/api/projects", response_model=list[ProjectRead])
def list_projects(
    db: DbSession,
    include_archived: bool = Query(default=False),
) -> list[Project]:
    query = select(Project).order_by(
        Project.archived.asc(),
        func.lower(Project.name),
        Project.name,
    )
    if not include_archived:
        query = query.where(Project.archived.is_(False))
    return list(db.scalars(query).all())


@router.get("/api/projects/{project_id}", response_model=ProjectRead)
def get_project(project_id: int, db: DbSession) -> Project:
    return require_record(db, Project, project_id, "Project")


@router.patch(
    "/api/projects/{project_id}/archive",
    response_model=ProjectRead,
)
def set_project_archived(
    project_id: int,
    payload: ProjectArchiveUpdate,
    db: DbSession,
) -> Project:
    project = require_record(db, Project, project_id, "Project")
    project.archived = payload.archived
    add_api_log(
        db,
        api="/api/projects/{project_id}/archive",
        action="project.archive",
        message=f"Project {project.id} archived={project.archived}.",
    )
    db.commit()
    db.refresh(project)
    return project


@router.get("/api/projects/{project_id}/components", response_model=list[ComponentRead])
def list_components(
    project_id: int,
    db: DbSession,
) -> list[Component]:
    require_record(db, Project, project_id, "Project")
    query = (
        select(Component)
        .where(Component.project_id == project_id)
        .order_by(Component.id)
    )
    return list(db.scalars(query).all())


@router.get("/api/components/{component_id}", response_model=ComponentRead)
def get_component(component_id: int, db: DbSession) -> Component:
    return require_record(db, Component, component_id, "Component")


@router.get(
    "/api/components/{component_id}/analysis",
    response_model=ComponentAnalysisRead,
)
def get_component_analysis(component_id: int, db: DbSession) -> dict:
    component = require_record(db, Component, component_id, "Component")
    project = require_record(db, Project, component.project_id, "Project")
    revisions = db.scalars(
        select(Revision)
        .where(Revision.project_id == project.id)
        .order_by(Revision.seq_number)
    ).all()
    results = db.scalars(
        select(SimulationResult)
        .where(
            SimulationResult.component_id == component.id,
            SimulationResult.revision_id.in_(
                select(Revision.id).where(Revision.project_id == project.id)
            ),
        )
        .options(selectinload(SimulationResult.data_points))
    ).all()
    result_by_revision = {result.revision_id: result for result in results}
    unresolved_demand_count = db.scalar(
        select(func.count(Demand.id)).where(
            Demand.component_id == component.id,
            Demand.status != DemandStatus.RESOLVED,
        )
    )

    return {
        "project": project,
        "component": component,
        "unresolved_demand_count": unresolved_demand_count or 0,
        "revisions": [
            {
                "revision": revision,
                "result": result_by_revision.get(revision.id),
                "data_points": sorted(
                    result_by_revision[revision.id].data_points,
                    key=lambda point: point.freq,
                )
                if revision.id in result_by_revision
                else [],
            }
            for revision in revisions
        ],
    }


@router.get(
    "/api/projects/{project_id}/revisions",
    response_model=list[RevisionSummaryRead],
)
def list_revisions(project_id: int, db: DbSession) -> list[dict]:
    require_record(db, Project, project_id, "Project")
    query = (
        select(
            Revision,
            func.count(SimulationResult.id).label("component_count"),
            func.count(
                case(
                    (SimulationResult.result == SimulationStatus.FAIL, 1),
                )
            ).label("failed_component_count"),
        )
        .where(Revision.project_id == project_id)
        .outerjoin(SimulationResult, SimulationResult.revision_id == Revision.id)
        .group_by(Revision.id)
        .order_by(Revision.seq_number)
    )
    return [
        {
            "id": revision.id,
            "project_id": revision.project_id,
            "seq_number": revision.seq_number,
            "hash": revision.hash,
            "component_count": component_count,
            "failed_component_count": failed_component_count,
        }
        for revision, component_count, failed_component_count in db.execute(query)
    ]


@router.get("/api/revisions/{revision_id}", response_model=RevisionRead)
def get_revision(revision_id: int, db: DbSession) -> Revision:
    return require_record(db, Revision, revision_id, "Revision")


@router.get(
    "/api/revisions/{revision_id}/analysis",
    response_model=RevisionAnalysisRead,
)
def get_revision_analysis(
    revision_id: int,
    db: DbSession,
    compare_to: int | None = Query(default=None),
) -> dict:
    revision = require_record(db, Revision, revision_id, "Revision")
    comparison = None
    if compare_to is not None:
        comparison = require_record(db, Revision, compare_to, "Revision")
        if comparison.project_id != revision.project_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Revisions can only be compared within the same project",
            )

    project = require_record(db, Project, revision.project_id, "Project")
    return {
        "project": project,
        "primary": revision_snapshot(db, revision),
        "comparison": (
            revision_snapshot(db, comparison)
            if comparison is not None
            else None
        ),
    }


@router.get(
    "/api/revisions/{revision_id}/simulation-results",
    response_model=list[SimulationResultRead],
)
def list_simulation_results(
    revision_id: int,
    db: DbSession,
) -> list[SimulationResult]:
    require_record(db, Revision, revision_id, "Revision")
    query = (
        select(SimulationResult)
        .where(SimulationResult.revision_id == revision_id)
        .order_by(SimulationResult.component_id)
    )
    return list(db.scalars(query).all())


@router.get(
    "/api/simulation-results/{result_id}",
    response_model=SimulationResultRead,
)
def get_simulation_result(result_id: int, db: DbSession) -> SimulationResult:
    return require_record(db, SimulationResult, result_id, "Simulation result")


@router.get(
    "/api/simulation-results/{result_id}/data-points",
    response_model=list[DataPointRead],
)
def list_data_points(result_id: int, db: DbSession) -> list[DataPoint]:
    require_record(db, SimulationResult, result_id, "Simulation result")
    query = (
        select(DataPoint)
        .where(DataPoint.simulation_result_id == result_id)
        .order_by(DataPoint.freq)
    )
    return list(db.scalars(query).all())


@router.get("/api/data-points/{point_id}", response_model=DataPointRead)
def get_data_point(point_id: int, db: DbSession) -> DataPoint:
    return require_record(db, DataPoint, point_id, "Data point")
