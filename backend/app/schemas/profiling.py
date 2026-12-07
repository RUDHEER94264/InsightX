"""Pydantic schemas for dataset and column data profiling responses."""

from typing import Literal

from pydantic import BaseModel, Field

DetectedColumnType = Literal["numeric", "categorical", "date", "boolean"]


class DatasetOverviewProfile(BaseModel):
    """Dataset-level structural, missingness, duplicate, and type summary."""

    total_rows: int
    total_columns: int
    total_cells: int
    total_missing_cells: int
    overall_missing_percentage: float
    duplicate_row_count: int
    duplicate_percentage: float
    duplicate_definition: str
    memory_usage_bytes: int
    memory_usage_label: str
    numeric_columns: list[str] = Field(default_factory=list)
    categorical_columns: list[str] = Field(default_factory=list)
    date_columns: list[str] = Field(default_factory=list)
    boolean_columns: list[str] = Field(default_factory=list)


class NumericColumnStats(BaseModel):
    """Descriptive statistics for numeric columns (sample variance/stddev)."""

    minimum: float | None = None
    maximum: float | None = None
    mean: float | None = None
    median: float | None = None
    mode: float | None = None
    mode_count: int = 0
    range: float | None = None
    variance: float | None = None
    standard_deviation: float | None = None
    variance_type: Literal["sample"] = "sample"
    q1: float | None = None
    q2: float | None = None
    q3: float | None = None
    interquartile_range: float | None = None


class CategoryFrequencyItem(BaseModel):
    """Frequency entry for a single categorical value."""

    value: str
    count: int
    percentage: float


class CategoricalColumnStats(BaseModel):
    """Frequency distribution summary for categorical columns."""

    unique_categories: int
    most_frequent_value: str | None = None
    most_frequent_count: int = 0
    top_values: list[CategoryFrequencyItem] = Field(default_factory=list)
    frequency_distribution: list[CategoryFrequencyItem] = Field(default_factory=list)


class DateColumnStats(BaseModel):
    """Temporal range and validity summary for date/timestamp columns."""

    earliest_date: str | None = None
    latest_date: str | None = None
    date_range_days: int | None = None
    date_range_label: str | None = None
    valid_date_count: int = 0
    invalid_date_count: int = 0
    missing_date_count: int = 0


class BooleanColumnStats(BaseModel):
    """True/False distribution summary for boolean columns."""

    true_count: int = 0
    false_count: int = 0
    true_percentage: float = 0.0
    false_percentage: float = 0.0


class HistogramBin(BaseModel):
    """Single bin of a numerical histogram."""

    label: str
    bin_min: float
    bin_max: float
    count: int
    percentage: float


class HistogramData(BaseModel):
    """Chart-ready histogram payload for numeric columns."""

    bin_count: int
    minimum: float | None = None
    maximum: float | None = None
    bins: list[HistogramBin] = Field(default_factory=list)


class ColumnProfileResponse(BaseModel):
    """Detailed profiling statistics for a single dataset column."""

    dataset_id: str
    column_name: str
    detected_type: DetectedColumnType
    total_values: int
    non_null_count: int
    missing_count: int
    missing_percentage: float
    unique_value_count: int
    unique_percentage: float
    numeric_stats: NumericColumnStats | None = None
    categorical_stats: CategoricalColumnStats | None = None
    date_stats: DateColumnStats | None = None
    boolean_stats: BooleanColumnStats | None = None
    histogram: HistogramData | None = None


class DatasetProfileResponse(BaseModel):
    """Complete profiling response for a dataset and all of its columns."""

    dataset_id: str
    original_filename: str
    file_format: Literal["csv", "xlsx"]
    overview: DatasetOverviewProfile
    columns: list[ColumnProfileResponse]
