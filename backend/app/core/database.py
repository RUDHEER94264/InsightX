"""SQLAlchemy engine, declarative base, session lifecycle, and health helpers."""

from contextlib import contextmanager
import logging
from typing import Any, Generator

from sqlalchemy import Engine, MetaData, create_engine, event, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings

logger = logging.getLogger("insightx.database")

NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Declarative base class for all InsightX SQLAlchemy ORM models."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs to use the configured psycopg v3 driver."""
    url = database_url.strip()
    if url.startswith("postgres://"):
        return f"postgresql+psycopg://{url[len('postgres://'):]}"
    if url.startswith("postgresql://"):
        return f"postgresql+psycopg://{url[len('postgresql://'):]}"
    return url


def _is_sqlite_url(database_url: str) -> bool:
    return database_url.strip().lower().startswith("sqlite")


def _is_sqlite_memory_url(database_url: str) -> bool:
    normalized = database_url.strip().lower()
    return normalized in {"sqlite://", "sqlite:///:memory:"} or "mode=memory" in normalized


def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def build_engine(
    database_url: str | None = None,
    *,
    echo: bool | None = None,
) -> Engine:
    """Create a configured SQLAlchemy Engine for SQLite or PostgreSQL."""
    resolved_url = normalize_database_url(database_url or settings.DATABASE_URL)
    resolved_echo = settings.DB_ECHO if echo is None else echo

    engine_kwargs: dict[str, Any] = {
        "echo": resolved_echo,
        "pool_pre_ping": True,
    }

    if _is_sqlite_url(resolved_url):
        engine_kwargs["connect_args"] = {"check_same_thread": False}
        if _is_sqlite_memory_url(resolved_url):
            engine_kwargs["poolclass"] = StaticPool
    else:
        engine_kwargs["pool_size"] = settings.DB_POOL_SIZE
        engine_kwargs["max_overflow"] = settings.DB_MAX_OVERFLOW
        engine_kwargs["pool_timeout"] = settings.DB_POOL_TIMEOUT
        engine_kwargs["pool_recycle"] = settings.DB_POOL_RECYCLE

    target_engine = create_engine(resolved_url, **engine_kwargs)

    if _is_sqlite_url(resolved_url):
        event.listen(target_engine, "connect", _enable_sqlite_foreign_keys)

    return target_engine


engine = build_engine()

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


@contextmanager
def session_scope(
    session_factory: sessionmaker[Session] | None = None,
) -> Generator[Session, None, None]:
    """Transactional context manager for scripts and non-HTTP operations."""
    factory = session_factory or SessionLocal
    db = factory()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def check_database_connection(target_engine: Engine | None = None) -> bool:
    """Verify database connectivity by executing a lightweight SELECT 1 query."""
    db_engine = target_engine or engine
    try:
        with db_engine.connect() as connection:
            result = connection.execute(text("SELECT 1")).scalar()
            return result == 1
    except (SQLAlchemyError, OSError, ImportError) as exc:
        logger.warning("Database connectivity check failed: %s", exc)
        return False
