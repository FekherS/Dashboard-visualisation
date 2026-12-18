import pytest
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import sessionmaker

from app.database import Base, initialize_schema
from app.ingestion import IngestionValidationError, parse_csv, synchronize_files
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


@pytest.fixture
def session_factory(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    yield factory
    engine.dispose()


def csv_content(peak: float) -> str:
    return (
        "Frequency [Hz],Magnitude [mm]\n"
        f"5,2\n50,{peak}\n100,30\n"
    )


def test_ingestion_is_idempotent_updates_changed_files_and_ignores_deletions(
    tmp_path,
    session_factory,
):
    input_dir = tmp_path / "projects"
    csv_path = input_dir / "Program A" / "rev1" / "Bracket.csv"
    csv_path.parent.mkdir(parents=True)
    csv_path.write_text(csv_content(15), encoding="utf-8")

    first = synchronize_files(input_dir, session_factory)
    assert (first.new, first.changed, first.unchanged, first.failed) == (1, 0, 0, 0)
    assert first.files[0].status == "new"

    second = synchronize_files(input_dir, session_factory)
    assert (second.new, second.changed, second.unchanged, second.failed) == (0, 0, 1, 0)

    with session_factory() as db:
        project = db.scalar(select(Project))
        assert project is not None
        assert project.name == "Program A"
        component = db.scalar(select(Component))
        revision = db.scalar(select(Revision))
        result = db.scalar(select(SimulationResult))
        points = list(db.scalars(select(DataPoint).order_by(DataPoint.freq)))
        assert component is not None and component.name == "Bracket"
        assert revision is not None and revision.seq_number == 1
        assert result is not None
        assert result.result == SimulationStatus.PASS
        assert result.peak_magnitude == 15
        assert result.peak_freq == 50
        assert len(points) == 3
        original_hash = result.source_hash

    csv_path.write_text(csv_content(15.1), encoding="utf-8")
    changed = synchronize_files(input_dir, session_factory)
    assert (changed.new, changed.changed, changed.unchanged, changed.failed) == (0, 1, 0, 0)
    assert "fail" in changed.files[0].message

    with session_factory() as db:
        result = db.scalar(select(SimulationResult))
        points = list(db.scalars(select(DataPoint).order_by(DataPoint.freq)))
        assert result is not None and result.source_hash != original_hash
        assert result.result == SimulationStatus.FAIL
        assert result.peak_magnitude == 15.1
        assert points[1].magnitude == 15.1
        last_valid_hash = result.source_hash

    csv_path.write_text("Wrong,Headers\n5,2\n", encoding="utf-8")
    failed = synchronize_files(input_dir, session_factory)
    assert (failed.new, failed.changed, failed.unchanged, failed.failed) == (0, 0, 0, 1)

    with session_factory() as db:
        result = db.scalar(select(SimulationResult))
        assert result is not None and result.source_hash == last_valid_hash
        assert result.result == SimulationStatus.FAIL
        assert db.scalar(select(DataPoint).where(DataPoint.freq == 50)).magnitude == 15.1

    csv_path.unlink()
    after_delete = synchronize_files(input_dir, session_factory)
    assert after_delete.total_files == 0
    with session_factory() as db:
        assert db.scalar(select(SimulationResult)) is not None

        entries = db.scalars(select(ApiLog).order_by(ApiLog.id)).all()
        assert [entry.action for entry in entries] == [
            "file.new",
            "file.unchanged",
            "file.changed",
            "file.failed",
        ]
        assert all(entry.api == "/api/ingest" for entry in entries)


def test_new_ingestion_adds_history_only_for_active_demands(tmp_path, session_factory):
    input_dir = tmp_path / "Inputs"
    csv_path = input_dir / "Program A" / "rev2" / "Housing.csv"
    csv_path.parent.mkdir(parents=True)
    csv_path.write_text(csv_content(12), encoding="utf-8")
    with session_factory() as db:
        project = Project(name="Program A")
        db.add(project)
        db.flush()
        component = Component(project_id=project.id, name="Housing")
        revisions = [
            Revision(project_id=project.id, seq_number=seq, hash=f"rev{seq}")
            for seq in (1, 2)
        ]
        db.add_all([component, *revisions])
        db.flush()
        db.add_all([
            Demand(
                component_id=component.id,
                project_id=project.id,
                started_revision_id=revisions[0].id,
                short_description="Active follow-up",
                long_description="",
                origin_type="manual",
                status=DemandStatus.OPEN,
            ),
            Demand(
                component_id=component.id,
                project_id=project.id,
                started_revision_id=revisions[0].id,
                short_description="Closed follow-up",
                long_description="",
                origin_type="manual",
                status=DemandStatus.RESOLVED,
            ),
        ])
        db.commit()

    imported = synchronize_files(input_dir, session_factory)
    assert imported.new == 1
    with session_factory() as db:
        active = db.scalar(
            select(Demand).where(Demand.short_description == "Active follow-up")
        )
        resolved = db.scalar(
            select(Demand).where(Demand.short_description == "Closed follow-up")
        )
        active_history = db.scalars(
            select(DemandHistory).where(DemandHistory.demand_id == active.id)
        ).all()
        assert len(active_history) == 1
        assert active_history[0].peak_magnitude == 12
        assert db.scalar(
            select(DemandHistory.id).where(DemandHistory.demand_id == resolved.id)
        ) is None

    csv_path.write_text(csv_content(18), encoding="utf-8")
    changed = synchronize_files(input_dir, session_factory)
    assert changed.changed == 1
    with session_factory() as db:
        history = db.scalar(select(DemandHistory))
        assert history is not None
        assert history.peak_magnitude == 12


def test_nested_project_layout_and_invalid_csv_paths_are_reported(
    tmp_path,
    session_factory,
):
    input_dir = tmp_path / "data"
    valid = input_dir / "Program A" / "rev2" / "Housing.csv"
    invalid = input_dir / "random.csv"
    flat_layout = input_dir / "rev3" / "Lens.csv"
    valid.parent.mkdir(parents=True)
    flat_layout.parent.mkdir(parents=True)
    valid.write_text(csv_content(10), encoding="utf-8")
    invalid.write_text(csv_content(10), encoding="utf-8")
    flat_layout.write_text(csv_content(10), encoding="utf-8")

    report = synchronize_files(
        input_dir,
        session_factory,
    )

    assert (report.new, report.failed, report.total_files) == (1, 2, 3)
    assert {file.status for file in report.files} == {"new", "failed"}
    with session_factory() as db:
        project = db.scalar(select(Project))
        assert project is not None and project.name == "Program A"


def test_invalid_or_empty_revisions_do_not_create_project_data(
    tmp_path,
    session_factory,
):
    input_dir = tmp_path / "projects"
    empty_revision = input_dir / "Empty Project" / "rev1"
    empty_revision.mkdir(parents=True)
    (empty_revision / "empty.csv").write_text("", encoding="utf-8")
    invalid_revision = input_dir / "Empty Project" / "rev2"
    invalid_revision.mkdir(parents=True)
    (invalid_revision / "no-assessment-samples.csv").write_text(
        "Frequency [Hz],Magnitude [mm]\n75,1\n",
        encoding="utf-8",
    )
    (input_dir / "No Files" / "rev1").mkdir(parents=True)

    report = synchronize_files(input_dir, session_factory)

    assert (report.new, report.failed, report.total_files) == (0, 2, 2)
    with session_factory() as db:
        assert db.scalar(select(Project)) is None
        assert db.scalar(select(Revision)) is None
        assert db.scalar(select(Component)) is None


@pytest.mark.parametrize(
    ("content", "message"),
    [
        (b"Frequency,Magnitude\n5,1\n", "Expected columns"),
        (b"Frequency [Hz],Magnitude [mm]\n5,nan\n", "non-finite"),
        (b"Frequency [Hz],Magnitude [mm]\n5,1\n5,2\n", "more than once"),
        (b"Frequency [Hz],Magnitude [mm]\n75,1\n", "at or below 50 Hz"),
    ],
)
def test_csv_validation_rejects_invalid_measurements(content, message):
    with pytest.raises(IngestionValidationError, match=message):
        parse_csv(content)


def test_initialize_schema_creates_api_logs_and_unarchived_components(tmp_path):
    database_path = tmp_path / "fresh.sqlite"
    engine = create_engine(f"sqlite:///{database_path.as_posix()}")
    initialize_schema(engine)
    inspector = inspect(engine)
    assert inspector.has_table("api_logs")
    assert "archived" not in {
        column["name"] for column in inspector.get_columns("components")
    }
    engine.dispose()
