"""Pydantic response schemas for application and database health checks."""

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Liveness response for the InsightX API."""

    status: str
    application: str
    message: str


class DatabaseHealthResponse(BaseModel):
    """Readiness response including database connectivity status."""

    status: str
    database: str
    dialect: str
    environment: str
