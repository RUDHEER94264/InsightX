"""Pydantic schemas for dataset upload, metadata, preview, and deletion."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

CellValue = str | int | float | bool | None
ColumnType = Literal["string", "number", "timestamp", "boolean"]


class DatasetColumnSchema(BaseModel):
    """Schema summary for a single dataset column."""

    name: str
    type: ColumnType
    null_pct: float = Field(ge=0.0, le=100.0)


class DatasetResponse(BaseModel):
    """Stored metadata for an uploaded dataset."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    original_filename: str
    stored_filename: str
    file_format: Literal["csv", "xlsx"]
    file_size: int
    uploaded_at: datetime
    row_count: int
    column_count: int
    column_names: list[str]
    column_schema: list[DatasetColumnSchema] = Field(default_factory=list)


class DatasetListResponse(BaseModel):
    """Response wrapper for listing uploaded datasets."""

    items: list[DatasetResponse]
    total: int


class DatasetPreviewResponse(BaseModel):
    """Paginated row preview response for an uploaded dataset."""

    dataset_id: str
    original_filename: str
    file_format: Literal["csv", "xlsx"]
    columns: list[str]
    column_schema: list[DatasetColumnSchema]
    rows: list[dict[str, CellValue]]
    total_rows: int
    limit: int
    offset: int


class DatasetDeleteResponse(BaseModel):
    """Confirmation payload after deleting a dataset."""

    deleted: bool
    dataset_id: str
    message: str
