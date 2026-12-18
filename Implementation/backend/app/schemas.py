from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import DemandOrigin, DemandStatus, SimulationStatus, TriggerMetric


class AttributeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PatchSchema(BaseModel):
    @model_validator(mode="after")
    def reject_explicit_nulls(self):
        for field in self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Project name must not be blank")
        return value


class ProjectUpdate(PatchSchema):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    archived: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Project name must not be blank")
        return value


class ProjectRead(AttributeRead):
    id: int
    name: str
    archived: bool


class ProjectArchiveUpdate(BaseModel):
    archived: bool


class ComponentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Component name must not be blank")
        return value


class ComponentUpdate(PatchSchema):
    name: str | None = Field(default=None, min_length=1, max_length=160)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Component name must not be blank")
        return value


class ComponentRead(AttributeRead):
    id: int
    project_id: int
    name: str


class RevisionCreate(BaseModel):
    seq_number: int = Field(gt=0)
    hash: str = Field(min_length=1, max_length=128)

    @field_validator("hash")
    @classmethod
    def strip_hash(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Revision hash must not be blank")
        return value


class RevisionUpdate(PatchSchema):
    seq_number: int | None = Field(default=None, gt=0)
    hash: str | None = Field(default=None, min_length=1, max_length=128)

    @field_validator("hash")
    @classmethod
    def strip_hash(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Revision hash must not be blank")
        return value


class RevisionRead(AttributeRead):
    id: int
    project_id: int
    seq_number: int
    hash: str


class RevisionSummaryRead(RevisionRead):
    component_count: int
    failed_component_count: int


class SimulationResultCreate(BaseModel):
    component_id: int
    result: SimulationStatus


class SimulationResultUpdate(BaseModel):
    result: SimulationStatus


class SimulationResultRead(AttributeRead):
    id: int
    revision_id: int
    component_id: int
    result: SimulationStatus
    peak_magnitude: float | None
    peak_freq: float | None


class DataPointCreate(BaseModel):
    freq: float = Field(ge=0)
    magnitude: float = Field(ge=0)


class DataPointUpdate(PatchSchema):
    freq: float | None = Field(default=None, ge=0)
    magnitude: float | None = Field(default=None, ge=0)


class DataPointRead(AttributeRead):
    id: int
    simulation_result_id: int
    freq: float
    magnitude: float


class DemandCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    component_id: int
    project_id: int | None = None
    short_description: str = Field(min_length=1, max_length=240)
    long_description: str = Field(default="", max_length=20000)
    origin_type: DemandOrigin
    started_revision_id: int
    status: DemandStatus = DemandStatus.OPEN

    @field_validator("short_description")
    @classmethod
    def strip_short_description(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Demand short description must not be blank")
        return value

    @field_validator("long_description")
    @classmethod
    def strip_long_description(cls, value: str) -> str:
        return value.strip()


class DemandUpdate(PatchSchema):
    model_config = ConfigDict(extra="forbid")

    short_description: str | None = Field(default=None, min_length=1, max_length=240)
    long_description: str | None = Field(default=None, max_length=20000)
    status: DemandStatus | None = None

    @field_validator("short_description")
    @classmethod
    def strip_short_description(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        if not value:
            raise ValueError("Demand short description must not be blank")
        return value

    @field_validator("long_description")
    @classmethod
    def strip_long_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class DemandRead(AttributeRead):
    id: int
    component_id: int
    project_id: int
    short_description: str
    long_description: str
    origin_type: DemandOrigin
    started_revision_id: int | None
    status: DemandStatus
    trigger_metric: TriggerMetric | None
    trigger_value: float | None
    trigger_freq: float | None
    trigger_limit: float | None
    latest_revision_number: int | None = None
    latest_result: SimulationStatus | None = None
    latest_peak_magnitude: float | None = None
    latest_peak_frequency: float | None = None


class DemandHistoryRead(AttributeRead):
    id: int
    demand_id: int
    revision_id: int
    result: SimulationStatus
    peak_magnitude: float
    associated_peak_freq: float
    current_result: SimulationStatus | None
    current_peak_magnitude: float | None
    current_associated_peak_freq: float | None
    matches_current_data: bool


class DemandHistoryRefreshRead(BaseModel):
    history: list[DemandHistoryRead]
    added_count: int
    updated_count: int


class SimulationResultDashboardRead(SimulationResultRead):
    data_points: list[DataPointRead]


class RevisionDashboardRead(RevisionRead):
    simulation_results: list[SimulationResultDashboardRead]


class ProjectDashboardRead(ProjectRead):
    components: list[ComponentRead]
    revisions: list[RevisionDashboardRead]


class ComponentRevisionAnalysisRead(BaseModel):
    revision: RevisionRead
    result: SimulationResultRead | None
    data_points: list[DataPointRead]


class ComponentAnalysisRead(BaseModel):
    project: ProjectRead
    component: ComponentRead
    unresolved_demand_count: int
    revisions: list[ComponentRevisionAnalysisRead]


class RevisionComponentAnalysisRead(BaseModel):
    component: ComponentRead
    result: SimulationResultRead | None
    data_points: list[DataPointRead]


class RevisionAnalysisSnapshotRead(BaseModel):
    revision: RevisionRead
    components: list[RevisionComponentAnalysisRead]


class RevisionAnalysisRead(BaseModel):
    project: ProjectRead
    primary: RevisionAnalysisSnapshotRead
    comparison: RevisionAnalysisSnapshotRead | None


class IngestionFileResult(BaseModel):
    path: str
    status: Literal["new", "changed", "unchanged", "failed"]
    message: str
    samples: int = 0


class IngestionReport(BaseModel):
    input_directory: str
    started_at: datetime
    completed_at: datetime
    total_files: int
    new: int
    changed: int
    unchanged: int
    failed: int
    files: list[IngestionFileResult]


class ApiLogRead(AttributeRead):
    id: int
    timestamp: datetime
    api: str
    action: str
    level: str
    message: str


class ApiLogPage(BaseModel):
    entries: list[ApiLogRead]
    total: int
    apis: list[str]
    actions: list[str]
