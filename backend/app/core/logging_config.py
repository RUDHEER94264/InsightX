"""Centralized logging configuration for InsightX."""

import logging

from app.core.config import settings


def configure_logging(level: str | int | None = None) -> None:
    """Configure root and application loggers with a uniform format."""
    resolved_level = settings.LOG_LEVEL if level is None else level
    if isinstance(resolved_level, str):
        resolved_level = getattr(logging, resolved_level.strip().upper(), logging.INFO)

    logging.basicConfig(
        level=resolved_level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        force=True,
    )
    logging.getLogger("insightx").setLevel(resolved_level)
