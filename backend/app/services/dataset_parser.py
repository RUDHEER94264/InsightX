"""Pure-Python CSV and XLSX dataset validation, metadata profiling, and pagination."""

import csv
from datetime import date, datetime, time
from decimal import Decimal
import io
import math
from pathlib import Path
import re
from typing import Any, Iterable
import xml.etree.ElementTree as ET
from zipfile import BadZipFile
import zlib

import openpyxl
from openpyxl.utils.exceptions import InvalidFileException

from app.schemas.dataset import CellValue, ColumnType

NULL_TOKENS = {"", "null", "na", "n/a", "nan", "none"}
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?")


class DatasetParseError(ValueError):
    """Raised when an uploaded file cannot be validated or parsed."""


def _is_null_string(value: str) -> bool:
    return value.strip().lower() in NULL_TOKENS


def _normalize_raw_cell(value: Any) -> CellValue:
    """Convert raw CSV/XLSX cell values into JSON-safe primitives or None."""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return int(value) if value.is_integer() else value
    if isinstance(value, Decimal):
        num = float(value)
        return None if (math.isnan(num) or math.isinf(num)) else num
    if isinstance(value, datetime):
        if (
            value.hour == 0
            and value.minute == 0
            and value.second == 0
            and value.microsecond == 0
        ):
            return value.date().isoformat()
        return value.isoformat()
    if isinstance(value, (date, time)):
        return value.isoformat()

    text = str(value).strip()
    if _is_null_string(text):
        return None
    return text


def _coerce_typed_cell(value: Any, col_type: ColumnType) -> CellValue:
    """Normalize and coerce a cell value according to the column's inferred type."""
    normalized = _normalize_raw_cell(value)
    if normalized is None:
        return None

    if col_type == "boolean":
        if isinstance(normalized, bool):
            return normalized
        lower = str(normalized).strip().lower()
        if lower == "true":
            return True
        if lower == "false":
            return False
        return None

    if col_type == "number":
        if isinstance(normalized, (int, float)) and not isinstance(normalized, bool):
            return normalized
        try:
            parsed = float(str(normalized).strip())
        except ValueError:
            return None
        if math.isnan(parsed) or math.isinf(parsed):
            return None
        return int(parsed) if parsed.is_integer() else parsed

    if col_type == "timestamp":
        return str(normalized)

    return str(normalized) if isinstance(normalized, (int, float, bool)) else normalized


def _infer_column_type(values: list[CellValue]) -> ColumnType:
    """Infer a column type from its non-null cell values."""
    non_null = [v for v in values if v is not None]
    if not non_null:
        return "string"

    if all(
        isinstance(v, bool) or (isinstance(v, str) and v.strip().lower() in {"true", "false"})
        for v in non_null
    ):
        return "boolean"

    def _is_numeric(val: CellValue) -> bool:
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            return True
        if isinstance(val, str):
            try:
                num = float(val.strip())
                return not (math.isnan(num) or math.isinf(num))
            except ValueError:
                return False
        return False

    if all(_is_numeric(v) for v in non_null):
        return "number"

    if all(isinstance(v, str) and bool(ISO_DATE_RE.match(v.strip())) for v in non_null):
        return "timestamp"

    return "string"


def _sanitize_headers(raw_headers: Iterable[Any]) -> list[str]:
    """Normalize blank headers and deduplicate colliding column names."""
    seen: dict[str, int] = {}
    headers: list[str] = []

    for idx, raw in enumerate(raw_headers):
        base = "" if raw is None else str(raw).strip()
        if not base:
            base = f"column_{idx + 1}"

        count = seen.get(base, 0) + 1
        seen[base] = count
        headers.append(base if count == 1 else f"{base}_{count}")

    return headers


def _decode_csv_bytes(content: bytes) -> str:
    """Validate that raw bytes look like text CSV and decode cleanly."""
    if not content or not content.strip():
        raise DatasetParseError("Uploaded CSV file is empty.")
    if content.startswith((b"PK\x03\x04", b"PK\x05\x06", b"%PDF", b"\x89PNG")) or b"\x00" in content:
        raise DatasetParseError("File content does not appear to be a valid text CSV.")

    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = content.decode(encoding)
        except UnicodeDecodeError:
            continue
        if any(ord(ch) < 32 and ch not in "\t\r\n" for ch in text[:8192]):
            raise DatasetParseError("File content contains invalid binary control characters.")
        if text.strip():
            return text

    raise DatasetParseError("Unable to decode CSV file as valid UTF-8 or Windows-1252 text.")


def _validate_xlsx_bytes(content: bytes) -> None:
    if not content:
        raise DatasetParseError("Uploaded XLSX file is empty.")
    if not content.startswith((b"PK\x03\x04", b"PK\x05\x06")):
        raise DatasetParseError("File content is not a valid XLSX workbook.")


def _iter_csv_rows_from_stream(text_stream: io.TextIOBase) -> Iterable[list[Any]]:
    reader = csv.reader(text_stream)
    for row in reader:
        if any(cell.strip() != "" for cell in row):
            yield row


def _iter_xlsx_rows_from_bytes(content: bytes) -> Iterable[list[Any]]:
    try:
        workbook = openpyxl.load_workbook(
            io.BytesIO(content),
            read_only=True,
            data_only=True,
        )
    except (
        BadZipFile,
        InvalidFileException,
        OSError,
        ValueError,
        KeyError,
        EOFError,
        ET.ParseError,
        zlib.error,
    ) as exc:
        raise DatasetParseError("File content is not a valid XLSX workbook.") from exc

    try:
        sheet = workbook.active
        if sheet is None:
            raise DatasetParseError("Uploaded XLSX workbook contains no active worksheet.")
        try:
            for row in sheet.iter_rows(values_only=True):
                row_list = list(row)
                if any(cell is not None and str(cell).strip() != "" for cell in row_list):
                    yield row_list
        except (
            BadZipFile,
            InvalidFileException,
            OSError,
            ValueError,
            KeyError,
            EOFError,
            ET.ParseError,
            zlib.error,
        ) as exc:
            raise DatasetParseError("File content is not a valid XLSX workbook.") from exc
    finally:
        workbook.close()


def extract_dataset_metadata(
    content: bytes,
    file_format: str,
) -> tuple[int, int, list[str], list[dict[str, Any]]]:
    """Validate uploaded bytes and compute row count, column names, and column schema."""
    if file_format == "csv":
        text = _decode_csv_bytes(content)
        rows_iter = _iter_csv_rows_from_stream(io.StringIO(text))
    elif file_format == "xlsx":
        _validate_xlsx_bytes(content)
        rows_iter = _iter_xlsx_rows_from_bytes(content)
    else:
        raise DatasetParseError(f"Unsupported dataset format: {file_format}")

    iterator = iter(rows_iter)
    try:
        raw_header_row = next(iterator)
    except StopIteration as exc:
        raise DatasetParseError("Uploaded dataset contains no header or data rows.") from exc

    headers = _sanitize_headers(raw_header_row)
    col_count = len(headers)
    if col_count == 0:
        raise DatasetParseError("Uploaded dataset must define at least one column.")

    column_samples: list[list[CellValue]] = [[] for _ in range(col_count)]
    row_count = 0

    for raw_row in iterator:
        row_count += 1
        for col_idx in range(col_count):
            raw_val = raw_row[col_idx] if col_idx < len(raw_row) else None
            column_samples[col_idx].append(_normalize_raw_cell(raw_val))

    if row_count == 0:
        raise DatasetParseError("Dataset must contain a header row and at least one data row.")

    column_schema: list[dict[str, Any]] = []
    for col_name, values in zip(headers, column_samples):
        inferred_type = _infer_column_type(values)
        null_count = sum(1 for v in values if v is None)
        null_pct = round((null_count / row_count) * 100, 1)
        column_schema.append(
            {
                "name": col_name,
                "type": inferred_type,
                "null_pct": null_pct,
            }
        )

    return row_count, col_count, headers, column_schema


def iter_dataset_rows(file_path: Path, file_format: str) -> Iterable[list[Any]]:
    """Stream non-empty rows (including header row first) from a stored CSV or XLSX file."""
    if file_format == "csv":
        with file_path.open("r", encoding="utf-8-sig", errors="replace", newline="") as handle:
            yield from _iter_csv_rows_from_stream(handle)
        return

    if file_format == "xlsx":
        try:
            workbook = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
        except (
            BadZipFile,
            InvalidFileException,
            OSError,
            ValueError,
            KeyError,
            EOFError,
            ET.ParseError,
            zlib.error,
        ) as exc:
            raise DatasetParseError("File content is not a valid XLSX workbook.") from exc

        try:
            sheet = workbook.active
            if sheet is None:
                return
            try:
                for row in sheet.iter_rows(values_only=True):
                    row_list = list(row)
                    if any(cell is not None and str(cell).strip() != "" for cell in row_list):
                        yield row_list
            except (
                BadZipFile,
                InvalidFileException,
                OSError,
                ValueError,
                KeyError,
                EOFError,
                ET.ParseError,
                zlib.error,
            ) as exc:
                raise DatasetParseError("File content is not a valid XLSX workbook.") from exc
        finally:
            workbook.close()
        return

    raise DatasetParseError(f"Unsupported dataset format: {file_format}")


def read_dataset_preview(
    file_path: Path,
    file_format: str,
    column_names: list[str],
    column_schema: list[dict[str, Any]],
    limit: int,
    offset: int,
) -> list[dict[str, CellValue]]:
    """Read a paginated slice of rows from a stored CSV or XLSX file."""
    type_by_col: dict[str, ColumnType] = {
        col["name"]: col.get("type", "string") for col in column_schema
    }
    col_types = [type_by_col.get(name, "string") for name in column_names]

    iterator = iter(iter_dataset_rows(file_path, file_format))
    try:
        next(iterator)
    except StopIteration:
        return []

    result: list[dict[str, CellValue]] = []
    end_index = offset + limit
    for idx, raw_row in enumerate(iterator):
        if idx < offset:
            continue
        if idx >= end_index:
            break

        record: dict[str, CellValue] = {}
        for col_idx, col_name in enumerate(column_names):
            raw_val = raw_row[col_idx] if col_idx < len(raw_row) else None
            record[col_name] = _coerce_typed_cell(raw_val, col_types[col_idx])
        result.append(record)
    return result
