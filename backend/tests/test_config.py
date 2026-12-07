import logging

from pydantic import ValidationError
import pytest

from app.core.config import Settings, get_settings
from app.core.logging_config import configure_logging


def test_settings_defaults():
    cfg = Settings(_env_file=None)

    assert cfg.APP_NAME == "InsightX API"
    assert cfg.API_V1_PREFIX == "/api/v1"
    assert cfg.ENVIRONMENT == "development"
    assert cfg.LOG_LEVEL == "INFO"
    assert cfg.DATABASE_URL == "sqlite:///./insightx.db"
    assert cfg.is_sqlite is True
    assert cfg.is_production is False


def test_settings_env_overrides(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("LOG_LEVEL", "warning")
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pass@db:5432/insightx")
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://app.insightx.io, https://admin.insightx.io")
    monkeypatch.setenv("DB_POOL_SIZE", "12")

    cfg = Settings(_env_file=None)

    assert cfg.ENVIRONMENT == "production"
    assert cfg.LOG_LEVEL == "WARNING"
    assert cfg.is_sqlite is False
    assert cfg.is_production is True
    assert cfg.ALLOWED_ORIGINS == ["https://app.insightx.io", "https://admin.insightx.io"]
    assert cfg.DB_POOL_SIZE == 12


def test_settings_allowed_origins_json_and_empty(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", '["http://localhost:3000", "http://localhost:5173"]')
    cfg_json = Settings(_env_file=None)
    assert cfg_json.ALLOWED_ORIGINS == ["http://localhost:3000", "http://localhost:5173"]

    monkeypatch.setenv("ALLOWED_ORIGINS", "")
    cfg_empty = Settings(_env_file=None)
    assert cfg_empty.ALLOWED_ORIGINS == []


def test_settings_invalid_log_level_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("LOG_LEVEL", "VERBOSE")

    with pytest.raises(ValidationError, match="Invalid LOG_LEVEL"):
        Settings(_env_file=None)


def test_get_settings_returns_cached_instance():
    assert get_settings() is get_settings()


def test_configure_logging_sets_level():
    configure_logging("DEBUG")
    assert logging.getLogger("insightx").level == logging.DEBUG
    configure_logging("INFO")
    assert logging.getLogger("insightx").level == logging.INFO
