"""Dataset storage, validation, persistence, preview, and deletion services."""

import logging
from pathlib import Path
import re
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.dataset import Dataset
from app.schemas.dataset import (
    DatasetColumnSchema,
    DatasetDeleteResponse,
    DatasetListResponse,
    DatasetPreviewResponse,
    DatasetResponse,
)
from app.services.dataset_parser import (
    DatasetParseError,
    extract_dataset_metadata,
    read_dataset_preview,
)

logger = logging.getLogger("insightx.datasets")

SUPPORTED_EXTENSIONS = {".csv": "csv", ".xlsx": "xlsx"}
UNSAFE_FILENAME_CHARS_RE = re.compile(r"[^\w.\- ()]+")
READ_CHUNK_SIZE = 1024 * 1024


def _get_storage_dir(app_settings: Settings) -> Path:
    storage_dir = Path(app_settings.UPLOAD_DIR).resolve()
    storage_dir.mkdir(parents=True, exist_ok=True)
    return storage_dir


def _sanitize_original_filename(raw_filename: str | None) -> str:
    if not raw_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must include a filename.",
        )

    if "\x00" in raw_filename or "/" in raw_filename or "\\" in raw_filename or ".." in raw_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsafe filename or path traversal is not allowed.",
        )

    basename = Path(raw_filename).name.strip()
    if not basename or basename in {".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename.",
        )

    safe_name = UNSAFE_FILENAME_CHARS_RE.sub("_", basename).strip(" .")
    if not safe_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename.",
        )
    return safe_name[:255]


def _resolve_safe_storage_path(storage_dir: Path, stored_filename: str) -> Path:
    if not stored_filename or "/" in stored_filename or "\\" in stored_filename or "\x00" in stored_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid stored filename.",
        )

    candidate = (storage_dir / stored_filename).resolve()
    if candidate.parent != storage_dir:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsafe file path detected.",
        )
    return candidate


async def _read_upload_with_limit(upload_file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total_size = 0

    while True:
        chunk = await upload_file.read(READ_CHUNK_SIZE)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            max_mb = max_bytes / (1024 * 1024)
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File exceeds maximum allowed upload size of {max_mb:.1f} MB.",
            )
        chunks.append(chunk)

    return b"".join(chunks)


async def upload_dataset(
    file: UploadFile,
    db: Session,
    app_settings: Settings,
) -> DatasetResponse:
    """Validate, store, profile, and persist an uploaded CSV or XLSX dataset."""
    original_filename = _sanitize_original_filename(file.filename)
    extension = Path(original_filename).suffix.lower()
    file_format = SUPPORTED_EXTENSIONS.get(extension)
    if file_format is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file format. Only .csv and .xlsx files are allowed.",
        )

    content = await _read_upload_with_limit(file, app_settings.MAX_UPLOAD_SIZE_BYTES)
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    try:
        row_count, column_count, column_names, column_schema = extract_dataset_metadata(
            content,
            file_format,
        )
    except DatasetParseError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    dataset_id = str(uuid4())
    stored_filename = f"{dataset_id}.{file_format}"
    storage_dir = _get_storage_dir(app_settings)
    target_path = _resolve_safe_storage_path(storage_dir, stored_filename)

    target_path.write_bytes(content)

    dataset = Dataset(
        id=dataset_id,
        original_filename=original_filename,
        stored_filename=stored_filename,
        file_format=file_format,
        file_size=len(content),
        row_count=row_count,
        column_count=column_count,
        column_names=column_names,
        column_schema=column_schema,
    )

    try:
        db.add(dataset)
        db.commit()
        db.refresh(dataset)
    except Exception:
        db.rollback()
        if target_path.is_file():
            target_path.unlink(missing_ok=True)
        raise

    logger.info(
        "Uploaded dataset '%s' (id=%s, format=%s, rows=%d, cols=%d)",
        dataset.original_filename,
        dataset.id,
        dataset.file_format,
        dataset.row_count,
        dataset.column_count,
    )
    return DatasetResponse.model_validate(dataset)


def list_datasets(db: Session, search: str | None = None) -> DatasetListResponse:
    """Return uploaded datasets ordered by most recent first, filtered by filename."""
    stmt = select(Dataset)
    term = (search or "").strip()
    if term:
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        stmt = stmt.where(
            func.lower(Dataset.original_filename).like(f"%{escaped.lower()}%", escape="\\")
        )

    stmt = stmt.order_by(Dataset.uploaded_at.desc(), Dataset.id.desc())
    records = list(db.scalars(stmt).all())
    items = [DatasetResponse.model_validate(record) for record in records]
    return DatasetListResponse(items=items, total=len(items))


def get_dataset_record(db: Session, dataset_id: str) -> Dataset:
    """Fetch a Dataset ORM record by ID or raise 404."""
    dataset = db.get(Dataset, dataset_id)
    if dataset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dataset '{dataset_id}' was not found.",
        )
    return dataset


def get_dataset_details(db: Session, dataset_id: str) -> DatasetResponse:
    """Return stored metadata for a single dataset."""
    dataset = get_dataset_record(db, dataset_id)
    return DatasetResponse.model_validate(dataset)


def get_dataset_preview(
    db: Session,
    dataset_id: str,
    app_settings: Settings,
    *,
    limit: int = 50,
    offset: int = 0,
) -> DatasetPreviewResponse:
    """Return paginated rows from the stored dataset file."""
    dataset = get_dataset_record(db, dataset_id)
    storage_dir = _get_storage_dir(app_settings)
    file_path = _resolve_safe_storage_path(storage_dir, dataset.stored_filename)

    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Stored file for dataset '{dataset_id}' is missing.",
        )

    rows = read_dataset_preview(
        file_path=file_path,
        file_format=dataset.file_format,
        column_names=dataset.column_names,
        column_schema=dataset.column_schema,
        limit=limit,
        offset=offset,
    )

    schema_models = [DatasetColumnSchema.model_validate(col) for col in dataset.column_schema]
    return DatasetPreviewResponse(
        dataset_id=dataset.id,
        original_filename=dataset.original_filename,
        file_format=dataset.file_format,
        columns=dataset.column_names,
        column_schema=schema_models,
        rows=rows,
        total_rows=dataset.row_count,
        limit=limit,
        offset=offset,
    )


def delete_dataset(
    db: Session,
    dataset_id: str,
    app_settings: Settings,
) -> DatasetDeleteResponse:
    """Delete a dataset metadata record and its corresponding stored file."""
    dataset = get_dataset_record(db, dataset_id)
    storage_dir = _get_storage_dir(app_settings)
    file_path = _resolve_safe_storage_path(storage_dir, dataset.stored_filename)

    db.delete(dataset)
    db.commit()

    if file_path.is_file() and file_path.parent == storage_dir:
        file_path.unlink()

    from app.services.profiling_service import invalidate_dataset_profile_cache

    invalidate_dataset_profile_cache(dataset_id)

    logger.info("Deleted dataset '%s' (id=%s)", dataset.original_filename, dataset_id)
    return DatasetDeleteResponse(
        deleted=True,
        dataset_id=dataset_id,
        message=f"Dataset '{dataset.original_filename}' deleted successfully.",
    )
