import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import Base
from app.models import (
    ApiLog,
    Component,
    DataPoint,
    Demand,
    DemandHistory,
    DemandStatus,
    Project,
    Revision,
    SimulationResult,
    SimulationStatus,
)
from app.routers.demands import (
    create_demand,
    get_demand,
    list_demand_history,
    list_demands,
    refresh_demand_history,
    update_demand,
)
from app.routers.logs import list_api_logs
from app.routers.projects import (
    get_component_analysis,
    get_revision_analysis,
    list_projects,
    list_revisions,
    set_project_archived,
)
from app.schemas import ApiLogPage, DemandCreate, DemandUpdate, ProjectArchiveUpdate


@pytest.fixture
def db_session():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def add_result(db_session, component, revision, points):
    result = SimulationResult(
        revision_id=revision.id,
        component_id=component.id,
        result=SimulationStatus.PASS,
    )
    db_session.add(result)
    db_session.flush()
    db_session.add_all(
        DataPoint(
            simulation_result_id=result.id,
            freq=frequency,
            magnitude=magnitude,
        )
        for frequency, magnitude in points
    )
    return result


def test_domain_tables_are_registered():
    assert {
        "projects",
        "components",
        "revisions",
        "simulation_results",
        "data_points",
        "demands",
        "demand_history",
        "api_logs",
    }.issubset(Base.metadata.tables)


def test_project_component_revision_defaults_and_uniqueness(db_session):
    project = Project(name="Bracket analysis")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Bracket")
    revision = Revision(project_id=project.id, seq_number=1, hash="abc123")
    db_session.add_all([component, revision])
    db_session.commit()

    assert project.archived is False
    assert not hasattr(component, "archived")

    db_session.add(Component(project_id=project.id, name="Bracket"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    db_session.add(Revision(project_id=project.id, seq_number=1, hash="changed"))
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_demand_schema_enforces_origin_details():
    manual = DemandCreate(
        component_id=1,
        started_revision_id=1,
        short_description="Investigate a new concern",
        origin_type="manual",
    )
    assert manual.status.value == "Open"
    assert manual.long_description == ""

    with pytest.raises(ValidationError):
        DemandCreate(
            project_id=1,
            started_revision_id=1,
            short_description="Project-only demand",
            origin_type="manual",
        )

    with pytest.raises(ValidationError):
        DemandCreate(
            component_id=1,
            started_revision_id=1,
            short_description=" ",
            origin_type="manual",
        )

    with pytest.raises(ValidationError):
        DemandCreate(
            component_id=1,
            started_revision_id=1,
            short_description="Manual demand",
            origin_type="manual",
            trigger_value=16,
        )


def test_demand_model_defaults_to_open(db_session):
    project = Project(name="Test")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    db_session.add(component)
    db_session.flush()
    demand = Demand(
        component_id=component.id,
        project_id=project.id,
        short_description="Manual review",
        origin_type="manual",
    )
    db_session.add(demand)
    db_session.commit()

    assert demand.status.value == "Open"


def test_demand_from_revision_seeds_history_from_that_revision_forward(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revisions = [
        Revision(project_id=project.id, seq_number=seq, hash=f"rev{seq}")
        for seq in (1, 2, 3)
    ]
    db_session.add_all([component, *revisions])
    db_session.flush()
    first_result = add_result(
        db_session,
        component,
        revisions[0],
        [(5, 16), (50, 20)],
    )
    first_result.result = SimulationStatus.FAIL
    first_result.peak_magnitude = 20
    first_result.peak_freq = 50
    latest_result = add_result(
        db_session,
        component,
        revisions[1],
        [(5, 8), (30, 12)],
    )
    latest_result.result = SimulationStatus.PASS
    latest_result.peak_magnitude = 12
    latest_result.peak_freq = 30
    db_session.commit()

    demand = create_demand(
        DemandCreate(
            component_id=component.id,
            project_id=project.id,
            started_revision_id=revisions[0].id,
            short_description="Inspect component response",
            long_description="Review its full response across imported revisions.",
            origin_type="manual",
        ),
        db_session,
    )
    history = list(
        db_session.scalars(
            select(DemandHistory)
            .where(DemandHistory.demand_id == demand.id)
            .join(Revision)
            .order_by(Revision.seq_number)
        )
    )

    assert demand.project_id == project.id
    assert demand.component_id == component.id
    assert demand.short_description == "Inspect component response"
    assert demand.long_description.startswith("Review its full response")
    assert demand.latest_revision_number == 2
    assert demand.latest_result == SimulationStatus.PASS
    assert demand.latest_peak_magnitude == 12
    assert demand.latest_peak_frequency == 30
    assert [(entry.result, entry.peak_magnitude) for entry in history] == [
        (SimulationStatus.FAIL, 20),
        (SimulationStatus.PASS, 12),
    ]
    log_entry = db_session.scalar(
        select(ApiLog).where(ApiLog.action == "demand.create")
    )
    assert log_entry is not None
    assert "component" in log_entry.message


def test_failure_trigger_is_derived_and_only_available_for_failing_data(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revision = Revision(project_id=project.id, seq_number=1, hash="rev1")
    db_session.add_all([component, revision])
    db_session.flush()
    add_result(db_session, component, revision, [(5, 16), (25, 18)])
    db_session.commit()

    demand = create_demand(
        DemandCreate(
            component_id=component.id,
            started_revision_id=revision.id,
            short_description="Follow up on a failed test",
            origin_type="finding",
        ),
        db_session,
    )

    assert demand.trigger_metric.value == "Magnitude"
    assert demand.trigger_value == 18
    assert demand.trigger_freq == 25
    assert demand.trigger_limit == 15


def test_failure_trigger_rejects_a_passing_component(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revision = Revision(project_id=project.id, seq_number=1, hash="rev1")
    db_session.add_all([component, revision])
    db_session.flush()
    add_result(db_session, component, revision, [(5, 10), (25, 14)])
    db_session.commit()

    with pytest.raises(HTTPException) as error:
        create_demand(
            DemandCreate(
                component_id=component.id,
                started_revision_id=revision.id,
                short_description="Invalid failure trigger",
                origin_type="finding",
            ),
            db_session,
        )

    assert error.value.status_code == 422


def test_history_is_read_only_until_explicit_refresh(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revisions = [
        Revision(project_id=project.id, seq_number=seq, hash=f"rev{seq}")
        for seq in (1, 2)
    ]
    db_session.add_all([component, *revisions])
    db_session.flush()
    first_result = add_result(
        db_session,
        component,
        revisions[0],
        [(5, 10), (25, 12)],
    )
    second_result = add_result(
        db_session,
        component,
        revisions[1],
        [(5, 8), (25, 11)],
    )
    demand = Demand(
        component_id=component.id,
        project_id=project.id,
        started_revision_id=revisions[0].id,
        short_description="Review changed values",
        long_description="",
        origin_type="manual",
    )
    db_session.add(demand)
    db_session.flush()
    db_session.add(
        DemandHistory(
            demand_id=demand.id,
            revision_id=revisions[0].id,
            result=SimulationStatus.FAIL,
            peak_magnitude=16,
            associated_peak_freq=25,
        )
    )
    db_session.commit()

    listed = list_demand_history(demand.id, db_session)
    assert listed[0]["matches_current_data"] is False
    assert listed[0]["current_result"] == SimulationStatus.PASS

    refreshed = refresh_demand_history(demand.id, db_session)
    assert refreshed.added_count == 1
    assert refreshed.updated_count == 1
    assert len(refreshed.history) == 2
    assert [entry.revision_id for entry in refreshed.history] == [
        revisions[1].id,
        revisions[0].id,
    ]
    assert all(entry.matches_current_data for entry in refreshed.history)
    assert first_result.id != second_result.id
    log_entry = db_session.scalar(
        select(ApiLog).where(ApiLog.action == "demand.history.refresh")
    )
    assert log_entry is not None


def test_demand_updates_are_logged(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    db_session.add(component)
    db_session.flush()
    demand = Demand(
        component_id=component.id,
        project_id=project.id,
        short_description="Initial description",
        long_description="",
        origin_type="manual",
    )
    db_session.add(demand)
    db_session.commit()

    updated = update_demand(
        demand.id,
        DemandUpdate(
            short_description="Updated description",
            status=DemandStatus.IN_PROGRESS,
        ),
        db_session,
    )
    event = db_session.scalar(
        select(ApiLog).where(ApiLog.action == "demand.update")
    )

    assert updated.short_description == "Updated description"
    assert event is not None
    assert "short_description" in event.message
    assert "status" in event.message


def test_not_closed_demand_filter_includes_open_and_in_progress_only(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    db_session.add(component)
    db_session.flush()
    db_session.add_all(
        Demand(
            component_id=component.id,
            project_id=project.id,
            short_description=status.value,
            long_description="",
            origin_type="manual",
            status=status,
        )
        for status in DemandStatus
    )
    db_session.commit()

    active_demands = list_demands(db_session, demand_status="not_closed")

    assert {demand.status for demand in active_demands} == {
        DemandStatus.OPEN,
        DemandStatus.IN_PROGRESS,
    }


def test_demands_include_latest_component_measurement(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revisions = [
        Revision(project_id=project.id, seq_number=seq, hash=f"rev{seq}")
        for seq in (1, 2)
    ]
    db_session.add_all([component, *revisions])
    db_session.flush()
    first_result = add_result(
        db_session,
        component,
        revisions[0],
        [(5, 10), (25, 12)],
    )
    first_result.result = SimulationStatus.PASS
    first_result.peak_magnitude = 12
    first_result.peak_freq = 25
    latest_result = add_result(
        db_session,
        component,
        revisions[1],
        [(5, 11), (25, 18)],
    )
    latest_result.result = SimulationStatus.FAIL
    latest_result.peak_magnitude = 18
    latest_result.peak_freq = 25
    db_session.add(
        Demand(
            component_id=component.id,
            project_id=project.id,
            started_revision_id=revisions[0].id,
            short_description="Investigate housing",
            long_description="",
            origin_type="manual",
        )
    )
    db_session.commit()

    demands = list_demands(db_session, demand_status=None)

    assert len(demands) == 1
    assert demands[0].latest_revision_number == 2
    assert demands[0].latest_result == SimulationStatus.FAIL
    assert demands[0].latest_peak_magnitude == 18
    assert demands[0].latest_peak_frequency == 25
    single_demand = get_demand(demands[0].id, db_session)
    assert single_demand.latest_revision_number == 2
    assert single_demand.latest_result == SimulationStatus.FAIL
    assert single_demand.latest_peak_magnitude == 18
    assert single_demand.latest_peak_frequency == 25

    updated_demand = update_demand(
        demands[0].id,
        DemandUpdate(status=DemandStatus.IN_PROGRESS),
        db_session,
    )
    assert updated_demand.latest_revision_number == 2
    assert updated_demand.latest_result == SimulationStatus.FAIL
    assert updated_demand.latest_peak_magnitude == 18
    assert updated_demand.latest_peak_frequency == 25


def test_projects_sort_active_first_then_by_name_and_can_be_archived(db_session):
    projects = [
        Project(name="Zeta", archived=False),
        Project(name="Alpha", archived=True),
        Project(name="Beta", archived=False),
    ]
    db_session.add_all(projects)
    db_session.commit()

    ordered = list_projects(db_session, include_archived=True)
    assert [project.name for project in ordered] == ["Beta", "Zeta", "Alpha"]

    archived = set_project_archived(
        projects[0].id,
        ProjectArchiveUpdate(archived=True),
        db_session,
    )
    assert archived.archived is True
    event = db_session.scalar(select(ApiLog))
    assert event is not None
    assert event.action == "project.archive"


def test_api_logs_can_be_filtered_by_api_and_action(db_session):
    db_session.add_all([
        ApiLog(
            api="/api/ingest",
            action="file.failed",
            level="ERROR",
            message="bad.csv: invalid header",
        ),
        ApiLog(
            api="/api/ingest",
            action="file.new",
            message="new.csv: imported",
        ),
        ApiLog(
            api="/api/demands",
            action="demand.create",
            message="Demand 1 created.",
        ),
    ])
    db_session.commit()

    filtered = list_api_logs(
        db_session,
        api="/api/ingest",
        action="file.failed",
        limit=10,
        offset=0,
    )

    assert filtered["total"] == 1
    assert filtered["entries"][0].message == "bad.csv: invalid header"
    assert filtered["apis"] == ["/api/demands", "/api/ingest"]
    assert "file.failed" in filtered["actions"]
    response = ApiLogPage(**filtered)
    assert response.entries[0].timestamp.tzinfo is not None


def test_component_analysis_counts_unresolved_demands(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    component = Component(project_id=project.id, name="Housing")
    revision = Revision(project_id=project.id, seq_number=1, hash="rev1")
    db_session.add_all([component, revision])
    db_session.flush()
    db_session.add_all([
        Demand(
            component_id=component.id,
            project_id=project.id,
            short_description="Open follow-up",
            long_description="",
            origin_type="manual",
            status=DemandStatus.OPEN,
        ),
        Demand(
            component_id=component.id,
            project_id=project.id,
            short_description="In-progress follow-up",
            long_description="",
            origin_type="manual",
            status=DemandStatus.IN_PROGRESS,
        ),
        Demand(
            component_id=component.id,
            project_id=project.id,
            short_description="Resolved follow-up",
            long_description="",
            origin_type="manual",
            status=DemandStatus.RESOLVED,
        ),
    ])
    db_session.commit()

    analysis = get_component_analysis(component.id, db_session)
    assert analysis["project"].id == project.id
    assert analysis["component"].id == component.id
    assert analysis["unresolved_demand_count"] == 2
    assert analysis["revisions"][0]["revision"].seq_number == 1


def test_project_revisions_include_component_and_failed_counts(db_session):
    project = Project(name="Program A")
    db_session.add(project)
    db_session.flush()
    components = [
        Component(project_id=project.id, name="Housing"),
        Component(project_id=project.id, name="Bracket"),
    ]
    revisions = [
        Revision(project_id=project.id, seq_number=1, hash="rev1"),
        Revision(project_id=project.id, seq_number=2, hash="rev2"),
    ]
    db_session.add_all([*components, *revisions])
    db_session.flush()
    db_session.add_all([
        SimulationResult(
            revision_id=revisions[0].id,
            component_id=components[0].id,
            result=SimulationStatus.FAIL,
        ),
        SimulationResult(
            revision_id=revisions[0].id,
            component_id=components[1].id,
            result=SimulationStatus.PASS,
        ),
    ])
    db_session.commit()

    summaries = list_revisions(project.id, db_session)

    assert summaries == [
        {
            "id": revisions[0].id,
            "project_id": project.id,
            "seq_number": 1,
            "hash": "rev1",
            "component_count": 2,
            "failed_component_count": 1,
        },
        {
            "id": revisions[1].id,
            "project_id": project.id,
            "seq_number": 2,
            "hash": "rev2",
            "component_count": 0,
            "failed_component_count": 0,
        },
    ]


def test_revision_comparison_rejects_a_different_project(db_session):
    projects = [Project(name="Program A"), Project(name="Program B")]
    db_session.add_all(projects)
    db_session.flush()
    revisions = [
        Revision(project_id=project.id, seq_number=1, hash=f"rev-{index}")
        for index, project in enumerate(projects)
    ]
    db_session.add_all(revisions)
    db_session.commit()

    with pytest.raises(HTTPException) as error:
        get_revision_analysis(revisions[0].id, db_session, revisions[1].id)

    assert error.value.status_code == 422
