"""Dataset and column statistical profiling engine (Pandas-free).

Statistical conventions:
- Variance and standard deviation use sample formulas (N - 1 denominator);
  they return ``None`` when fewer than 2 valid numeric values are present.
- Quartiles (Q1, Q2, Q3) use linear interpolation at p = 0.25, 0.50, 0.75 on
  sorted finite numeric values, where Q2 equals the median and IQR = Q3 - Q1.
- Duplicate rows count subsequent repeated occurrences after the first
  occurrence of an identical row across all columns.
"""

from collections import Counter, OrderedDict
from datetime import datetime
import hashlib
import math
import statistics
import sys
import threading
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.schemas.dataset import CellValue
from app.schemas.profiling import (
    BooleanColumnStats,
    CategoricalColumnStats,
    CategoryFrequencyItem,
    ColumnProfileResponse,
    DatasetOverviewProfile,
    DatasetProfileResponse,
    DateColumnStats,
    DetectedColumnType,
    HistogramBin,
    HistogramData,
    NumericColumnStats,
)
from app.services.dataset_parser import (
    DatasetParseError,
    _normalize_raw_cell,
    iter_dataset_rows,
)
from app.services.dataset_service import (
    _get_storage_dir,
    _resolve_safe_storage_path,
    get_dataset_record,
)

DUPLICATE_DEFINITION = (
    "Counts subsequent repeated occurrences after the first occurrence of an identical row."
)

DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d-%m-%Y",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
)

_PROFILE_CACHE_MAX_ENTRIES = 16
_PROFILE_CACHE: OrderedDict[tuple[str, str, int, int], DatasetProfileResponse] = OrderedDict()
_PROFILE_CACHE_LOCK = threading.Lock()


def invalidate_dataset_profile_cache(dataset_id: str) -> None:
    """Evict cached profiles belonging to a deleted or mutated dataset."""
    with _PROFILE_CACHE_LOCK:
        keys_to_remove = [key for key in _PROFILE_CACHE if key[0] == dataset_id]
        for key in keys_to_remove:
            _PROFILE_CACHE.pop(key, None)


def _format_memory_label(total_bytes: int) -> str:
    if total_bytes >= 1024 * 1024:
        return f"{total_bytes / (1024 * 1024):.2f} MB"
    if total_bytes >= 1024:
        return f"{total_bytes / 1024:.1f} KB"
    return f"{total_bytes} B"


def _estimate_cell_bytes(value: CellValue) -> int:
    if value is None:
        return 8
    if isinstance(value, bool):
        return 8
    if isinstance(value, (int, float)):
        return 8
    return sys.getsizeof(value)


def _hash_canonical_row(values: list[CellValue]) -> bytes:
    hasher = hashlib.blake2b(digest_size=16)
    for val in values:
        if val is None:
            hasher.update(b"\x00")
        elif isinstance(val, bool):
            hasher.update(b"\x01" if val else b"\x02")
        elif isinstance(val, (int, float)):
            encoded = repr(float(val) if isinstance(val, float) else val).encode("utf-8")
            hasher.update(b"\x03" + len(encoded).to_bytes(4, "big") + encoded)
        else:
            encoded = str(val).encode("utf-8", errors="replace")
            hasher.update(b"\x04" + len(encoded).to_bytes(4, "big") + encoded)
    return hasher.digest()


def _parse_numeric(value: CellValue) -> float | None:
    """Return a finite float for numeric values, excluding booleans."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
        return None if (math.isnan(num) or math.isinf(num)) else num
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return None
        try:
            num = float(stripped)
        except ValueError:
            return None
        return None if (math.isnan(num) or math.isinf(num)) else num
    return None


def _parse_boolean(value: CellValue) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        lower = value.strip().lower()
        if lower == "true":
            return True
        if lower == "false":
            return False
    return None


def _parse_date(value: CellValue) -> datetime | None:
    """Parse explicit date/timestamp strings while never treating plain numbers as dates."""
    if value is None or isinstance(value, (bool, int, float)):
        return None
    text = str(value).strip()
    if not text or ("-" not in text and "/" not in text):
        return None

    iso_candidate = text[:-1] + "+00:00" if text.endswith("Z") else text
    try:
        parsed = datetime.fromisoformat(iso_candidate)
        return parsed.replace(tzinfo=None)
    except ValueError:
        pass

    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def _detect_column_type(non_null_values: list[CellValue]) -> DetectedColumnType:
    """Infer column type safely, keeping numeric and mixed columns distinct from dates."""
    if not non_null_values:
        return "categorical"

    if all(_parse_boolean(val) is not None for val in non_null_values):
        return "boolean"

    if all(_parse_numeric(val) is not None for val in non_null_values):
        return "numeric"

    valid_date_count = sum(1 for val in non_null_values if _parse_date(val) is not None)
    if valid_date_count > 0 and (valid_date_count / len(non_null_values)) >= 0.6:
        return "date"

    return "categorical"


def _linear_quartile(sorted_values: list[float], quantile: float) -> float:
    """Compute quantile using linear interpolation on sorted values."""
    count = len(sorted_values)
    if count == 1:
        return sorted_values[0]
    position = (count - 1) * quantile
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return sorted_values[lower]
    fraction = position - lower
    return sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * fraction


def _round_stat(value: float | None, digits: int = 4) -> float | None:
    if value is None:
        return None
    rounded = round(value, digits)
    return 0.0 if rounded == 0 else rounded


def _build_histogram(sorted_values: list[float], bin_count: int) -> HistogramData:
    if not sorted_values:
        return HistogramData(bin_count=0, minimum=None, maximum=None, bins=[])

    minimum = sorted_values[0]
    maximum = sorted_values[-1]
    total = len(sorted_values)

    if minimum == maximum:
        label = f"{minimum:g} – {maximum:g}"
        return HistogramData(
            bin_count=1,
            minimum=_round_stat(minimum),
            maximum=_round_stat(maximum),
            bins=[
                HistogramBin(
                    label=label,
                    bin_min=_round_stat(minimum) or 0.0,
                    bin_max=_round_stat(maximum) or 0.0,
                    count=total,
                    percentage=100.0,
                )
            ],
        )

    width = (maximum - minimum) / bin_count
    counts = [0] * bin_count
    for val in sorted_values:
        if val == maximum:
            idx = bin_count - 1
        else:
            idx = min(bin_count - 1, max(0, int((val - minimum) / width)))
        counts[idx] += 1

    bins: list[HistogramBin] = []
    for idx in range(bin_count):
        b_min = minimum + idx * width
        b_max = maximum if idx == bin_count - 1 else minimum + (idx + 1) * width
        count = counts[idx]
        pct = round((count / total) * 100, 2)
        bins.append(
            HistogramBin(
                label=f"{b_min:.2f}–{b_max:.2f}",
                bin_min=_round_stat(b_min) or 0.0,
                bin_max=_round_stat(b_max) or 0.0,
                count=count,
                percentage=pct,
            )
        )

    return HistogramData(
        bin_count=bin_count,
        minimum=_round_stat(minimum),
        maximum=_round_stat(maximum),
        bins=bins,
    )


def _build_numeric_stats(
    non_null_values: list[CellValue],
    bin_count: int,
) -> tuple[NumericColumnStats, HistogramData]:
    numbers = [num for val in non_null_values if (num := _parse_numeric(val)) is not None]
    if not numbers:
        return NumericColumnStats(), HistogramData(bin_count=0, bins=[])

    sorted_nums = sorted(numbers)
    minimum = sorted_nums[0]
    maximum = sorted_nums[-1]
    mean = statistics.fmean(sorted_nums)
    median = statistics.median(sorted_nums)

    freq_counts = Counter(numbers)
    mode_val, mode_count = freq_counts.most_common(1)[0]

    q1 = _linear_quartile(sorted_nums, 0.25)
    q2 = median
    q3 = _linear_quartile(sorted_nums, 0.75)
    iqr = q3 - q1

    sample_var: float | None = None
    sample_std: float | None = None
    if len(sorted_nums) >= 2:
        sample_var = statistics.variance(sorted_nums)
        sample_std = math.sqrt(sample_var)

    stats = NumericColumnStats(
        minimum=_round_stat(minimum),
        maximum=_round_stat(maximum),
        mean=_round_stat(mean),
        median=_round_stat(median),
        mode=_round_stat(mode_val),
        mode_count=mode_count,
        range=_round_stat(maximum - minimum),
        variance=_round_stat(sample_var),
        standard_deviation=_round_stat(sample_std),
        variance_type="sample",
        q1=_round_stat(q1),
        q2=_round_stat(q2),
        q3=_round_stat(q3),
        interquartile_range=_round_stat(iqr),
    )
    histogram = _build_histogram(sorted_nums, bin_count)
    return stats, histogram


def _build_categorical_stats(
    non_null_values: list[CellValue],
    top_k: int,
) -> CategoricalColumnStats:
    if not non_null_values:
        return CategoricalColumnStats(
            unique_categories=0,
            most_frequent_value=None,
            most_frequent_count=0,
            top_values=[],
            frequency_distribution=[],
        )

    counts = Counter(str(val) for val in non_null_values)
    total_non_null = len(non_null_values)
    sorted_items = sorted(counts.items(), key=lambda item: (-item[1], item[0]))

    top_items = [
        CategoryFrequencyItem(
            value=value,
            count=count,
            percentage=round((count / total_non_null) * 100, 2),
        )
        for value, count in sorted_items[:top_k]
    ]

    most_freq_value, most_freq_count = sorted_items[0]
    return CategoricalColumnStats(
        unique_categories=len(counts),
        most_frequent_value=most_freq_value,
        most_frequent_count=most_freq_count,
        top_values=top_items,
        frequency_distribution=top_items,
    )


def _build_date_stats(
    non_null_values: list[CellValue],
    missing_count: int,
) -> DateColumnStats:
    parsed_dates: list[datetime] = []
    invalid_count = 0

    for val in non_null_values:
        dt = _parse_date(val)
        if dt is None:
            invalid_count += 1
        else:
            parsed_dates.append(dt)

    if not parsed_dates:
        return DateColumnStats(
            earliest_date=None,
            latest_date=None,
            date_range_days=None,
            date_range_label=None,
            valid_date_count=0,
            invalid_date_count=invalid_count,
            missing_date_count=missing_count,
        )

    earliest = min(parsed_dates)
    latest = max(parsed_dates)
    range_days = (latest.date() - earliest.date()).days

    def _fmt_dt(dt: datetime) -> str:
        if dt.hour == 0 and dt.minute == 0 and dt.second == 0 and dt.microsecond == 0:
            return dt.date().isoformat()
        return dt.isoformat()

    return DateColumnStats(
        earliest_date=_fmt_dt(earliest),
        latest_date=_fmt_dt(latest),
        date_range_days=range_days,
        date_range_label=f"{range_days} day{'s' if range_days != 1 else ''}",
        valid_date_count=len(parsed_dates),
        invalid_date_count=invalid_count,
        missing_date_count=missing_count,
    )


def _build_boolean_stats(non_null_values: list[CellValue]) -> BooleanColumnStats:
    true_count = 0
    false_count = 0
    for val in non_null_values:
        parsed = _parse_boolean(val)
        if parsed is True:
            true_count += 1
        elif parsed is False:
            false_count += 1

    total = true_count + false_count
    if total == 0:
        return BooleanColumnStats()
    return BooleanColumnStats(
        true_count=true_count,
        false_count=false_count,
        true_percentage=round((true_count / total) * 100, 2),
        false_percentage=round((false_count / total) * 100, 2),
    )


def _profile_column(
    dataset_id: str,
    column_name: str,
    raw_values: list[CellValue],
    total_rows: int,
    bin_count: int,
    top_k: int,
) -> ColumnProfileResponse:
    non_null_values = [val for val in raw_values if val is not None]
    non_null_count = len(non_null_values)
    missing_count = total_rows - non_null_count
    missing_pct = round((missing_count / total_rows) * 100, 2) if total_rows > 0 else 0.0

    unique_count = len({repr(val) if isinstance(val, bool) else str(val) for val in non_null_values})
    unique_pct = round((unique_count / non_null_count) * 100, 2) if non_null_count > 0 else 0.0

    detected_type = _detect_column_type(non_null_values)

    numeric_stats: NumericColumnStats | None = None
    categorical_stats: CategoricalColumnStats | None = None
    date_stats: DateColumnStats | None = None
    boolean_stats: BooleanColumnStats | None = None
    histogram: HistogramData | None = None

    if detected_type == "numeric":
        numeric_stats, histogram = _build_numeric_stats(non_null_values, bin_count)
    elif detected_type == "date":
        date_stats = _build_date_stats(non_null_values, missing_count)
        categorical_stats = _build_categorical_stats(non_null_values, top_k)
    elif detected_type == "boolean":
        boolean_stats = _build_boolean_stats(non_null_values)
        categorical_stats = _build_categorical_stats(non_null_values, top_k)
    else:
        categorical_stats = _build_categorical_stats(non_null_values, top_k)

    return ColumnProfileResponse(
        dataset_id=dataset_id,
        column_name=column_name,
        detected_type=detected_type,
        total_values=total_rows,
        non_null_count=non_null_count,
        missing_count=missing_count,
        missing_percentage=missing_pct,
        unique_value_count=unique_count,
        unique_percentage=unique_pct,
        numeric_stats=numeric_stats,
        categorical_stats=categorical_stats,
        date_stats=date_stats,
        boolean_stats=boolean_stats,
        histogram=histogram,
    )


def compute_dataset_profile(
    dataset_id: str,
    original_filename: str,
    file_format: str,
    column_names: list[str],
    file_path: Any,
    *,
    bins: int = 10,
    top_k: int = 10,
) -> DatasetProfileResponse:
    """Stream the stored dataset file once and compute dataset and column profiles."""
    col_count = len(column_names)
    column_values: list[list[CellValue]] = [[] for _ in range(col_count)]

    seen_row_hashes: set[bytes] = set()
    duplicate_row_count = 0
    total_rows = 0
    total_missing_cells = 0
    memory_usage_bytes = sum(sys.getsizeof(name) for name in column_names)

    iterator = iter(iter_dataset_rows(file_path, file_format))
    try:
        next(iterator)  # Skip header row
    except StopIteration:
        pass

    for raw_row in iterator:
        total_rows += 1
        memory_usage_bytes += 64
        normalized_row: list[CellValue] = []

        for col_idx in range(col_count):
            raw_cell = raw_row[col_idx] if col_idx < len(raw_row) else None
            cell_val = _normalize_raw_cell(raw_cell)
            normalized_row.append(cell_val)
            column_values[col_idx].append(cell_val)
            memory_usage_bytes += _estimate_cell_bytes(cell_val)
            if cell_val is None:
                total_missing_cells += 1

        row_hash = _hash_canonical_row(normalized_row)
        if row_hash in seen_row_hashes:
            duplicate_row_count += 1
        else:
            seen_row_hashes.add(row_hash)

    total_cells = total_rows * col_count
    overall_missing_pct = (
        round((total_missing_cells / total_cells) * 100, 2) if total_cells > 0 else 0.0
    )
    duplicate_pct = (
        round((duplicate_row_count / total_rows) * 100, 2) if total_rows > 0 else 0.0
    )

    column_profiles: list[ColumnProfileResponse] = []
    numeric_cols: list[str] = []
    categorical_cols: list[str] = []
    date_cols: list[str] = []
    boolean_cols: list[str] = []

    for col_name, values in zip(column_names, column_values):
        col_profile = _profile_column(
            dataset_id=dataset_id,
            column_name=col_name,
            raw_values=values,
            total_rows=total_rows,
            bin_count=bins,
            top_k=top_k,
        )
        column_profiles.append(col_profile)

        if col_profile.detected_type == "numeric":
            numeric_cols.append(col_name)
        elif col_profile.detected_type == "date":
            date_cols.append(col_name)
        elif col_profile.detected_type == "boolean":
            boolean_cols.append(col_name)
        else:
            categorical_cols.append(col_name)

    overview = DatasetOverviewProfile(
        total_rows=total_rows,
        total_columns=col_count,
        total_cells=total_cells,
        total_missing_cells=total_missing_cells,
        overall_missing_percentage=overall_missing_pct,
        duplicate_row_count=duplicate_row_count,
        duplicate_percentage=duplicate_pct,
        duplicate_definition=DUPLICATE_DEFINITION,
        memory_usage_bytes=memory_usage_bytes,
        memory_usage_label=_format_memory_label(memory_usage_bytes),
        numeric_columns=numeric_cols,
        categorical_columns=categorical_cols,
        date_columns=date_cols,
        boolean_columns=boolean_cols,
    )

    return DatasetProfileResponse(
        dataset_id=dataset_id,
        original_filename=original_filename,
        file_format=file_format,  # type: ignore[arg-type]
        overview=overview,
        columns=column_profiles,
    )


def get_dataset_profile(
    db: Session,
    dataset_id: str,
    app_settings: Settings,
    *,
    bins: int = 10,
    top_k: int = 10,
) -> DatasetProfileResponse:
    """Return full dataset profiling, serving from a bounded in-memory cache when unchanged."""
    dataset = get_dataset_record(db, dataset_id)
    cache_key = (dataset.id, dataset.stored_filename, bins, top_k)

    with _PROFILE_CACHE_LOCK:
        cached = _PROFILE_CACHE.get(cache_key)
        if cached is not None:
            _PROFILE_CACHE.move_to_end(cache_key)
            return cached

    storage_dir = _get_storage_dir(app_settings)
    file_path = _resolve_safe_storage_path(storage_dir, dataset.stored_filename)
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Stored file for dataset '{dataset_id}' is missing.",
        )

    try:
        profile = compute_dataset_profile(
            dataset_id=dataset.id,
            original_filename=dataset.original_filename,
            file_format=dataset.file_format,
            column_names=dataset.column_names,
            file_path=file_path,
            bins=bins,
            top_k=top_k,
        )
    except DatasetParseError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    with _PROFILE_CACHE_LOCK:
        _PROFILE_CACHE[cache_key] = profile
        _PROFILE_CACHE.move_to_end(cache_key)
        while len(_PROFILE_CACHE) > _PROFILE_CACHE_MAX_ENTRIES:
            _PROFILE_CACHE.popitem(last=False)

    return profile


def get_column_profile(
    db: Session,
    dataset_id: str,
    column_name: str,
    app_settings: Settings,
    *,
    bins: int = 10,
    top_k: int = 10,
) -> ColumnProfileResponse:
    """Return detailed profiling for a single named column in a dataset."""
    dataset = get_dataset_record(db, dataset_id)
    if column_name not in dataset.column_names:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Column '{column_name}' was not found in dataset '{dataset_id}'.",
        )

    dataset_profile = get_dataset_profile(
        db=db,
        dataset_id=dataset_id,
        app_settings=app_settings,
        bins=bins,
        top_k=top_k,
    )
    for col in dataset_profile.columns:
        if col.column_name == column_name:
            return col

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Column '{column_name}' was not found in dataset '{dataset_id}'.",
    )
