"""FastAPI application entrypoint and lifecycle configuration."""

from contextlib import asynccontextmanager
import logging
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.database import check_database_connection, engine
from app.core.exception_handlers import register_exception_handlers
from app.core.init_db import init_db
from app.core.logging_config import configure_logging

configure_logging()

logger = logging.getLogger("insightx")


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncGenerator[None, None]:
    """Manage startup diagnostics and clean shutdown of database resources."""
    db_ok = check_database_connection(engine)
    if db_ok:
        init_db(engine)
    logger.info(
        "Starting %s v%s (env=%s, db_dialect=%s, db_ready=%s)",
        settings.APP_NAME,
        settings.APP_VERSION,
        settings.ENVIRONMENT,
        engine.dialect.name,
        db_ok,
    )
    try:
        yield
    finally:
        engine.dispose()
        logger.info("Disposed database engine on application shutdown")


app = FastAPI(
    title=settings.APP_NAME,
    description=settings.APP_DESCRIPTION,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

register_exception_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root() -> dict[str, str]:
    """Return basic application metadata at the root path."""
    logger.info("Root endpoint accessed")

    return {
        "application": "InsightX",
        "status": "running",
        "version": settings.APP_VERSION,
    }


app.include_router(api_router)
