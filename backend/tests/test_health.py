from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from app.core.database import build_engine, get_db
from app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["application"] == "InsightX"
    assert response.json()["status"] == "running"


def test_health_check():
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "application": "InsightX",
        "message": "InsightX backend is running",
    }


def test_database_health_check_connected():
    test_engine = build_engine("sqlite:///:memory:")
    TestSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        response = client.get("/api/v1/health/db")
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "healthy"
    assert payload["database"] == "connected"
    assert payload["dialect"] == "sqlite"


def test_database_health_check_unavailable():
    class FailingSession:
        def execute(self, *_args, **_kwargs):
            raise SQLAlchemyError("Simulated connection failure")

    def override_get_db():
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        response = client.get("/api/v1/health/db")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "HTTP_ERROR",
            "message": "Database connection unavailable",
        }
    }
