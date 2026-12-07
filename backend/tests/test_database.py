from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import Column, Integer, MetaData, String, Table, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core import database as db_module
from app.core.database import (
    Base,
    build_engine,
    check_database_connection,
    get_db,
    normalize_database_url,
    session_scope,
)
from app.core.init_db import init_db
from app.main import app


def test_normalize_database_url():
    assert (
        normalize_database_url("postgres://user:pass@localhost:5432/insightx")
        == "postgresql+psycopg://user:pass@localhost:5432/insightx"
    )
    assert (
        normalize_database_url("postgresql://user:pass@localhost:5432/insightx")
        == "postgresql+psycopg://user:pass@localhost:5432/insightx"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@localhost:5432/insightx")
        == "postgresql+psycopg://user:pass@localhost:5432/insightx"
    )
    assert normalize_database_url("sqlite:///./insightx.db") == "sqlite:///./insightx.db"


def test_sqlite_connection_and_foreign_keys(tmp_path: Path):
    db_file = tmp_path / "test_insightx.db"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    try:
        assert check_database_connection(test_engine) is True
        with test_engine.connect() as conn:
            assert conn.execute(text("SELECT 1")).scalar() == 1
            assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1
    finally:
        test_engine.dispose()


def test_check_database_connection_returns_false_on_failure(tmp_path: Path):
    missing_dir = tmp_path / "nonexistent_dir" / "bad.db"
    bad_engine = build_engine(f"sqlite:///{missing_dir.as_posix()}")
    try:
        assert check_database_connection(bad_engine) is False
    finally:
        bad_engine.dispose()


def test_postgresql_engine_configuration():
    pg_engine = build_engine("postgresql://user:pass@localhost:5432/insightx")
    try:
        assert pg_engine.dialect.name == "postgresql"
        assert pg_engine.url.drivername == "postgresql+psycopg"
        assert pg_engine.pool.size() == 5
    finally:
        pg_engine.dispose()


def test_get_db_session_lifecycle_and_rollback(tmp_path: Path):
    db_file = tmp_path / "lifecycle.db"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    TestSessionLocal = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    try:
        with test_engine.begin() as conn:
            conn.execute(text("CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL)"))

        with patch.object(db_module, "SessionLocal", TestSessionLocal):
            gen = get_db()
            session = next(gen)
            session.execute(text("INSERT INTO items (id, name) VALUES (1, 'first')"))
            session.commit()
            gen.close()

            with pytest.raises(RuntimeError, match="boom"):
                gen_err = get_db()
                err_session = next(gen_err)
                err_session.execute(text("INSERT INTO items (id, name) VALUES (2, 'rolled_back')"))
                gen_err.throw(RuntimeError("boom"))

        with test_engine.connect() as conn:
            rows = conn.execute(text("SELECT id, name FROM items ORDER BY id")).fetchall()
            assert rows == [(1, "first")]
    finally:
        test_engine.dispose()


def test_session_scope_commit_and_rollback(tmp_path: Path):
    db_file = tmp_path / "scope.db"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    TestSessionLocal = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    try:
        with test_engine.begin() as conn:
            conn.execute(text("CREATE TABLE logs (id INTEGER PRIMARY KEY, label TEXT NOT NULL)"))

        with session_scope(TestSessionLocal) as session:
            session.execute(text("INSERT INTO logs (id, label) VALUES (1, 'committed')"))

        with pytest.raises(ValueError, match="abort"):
            with session_scope(TestSessionLocal) as session:
                session.execute(text("INSERT INTO logs (id, label) VALUES (2, 'aborted')"))
                raise ValueError("abort")

        with test_engine.connect() as conn:
            rows = conn.execute(text("SELECT id, label FROM logs ORDER BY id")).fetchall()
            assert rows == [(1, "committed")]
    finally:
        test_engine.dispose()


def test_init_db_explicit_table_creation(tmp_path: Path):
    db_file = tmp_path / "init_db.db"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")

    # Verify importing database/init_db did not create the target SQLite file yet
    assert not db_file.exists()

    temp_metadata = MetaData(naming_convention=Base.metadata.naming_convention)
    Table(
        "temp_init_probe",
        temp_metadata,
        Column("id", Integer, primary_key=True),
        Column("name", String(50), nullable=False),
    )

    try:
        with patch.object(Base, "metadata", temp_metadata):
            init_db(test_engine)

        assert db_file.exists()
        inspector = inspect(test_engine)
        assert "temp_init_probe" in inspector.get_table_names()
    finally:
        test_engine.dispose()


def test_app_lifespan_startup_and_shutdown(tmp_path: Path):
    from app import main as main_module

    test_engine = build_engine(f"sqlite:///{(tmp_path / 'lifespan.db').as_posix()}")
    with (
        patch.object(main_module, "engine", test_engine),
        patch.object(
            main_module,
            "check_database_connection",
            return_value=check_database_connection(test_engine),
        ),
    ):
        with TestClient(app) as client:
            response = client.get("/api/v1/health")
            assert response.status_code == 200
