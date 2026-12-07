# InsightX Backend

FastAPI backend for **InsightX** — a professional dataset explorer and analytics platform.

## Architecture Overview

```text
backend/
├── app/
│   ├── api/v1/          # Versioned API routes (/api/v1)
│   ├── core/            # Config, logging, exception handlers, DB engine & init
│   ├── models/          # SQLAlchemy ORM models (registered on Base.metadata)
│   ├── schemas/         # Pydantic request/response schemas
│   ├── services/        # Business logic and data processing services
│   └── main.py          # FastAPI application and lifespan hooks
├── tests/               # Pytest unit and integration tests
├── .env.example         # Environment variable template
├── pyproject.toml       # Pytest configuration
└── requirements.txt     # Python dependencies
```

## Setup

### 1. Create and Activate Virtual Environment

From `C:\Users\medid\InsightX\backend`:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 2. Install Dependencies

```powershell
pip install -r requirements.txt
```

#### Windows Application Control Note (SQLAlchemy Pure-Python Mode)

On Windows 11 systems with Application Control policies enabled, SQLAlchemy's optional compiled Cython `.pyd` extensions (e.g., `_collections_cy.cp314-win_amd64.pyd`) may be blocked from loading.

Reinstall SQLAlchemy in its supported pure-Python mode without compiled C extensions:

```powershell
$env:DISABLE_SQLALCHEMY_CEXT="1"
.\.venv\Scripts\python.exe -m pip install --no-binary sqlalchemy --force-reinstall --no-deps sqlalchemy==2.1.10
```

> **Note:** On this Windows environment, `psycopg-binary` (`pq.dll`) and `pandas._libs.tslibs.period` may also be subject to Application Control policies when loaded locally. SQLite works out of the box via Python's standard-library `sqlite3` driver for local development, while PostgreSQL (`psycopg`) is intended for production deployments.

### 3. Configure Environment Variables

Copy `.env.example` to `.env` inside `backend/` and adjust values as needed:

```powershell
Copy-Item .env.example .env
```

| Variable | Default | Description |
| --- | --- | --- |
| `APP_NAME` | `InsightX API` | OpenAPI / FastAPI application title |
| `APP_DESCRIPTION` | `Professional Dataset Explorer and Analytics Platform` | OpenAPI description |
| `APP_VERSION` | `1.0.0` | Application semantic version |
| `ENVIRONMENT` | `development` | `development`, `staging`, `production`, or `test` |
| `DEBUG` | `false` | Debug flag |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR`, or `CRITICAL` |
| `API_V1_PREFIX` | `/api/v1` | URL prefix for v1 API endpoints |
| `DATABASE_URL` | `sqlite:///./insightx.db` | SQLAlchemy database connection URL |
| `DB_ECHO` | `false` | Log SQL statements when `true` |
| `DB_POOL_SIZE` | `5` | Connection pool size (non-SQLite engines) |
| `DB_MAX_OVERFLOW` | `10` | Max overflow connections (non-SQLite engines) |
| `DB_POOL_TIMEOUT` | `30` | Pool checkout timeout in seconds |
| `DB_POOL_RECYCLE` | `1800` | Connection recycle interval in seconds |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | CORS allowed origins (comma-separated or JSON array) |

## Database Initialization & Migrations

Tables are **never** created automatically during module imports.

To verify connectivity and initialize database tables explicitly:

```powershell
.\.venv\Scripts\python.exe -m app.core.init_db
```

- **Local development**: Uses SQLite (`sqlite:///./insightx.db`) with `PRAGMA foreign_keys=ON` enabled on each connection.
- **Production**: Set `DATABASE_URL` to a PostgreSQL connection string (`postgresql+psycopg://...` or `postgresql://...`). Connection pooling (`pool_pre_ping`, `pool_size`, `max_overflow`, `pool_timeout`, `pool_recycle`) is configured automatically.
- **Migration readiness**: `Base.metadata` uses deterministic constraint naming conventions (`ix`, `uq`, `ck`, `fk`, `pk`) and `app/models/__init__.py` acts as the central model registry for Alembic adoption in Phase 3 when ORM models are introduced.

## Running the Backend

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Available endpoints:
- `GET /` — Application metadata
- `GET /api/v1/health` — Liveness check
- `GET /api/v1/health/db` — Database readiness check (`SELECT 1`)
- `GET /docs` — Swagger UI documentation
- `GET /redoc` — ReDoc documentation

## Running Tests

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
