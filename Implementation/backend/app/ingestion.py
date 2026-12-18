import csv
import hashlib
import io
import math
import re
import threading
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.audit import record_api_log
from app.config import INPUT_DIR
from app.models import (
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
from app.schemas import IngestionFileResult, IngestionReport


EXPECTED_HEADERS = ("Frequency [Hz]", "Magnitude [mm]")
REVISION_DIRECTORY = re.compile(r"rev([0-9]+)", re.IGNORECASE)
ASSESSMENT_MAX_FREQ_HZ = 50.0
DISPLACEMENT_LIMIT_MM = 15.0
IngestionSessionFactory = Callable[[], Session]

_ingestion_lock = threading.Lock()


class IngestionValidationError(ValueError):
    pass


class InputDirectoryError(ValueError):
    pass


class IngestionInProgressError(RuntimeError):
    pass


@dataclass(frozen=True)
class ParsedFile:
    points: list[tuple[float, float]]
    result: SimulationStatus
    peak_magnitude: float
    peak_freq: float


def summarize_measurements(
    points: Iterable[tuple[float, float]],
) -> tuple[SimulationStatus, float, float]:
    assessed_points = [
        point for point in points if point[0] <= ASSESSMENT_MAX_FREQ_HZ
    ]
    if not assessed_points:
        raise IngestionValidationError(
            "CSV must include at least one measurement at or below 50 Hz"
        )

    peak_freq, peak_magnitude = max(
        assessed_points,
        key=lambda point: (point[1], -point[0]),
    )
    result = (
        SimulationStatus.PASS
        if peak_magnitude <= DISPLACEMENT_LIMIT_MM
        else SimulationStatus.FAIL
    )
    return result, peak_magnitude, peak_freq


def parse_csv(content: bytes) -> ParsedFile:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise IngestionValidationError("CSV must use UTF-8 encoding") from error

    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        headers = next(reader, None)
        if headers is None or tuple(header.strip() for header in headers) != EXPECTED_HEADERS:
            raise IngestionValidationError(
                "Expected columns: Frequency [Hz], Magnitude [mm]"
            )

        points: list[tuple[float, float]] = []
        seen_frequencies: set[float] = set()
        for line_number, row in enumerate(reader, start=2):
            if not row or all(not value.strip() for value in row):
                continue
            if len(row) != 2:
                raise IngestionValidationError(
                    f"Line {line_number} must contain exactly two values"
                )
            try:
                frequency, magnitude = (float(value.strip()) for value in row)
            except ValueError as error:
                raise IngestionValidationError(
                    f"Line {line_number} contains a non-numeric value"
                ) from error
            if not math.isfinite(frequency) or not math.isfinite(magnitude):
                raise IngestionValidationError(
                    f"Line {line_number} contains a non-finite value"
                )
            if frequency < 0 or magnitude < 0:
                raise IngestionValidationError(
                    f"Line {line_number} contains a negative frequency or magnitude"
                )
            if frequency in seen_frequencies:
                raise IngestionValidationError(
                    f"Frequency {frequency:g} Hz appears more than once"
                )
            seen_frequencies.add(frequency)
            points.append((frequency, magnitude))
    except csv.Error as error:
        raise IngestionValidationError(f"CSV parsing failed: {error}") from error

    if not points:
        raise IngestionValidationError("CSV contains no measurement rows")

    result, peak_magnitude, peak_freq = summarize_measurements(points)
    return ParsedFile(points, result, peak_magnitude, peak_freq)


def _file_identity(path: Path, input_dir: Path) -> tuple[str, int, str]:
    relative_parts = path.relative_to(input_dir).parts
    if len(relative_parts) != 3:
        raise IngestionValidationError(
            "Expected <project>/rev<number>/<component>.csv"
        )
    project_name, revision_directory, filename = relative_parts

    match = REVISION_DIRECTORY.fullmatch(revision_directory)
    if match is None or int(match.group(1)) < 1:
        raise IngestionValidationError(
            "Revision folder must be named rev<number> with a positive number"
        )

    component_name = Path(filename).stem.strip()
    if not project_name.strip() or not component_name:
        raise IngestionValidationError("Project and component names must not be blank")

    return project_name.strip(), int(match.group(1)), component_name


def _read_existing_hash(
    session_factory: IngestionSessionFactory,
    project_name: str,
    revision_number: int,
    component_name: str,
) -> tuple[str | None, int]:
    with session_factory() as db:
        query = (
            select(SimulationResult)
            .join(Revision)
            .join(Component)
            .join(Project)
            .where(
                Project.name == project_name,
                Revision.seq_number == revision_number,
                Component.name == component_name,
                Revision.project_id == Project.id,
                Component.project_id == Project.id,
            )
        )
        existing = db.scalar(query)
        if existing is None:
            return None, 0
        samples = db.scalar(
            select(func.count(DataPoint.id)).where(
                DataPoint.simulation_result_id == existing.id
            )
        )
        return existing.source_hash, samples or 0


def _upsert_measurements(
    session_factory: IngestionSessionFactory,
    identity: tuple[str, int, str],
    file_hash: str,
    parsed: ParsedFile,
) -> None:
    project_name, revision_number, component_name = identity
    with session_factory() as db:
        with db.begin():
            project = db.scalar(select(Project).where(Project.name == project_name))
            if project is None:
                project = Project(name=project_name)
                db.add(project)
                db.flush()

            revision = db.scalar(
                select(Revision).where(
                    Revision.project_id == project.id,
                    Revision.seq_number == revision_number,
                )
            )
            if revision is None:
                revision = Revision(
                    project_id=project.id,
                    seq_number=revision_number,
                    hash=file_hash,
                )
                db.add(revision)
                db.flush()

            component = db.scalar(
                select(Component).where(
                    Component.project_id == project.id,
                    Component.name == component_name,
                )
            )
            if component is None:
                component = Component(
                    project_id=project.id,
                    name=component_name,
                )
                db.add(component)
                db.flush()

            result = db.scalar(
                select(SimulationResult).where(
                    SimulationResult.revision_id == revision.id,
                    SimulationResult.component_id == component.id,
                )
            )
            add_initial_history = result is None or result.source_hash is None
            if result is None:
                result = SimulationResult(
                    revision_id=revision.id,
                    component_id=component.id,
                    result=parsed.result,
                )
                db.add(result)
                db.flush()

            result.result = parsed.result
            result.source_hash = file_hash
            result.peak_magnitude = parsed.peak_magnitude
            result.peak_freq = parsed.peak_freq
            db.flush()

            db.execute(
                delete(DataPoint).where(
                    DataPoint.simulation_result_id == result.id
                )
            )
            db.add_all(
                DataPoint(
                    simulation_result_id=result.id,
                    freq=frequency,
                    magnitude=magnitude,
                )
                for frequency, magnitude in parsed.points
            )
            db.flush()

            if add_initial_history:
                active_demands = db.scalars(
                    select(Demand).where(
                        Demand.component_id == component.id,
                        Demand.status != DemandStatus.RESOLVED,
                    )
                ).all()
                for demand in active_demands:
                    if demand.started_revision_id is not None:
                        started_revision = db.get(Revision, demand.started_revision_id)
                        if (
                            started_revision is not None
                            and revision.seq_number < started_revision.seq_number
                        ):
                            continue
                    existing_history = db.scalar(
                        select(DemandHistory.id).where(
                            DemandHistory.demand_id == demand.id,
                            DemandHistory.revision_id == revision.id,
                        )
                    )
                    if existing_history is None:
                        db.add(
                            DemandHistory(
                                demand_id=demand.id,
                                revision_id=revision.id,
                                result=parsed.result,
                                peak_magnitude=parsed.peak_magnitude,
                                associated_peak_freq=parsed.peak_freq,
                            )
                        )
                db.flush()

            revision_manifest = db.execute(
                select(Component.name, SimulationResult.source_hash)
                .join(
                    SimulationResult,
                    SimulationResult.component_id == Component.id,
                )
                .where(SimulationResult.revision_id == revision.id)
            ).all()
            manifest = "\n".join(
                f"{name}:{source_hash or ''}"
                for name, source_hash in sorted(revision_manifest)
            )
            revision.hash = hashlib.sha256(manifest.encode("utf-8")).hexdigest()


def _process_file(
    path: Path,
    input_dir: Path,
    session_factory: IngestionSessionFactory,
) -> IngestionFileResult:
    relative_path = path.relative_to(input_dir).as_posix()
    try:
        if path.is_symlink():
            raise IngestionValidationError("Symbolic link CSV files are not supported")
        identity = _file_identity(path, input_dir)
        content = path.read_bytes()
        file_hash = hashlib.sha256(content).hexdigest()
        existing_hash, existing_samples = _read_existing_hash(
            session_factory,
            *identity,
        )
        if existing_hash == file_hash:
            return IngestionFileResult(
                path=relative_path,
                status="unchanged",
                message="SHA-256 unchanged; database values were not rewritten.",
                samples=existing_samples,
            )

        parsed = parse_csv(content)
        _upsert_measurements(session_factory, identity, file_hash, parsed)
        outcome = "new" if existing_hash is None else "changed"
        return IngestionFileResult(
            path=relative_path,
            status=outcome,
            message=(
                f"Imported {len(parsed.points)} samples; {parsed.result.value} "
                f"(peak {parsed.peak_magnitude:g} mm at {parsed.peak_freq:g} Hz "
                "within 0–50 Hz)."
            ),
            samples=len(parsed.points),
        )
    except (IngestionValidationError, OSError) as error:
        return IngestionFileResult(
            path=relative_path,
            status="failed",
            message=str(error),
        )
    except SQLAlchemyError as error:
        return IngestionFileResult(
            path=relative_path,
            status="failed",
            message=(
                "Database transaction failed; no file changes were saved: "
                f"{error}"
            ),
        )


def synchronize_files(
    input_dir: Path = INPUT_DIR,
    session_factory: IngestionSessionFactory | None = None,
) -> IngestionReport:
    if not _ingestion_lock.acquire(blocking=False):
        raise IngestionInProgressError("An ingestion run is already in progress")

    try:
        if not input_dir.is_dir():
            raise InputDirectoryError(f"Input directory does not exist: {input_dir}")
        if session_factory is None:
            from app.database import SessionLocal

            session_factory = SessionLocal

        started_at = datetime.now(timezone.utc)
        results: list[IngestionFileResult] = []
        csv_files = sorted(
            (
                path
                for path in input_dir.rglob("*")
                if path.is_file() and path.suffix.lower() == ".csv"
            ),
            key=lambda path: path.as_posix().casefold(),
        )
        for path in csv_files:
            result = _process_file(path, input_dir, session_factory)
            record_api_log(
                session_factory,
                api="/api/ingest",
                action=f"file.{result.status}",
                message=f"{result.path}: {result.message}",
                level="ERROR" if result.status == "failed" else "INFO",
            )
            results.append(result)

        return IngestionReport(
            input_directory=str(input_dir),
            started_at=started_at,
            completed_at=datetime.now(timezone.utc),
            total_files=len(results),
            new=sum(result.status == "new" for result in results),
            changed=sum(result.status == "changed" for result in results),
            unchanged=sum(result.status == "unchanged" for result in results),
            failed=sum(result.status == "failed" for result in results),
            files=results,
        )
    finally:
        _ingestion_lock.release()
