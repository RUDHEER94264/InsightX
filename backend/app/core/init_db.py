"""Explicit database schema initialization utilities.

Tables are never created as a side effect of importing application modules.
Invoke ``init_db()`` explicitly or run ``python -m app.core.init_db`` for
local development setup before Alembic migrations are introduced in Phase 3.
"""

import importlib
import logging

from sqlalchemy import Engine

from app.core.database import Base, check_database_connection, engine
from app.core.logging_config import configure_logging

logger = logging.getLogger("insightx.database")


def init_db(target_engine: Engine | None = None) -> None:
    """Import ORM models and create missing database tables explicitly."""
    importlib.import_module("app.models")
    db_engine = target_engine or engine
    Base.metadata.create_all(bind=db_engine)
    logger.info(
        "Database metadata initialized for dialect '%s' (%d table(s) registered)",
        db_engine.dialect.name,
        len(Base.metadata.tables),
    )


def main() -> None:
    """CLI entrypoint to verify database connectivity and initialize tables."""
    configure_logging()
    if not check_database_connection():
        raise RuntimeError("Database connection verification failed during initialization.")
    init_db()


if __name__ == "__main__":
    main()
