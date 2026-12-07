"""Health and database readiness endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.health import DatabaseHealthResponse, HealthResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return basic application liveness status."""
    return HealthResponse(
        status="healthy",
        application="InsightX",
        message="InsightX backend is running",
    )


@router.get("/health/db", response_model=DatabaseHealthResponse)
def database_health_check(
    db: Session = Depends(get_db),
    app_settings: Settings = Depends(get_settings),
) -> DatabaseHealthResponse:
    """Verify active database connectivity via a lightweight SELECT 1 query."""
    try:
        result = db.execute(text("SELECT 1")).scalar()
        if result != 1:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database health check returned an unexpected result",
            )
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection unavailable",
        ) from exc

    dialect = db.bind.dialect.name if db.bind is not None else "unknown"
    return DatabaseHealthResponse(
        status="healthy",
        database="connected",
        dialect=dialect,
        environment=app_settings.ENVIRONMENT,
    )
