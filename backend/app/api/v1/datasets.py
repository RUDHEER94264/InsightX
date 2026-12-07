"""Dataset upload, listing, metadata inspection, preview, and deletion routes."""

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.dataset import (
    DatasetDeleteResponse,
    DatasetListResponse,
    DatasetPreviewResponse,
    DatasetResponse,
)
from app.schemas.profiling import ColumnProfileResponse, DatasetProfileResponse
from app.services.dataset_service import (
    delete_dataset,
    get_dataset_details,
    get_dataset_preview,
    list_datasets,
    upload_dataset,
)
from app.services.profiling_service import get_column_profile, get_dataset_profile

router = APIRouter(prefix="/datasets", tags=["Datasets"])


@router.post(
    "/upload",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_dataset_endpoint(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> DatasetResponse:
    """Upload, validate, profile, and store a CSV or XLSX dataset."""
    return await upload_dataset(file=file, db=db, app_settings=app_settings)


@router.get("", response_model=DatasetListResponse)
def list_datasets_endpoint(
    search: str | None = Query(default=None, description="Filter by original filename"),
    q: str | None = Query(default=None, description="Alias for filename search"),
    db: Session = Depends(get_db),
) -> DatasetListResponse:
    """List uploaded datasets with optional filename search."""
    return list_datasets(db=db, search=search if search is not None else q)


@router.get("/{dataset_id}", response_model=DatasetResponse)
def get_dataset_endpoint(
    dataset_id: str,
    db: Session = Depends(get_db),
) -> DatasetResponse:
    """Retrieve complete stored metadata for a dataset."""
    return get_dataset_details(db=db, dataset_id=dataset_id)


@router.get("/{dataset_id}/preview", response_model=DatasetPreviewResponse)
def preview_dataset_endpoint(
    dataset_id: str,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> DatasetPreviewResponse:
    """Retrieve paginated rows and column schema for a stored dataset."""
    return get_dataset_preview(
        db=db,
        dataset_id=dataset_id,
        app_settings=app_settings,
        limit=limit,
        offset=offset,
    )


@router.get("/{dataset_id}/profile", response_model=DatasetProfileResponse)
def profile_dataset_endpoint(
    dataset_id: str,
    bins: int = Query(default=10, ge=1, le=50),
    top_k: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> DatasetProfileResponse:
    """Return complete statistical profiling for an uploaded dataset."""
    return get_dataset_profile(
        db=db,
        dataset_id=dataset_id,
        app_settings=app_settings,
        bins=bins,
        top_k=top_k,
    )


@router.get("/{dataset_id}/profile/{column_name}", response_model=ColumnProfileResponse)
def profile_column_endpoint(
    dataset_id: str,
    column_name: str,
    bins: int = Query(default=10, ge=1, le=50),
    top_k: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> ColumnProfileResponse:
    """Return detailed statistical profiling for a single column."""
    return get_column_profile(
        db=db,
        dataset_id=dataset_id,
        column_name=column_name,
        app_settings=app_settings,
        bins=bins,
        top_k=top_k,
    )


@router.delete("/{dataset_id}", response_model=DatasetDeleteResponse)
def delete_dataset_endpoint(
    dataset_id: str,
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> DatasetDeleteResponse:
    """Delete a dataset record and its stored file."""
    return delete_dataset(db=db, dataset_id=dataset_id, app_settings=app_settings)
