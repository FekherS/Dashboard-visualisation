from datetime import datetime, timezone
from enum import Enum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Enum as SqlEnum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class SimulationStatus(str, Enum):
    PASS = "pass"
    FAIL = "fail"


class DemandOrigin(str, Enum):
    FINDING = "finding"
    MANUAL = "manual"


class DemandStatus(str, Enum):
    OPEN = "Open"
    IN_PROGRESS = "In Progress"
    RESOLVED = "Resolved"


class TriggerMetric(str, Enum):
    MAGNITUDE = "Magnitude"


def enum_values(enum_type: type[Enum]) -> list[str]:
    return [member.value for member in enum_type]


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    archived: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("0"),
        nullable=False,
    )

    components: Mapped[list["Component"]] = relationship(back_populates="project")
    revisions: Mapped[list["Revision"]] = relationship(back_populates="project")
    demands: Mapped[list["Demand"]] = relationship(back_populates="project")


class Component(Base):
    __tablename__ = "components"
    __table_args__ = (
        UniqueConstraint("project_id", "name", name="uq_component_project_name"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)

    project: Mapped[Project] = relationship(back_populates="components")
    simulation_results: Mapped[list["SimulationResult"]] = relationship(
        back_populates="component"
    )
    demands: Mapped[list["Demand"]] = relationship(back_populates="component")


class Revision(Base):
    __tablename__ = "revisions"
    __table_args__ = (
        UniqueConstraint("project_id", "seq_number", name="uq_revision_project_sequence"),
        CheckConstraint("seq_number > 0", name="ck_revision_seq_number_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    seq_number: Mapped[int] = mapped_column(Integer, nullable=False)
    hash: Mapped[str] = mapped_column(String(128), nullable=False)

    project: Mapped[Project] = relationship(back_populates="revisions")
    simulation_results: Mapped[list["SimulationResult"]] = relationship(
        back_populates="revision"
    )
    demands_started: Mapped[list["Demand"]] = relationship(
        back_populates="started_revision",
        foreign_keys="Demand.started_revision_id",
    )
    demand_history: Mapped[list["DemandHistory"]] = relationship(
        back_populates="revision"
    )


class SimulationResult(Base):
    __tablename__ = "simulation_results"
    __table_args__ = (
        UniqueConstraint("revision_id", "component_id", name="uq_result_revision_component"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    revision_id: Mapped[int] = mapped_column(
        ForeignKey("revisions.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    component_id: Mapped[int] = mapped_column(
        ForeignKey("components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    result: Mapped[SimulationStatus] = mapped_column(
        SqlEnum(
            SimulationStatus,
            name="simulation_status",
            native_enum=False,
            values_callable=enum_values,
        ),
        nullable=False,
    )
    source_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    peak_magnitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    peak_freq: Mapped[float | None] = mapped_column(Float, nullable=True)

    revision: Mapped[Revision] = relationship(back_populates="simulation_results")
    component: Mapped[Component] = relationship(back_populates="simulation_results")
    data_points: Mapped[list["DataPoint"]] = relationship(
        back_populates="simulation_result"
    )


class DataPoint(Base):
    __tablename__ = "data_points"
    __table_args__ = (
        UniqueConstraint(
            "simulation_result_id",
            "freq",
            name="uq_data_point_result_frequency",
        ),
        CheckConstraint("freq >= 0", name="ck_data_point_frequency_nonnegative"),
        CheckConstraint("magnitude >= 0", name="ck_data_point_magnitude_nonnegative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    simulation_result_id: Mapped[int] = mapped_column(
        ForeignKey("simulation_results.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    freq: Mapped[float] = mapped_column(Float, nullable=False)
    magnitude: Mapped[float] = mapped_column(Float, nullable=False)

    simulation_result: Mapped[SimulationResult] = relationship(
        back_populates="data_points"
    )


class Demand(Base):
    __tablename__ = "demands"
    __table_args__ = (
        CheckConstraint(
            "(origin_type = 'finding' AND started_revision_id IS NOT NULL "
            "AND trigger_metric = 'Magnitude' AND trigger_value IS NOT NULL "
            "AND trigger_freq IS NOT NULL AND trigger_limit = 15) OR "
            "(origin_type = 'manual' AND trigger_metric IS NULL "
            "AND trigger_value IS NULL AND trigger_freq IS NULL "
            "AND trigger_limit IS NULL)",
            name="ck_demand_origin_fields",
        ),
        CheckConstraint(
            "component_id IS NOT NULL AND project_id IS NOT NULL",
            name="ck_demand_component_project_required",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    component_id: Mapped[int] = mapped_column(
        ForeignKey("components.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    short_description: Mapped[str] = mapped_column(Text, nullable=False)
    long_description: Mapped[str] = mapped_column(
        Text,
        default="",
        server_default=text("''"),
        nullable=False,
    )
    origin_type: Mapped[DemandOrigin] = mapped_column(
        SqlEnum(
            DemandOrigin,
            name="demand_origin",
            native_enum=False,
            values_callable=enum_values,
        ),
        nullable=False,
    )
    started_revision_id: Mapped[int | None] = mapped_column(
        ForeignKey("revisions.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    status: Mapped[DemandStatus] = mapped_column(
        SqlEnum(
            DemandStatus,
            name="demand_status",
            native_enum=False,
            values_callable=enum_values,
        ),
        default=DemandStatus.OPEN,
        server_default=DemandStatus.OPEN.value,
        nullable=False,
    )
    trigger_metric: Mapped[TriggerMetric | None] = mapped_column(
        SqlEnum(
            TriggerMetric,
            name="trigger_metric",
            native_enum=False,
            values_callable=enum_values,
        ),
        nullable=True,
    )
    trigger_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    trigger_freq: Mapped[float | None] = mapped_column(Float, nullable=True)
    trigger_limit: Mapped[float | None] = mapped_column(Float, nullable=True)

    component: Mapped[Component] = relationship(back_populates="demands")
    project: Mapped[Project] = relationship(back_populates="demands")
    started_revision: Mapped[Revision | None] = relationship(
        back_populates="demands_started",
        foreign_keys=[started_revision_id],
    )
    history: Mapped[list["DemandHistory"]] = relationship(back_populates="demand")


class DemandHistory(Base):
    __tablename__ = "demand_history"
    __table_args__ = (
        UniqueConstraint("demand_id", "revision_id", name="uq_demand_history_revision"),
        CheckConstraint(
            "peak_magnitude >= 0",
            name="ck_demand_history_peak_nonnegative",
        ),
        CheckConstraint(
            "associated_peak_freq >= 0",
            name="ck_demand_history_frequency_nonnegative",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    demand_id: Mapped[int] = mapped_column(
        ForeignKey("demands.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    revision_id: Mapped[int] = mapped_column(
        ForeignKey("revisions.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    result: Mapped[SimulationStatus] = mapped_column(
        SqlEnum(
            SimulationStatus,
            name="demand_history_result",
            native_enum=False,
            values_callable=enum_values,
        ),
        nullable=False,
    )
    peak_magnitude: Mapped[float] = mapped_column(Float, nullable=False)
    associated_peak_freq: Mapped[float] = mapped_column(Float, nullable=False)

    demand: Mapped[Demand] = relationship(back_populates="history")
    revision: Mapped[Revision] = relationship(back_populates="demand_history")


class ApiLog(Base):
    __tablename__ = "api_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    timestamp: Mapped[str] = mapped_column(
        String(40),
        default=lambda: datetime.now(timezone.utc).isoformat(),
        nullable=False,
        index=True,
    )
    api: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    level: Mapped[str] = mapped_column(
        String(16),
        default="INFO",
        server_default="INFO",
        nullable=False,
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
