from datetime import date
import io
import math
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import openpyxl
import pytest
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.core.database import Base, build_engine, get_db
from app.main import app
from app.services import profiling_service


def _make_xlsx_bytes(rows: list[list[object]]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()
    return buf.getvalue()


@pytest.fixture()
def profile_client(tmp_path: Path):
    db_file = tmp_path / "profiling_test.db"
    upload_dir = tmp_path / "uploads"
    test_engine = build_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=test_engine)
    TestSessionLocal = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    test_settings = Settings(
        _env_file=None,
        DATABASE_URL=f"sqlite:///{db_file.as_posix()}",
        UPLOAD_DIR=str(upload_dir),
        MAX_UPLOAD_SIZE_BYTES=1024 * 1024,
    )

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: test_settings

    client = TestClient(app)
    try:
        yield client
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def test_csv_overview_duplicates_missing_and_numeric_math(profile_client: TestClient):
    # Hand-verified dataset:
    # 6 rows, 5 columns -> 30 total cells
    # Values in `score`: [10, 20, 20, 30, 70, NULL] -> 5 valid, 1 missing (16.67%)
    #   sorted = [10, 20, 20, 30, 70]
    #   min=10, max=70, range=60, mean=30, median=20, mode=20 (count=2)
    #   sample variance = ((10-30)^2 + (20-30)^2 + (20-30)^2 + (30-30)^2 + (70-30)^2) / 4 = 2200/4 = 550.0
    #   sample std_dev = sqrt(550) = 23.4521
    #   q1 = 20.0, q2 = 20.0, q3 = 30.0, iqr = 10.0
    # Duplicate rows: row 3 duplicates row 2 -> 1 duplicate row (20.0%)
    # Missing cells: region has 1 NULL -> 1 missing cell out of 25 (4.0%)
    csv_bytes = (
        b"numeric_id,region,score,active,order_date\n"
        b"20260101,North,10,true,2026-01-01\n"
        b"20260102,East,20,false,2026-01-05\n"
        b"20260102,East,20,false,2026-01-05\n"
        b"20260103,East,30,true,2026-01-10\n"
        b"20260104,,70,true,2026-01-20\n"
    )
    # With 5 rows, 5 cols = 25 cells:
    # - numeric_id: numeric (NOT date!), 5 non-null
    # - region: categorical, 1 missing (20.0%), unique=2 (East: 3 -> 75.0%, North: 1 -> 25.0%)
    # - score: [10, 20, 20, 30, 70], mean=30, median=20, mode=20 (2), var=550, std=23.4521, q1=20, q2=20, q3=30, iqr=10
    # - active: boolean, true=3 (60%), false=2 (40%)
    # - order_date: date, earliest=2026-01-01, latest=2026-01-20, range=19 days
    # - duplicate_row_count = 1 (row 3 repeats row 2), duplicate_percentage = 20.0%
    # - total_missing_cells = 1, overall_missing_percentage = 1/25 = 4.0%
    up = profile_client.post(
        "/api/v1/datasets/upload",
        files={"file": ("metrics.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 201
    ds_id = up.json()["id"]

    resp = profile_client.get(f"/api/v1/datasets/{ds_id}/profile?bins=3&top_k=10")
    assert resp.status_code == 200
    data = resp.json()

    ov = data["overview"]
    assert ov["total_rows"] == 5
    assert ov["total_columns"] == 5
    assert ov["total_cells"] == 25
    assert ov["total_missing_cells"] == 1
    assert ov["overall_missing_percentage"] == 4.0
    assert ov["duplicate_row_count"] == 1
    assert ov["duplicate_percentage"] == 20.0
    assert ov["memory_usage_bytes"] > 0
    assert ov["numeric_columns"] == ["numeric_id", "score"]
    assert ov["categorical_columns"] == ["region"]
    assert ov["date_columns"] == ["order_date"]
    assert ov["boolean_columns"] == ["active"]

    cols = {c["column_name"]: c for c in data["columns"]}

    # Numeric IDs must NOT be mistaken for dates
    assert cols["numeric_id"]["detected_type"] == "numeric"

    # Numeric stats verification
    score_col = cols["score"]
    assert score_col["detected_type"] == "numeric"
    assert score_col["non_null_count"] == 5
    assert score_col["missing_count"] == 0
    assert score_col["unique_value_count"] == 4
    assert score_col["unique_percentage"] == 80.0

    ns = score_col["numeric_stats"]
    assert ns["minimum"] == 10.0
    assert ns["maximum"] == 70.0
    assert ns["range"] == 60.0
    assert ns["mean"] == 30.0
    assert ns["median"] == 20.0
    assert ns["mode"] == 20.0
    assert ns["mode_count"] == 2
    assert ns["variance"] == 550.0
    assert ns["standard_deviation"] == round(math.sqrt(550.0), 4)
    assert ns["variance_type"] == "sample"
    assert ns["q1"] == 20.0
    assert ns["q2"] == 20.0
    assert ns["q3"] == 30.0
    assert ns["interquartile_range"] == 10.0

    # Histogram verification (3 bins across [10, 70], width = 20 -> [10,30), [30,50), [50,70])
    hist = score_col["histogram"]
    assert hist["bin_count"] == 3
    assert hist["minimum"] == 10.0
    assert hist["maximum"] == 70.0
    assert [b["count"] for b in hist["bins"]] == [3, 1, 1]
    assert sum(b["count"] for b in hist["bins"]) == 5

    # Categorical stats verification
    reg = cols["region"]
    assert reg["missing_count"] == 1
    assert reg["missing_percentage"] == 20.0
    cs = reg["categorical_stats"]
    assert cs["unique_categories"] == 2
    assert cs["most_frequent_value"] == "East"
    assert cs["most_frequent_count"] == 3
    assert cs["top_values"] == [
        {"value": "East", "count": 3, "percentage": 75.0},
        {"value": "North", "count": 1, "percentage": 25.0},
    ]

    # Date stats verification
    dt = cols["order_date"]
    assert dt["date_stats"]["earliest_date"] == "2026-01-01"
    assert dt["date_stats"]["latest_date"] == "2026-01-20"
    assert dt["date_stats"]["date_range_days"] == 19
    assert dt["date_stats"]["valid_date_count"] == 5
    assert dt["date_stats"]["invalid_date_count"] == 0
    assert dt["date_stats"]["missing_date_count"] == 0

    # Boolean stats verification
    act = cols["active"]
    assert act["boolean_stats"]["true_count"] == 3
    assert act["boolean_stats"]["false_count"] == 2


def test_even_numeric_quartiles_empty_mixed_and_invalid_dates(profile_client: TestClient):
    # Even numeric [2, 4, 6, 8, NULL]:
    #   mean = 5.0, median = 5.0, q1 = 3.5, q2 = 5.0, q3 = 6.5, iqr = 3.0
    #   sample variance = ((9+1+1+9)/3) = 20/3 = 6.6667, std = 2.582
    # Empty column: all NULL -> missing_count = 5, missing_percentage = 100.0, unique = 0
    # Mixed column: ["10", "20", "bad", "30", "40"] -> detected as categorical safely
    # Date with invalid values: ["2026-02-01", "2026-02-10", "2026-02-20", "2026-02-30", NULL]
    #   3 valid dates out of 4 non-null (75% >= 60%) -> detected as date
    #   invalid_date_count = 1 ("2026-02-30"), missing_date_count = 1, range = 19 days
    csv_bytes = (
        b"even_num,empty_col,mixed_col,event_date\n"
        b"2,,10,2026-02-01\n"
        b"4,,20,2026-02-10\n"
        b"6,,bad,2026-02-20\n"
        b"8,,30,2026-02-30\n"
        b",,40,\n"
    )
    up = profile_client.post(
        "/api/v1/datasets/upload",
        files={"file": ("edge_cases.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 201
    ds_id = up.json()["id"]

    even_resp = profile_client.get(f"/api/v1/datasets/{ds_id}/profile/even_num?bins=2")
    assert even_resp.status_code == 200
    even_col = even_resp.json()
    ns = even_col["numeric_stats"]
    assert ns["mean"] == 5.0
    assert ns["median"] == 5.0
    assert ns["q1"] == 3.5
    assert ns["q2"] == 5.0
    assert ns["q3"] == 6.5
    assert ns["interquartile_range"] == 3.0
    assert ns["variance"] == round(20 / 3, 4)
    assert ns["standard_deviation"] == round(math.sqrt(20 / 3), 4)

    empty_col = profile_client.get(f"/api/v1/datasets/{ds_id}/profile/empty_col").json()
    assert empty_col["non_null_count"] == 0
    assert empty_col["missing_count"] == 5
    assert empty_col["missing_percentage"] == 100.0
    assert empty_col["unique_value_count"] == 0

    mixed_col = profile_client.get(f"/api/v1/datasets/{ds_id}/profile/mixed_col").json()
    assert mixed_col["detected_type"] == "categorical"
    assert mixed_col["categorical_stats"]["unique_categories"] == 5

    date_col = profile_client.get(f"/api/v1/datasets/{ds_id}/profile/event_date").json()
    assert date_col["detected_type"] == "date"
    assert date_col["date_stats"]["valid_date_count"] == 3
    assert date_col["date_stats"]["invalid_date_count"] == 1
    assert date_col["date_stats"]["missing_date_count"] == 1
    assert date_col["date_stats"]["earliest_date"] == "2026-02-01"
    assert date_col["date_stats"]["latest_date"] == "2026-02-20"
    assert date_col["date_stats"]["date_range_days"] == 19


def test_xlsx_profiling_constant_histogram_and_top_k(profile_client: TestClient):
    rows: list[list[object]] = [["item", "constant_val", "day"]]
    for idx in range(1, 13):
        rows.append([f"Cat_{idx % 11}", 42, date(2026, 3, idx)])

    xlsx_bytes = _make_xlsx_bytes(rows)
    up = profile_client.post(
        "/api/v1/datasets/upload",
        files={
            "file": (
                "xlsx_profile.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert up.status_code == 201
    ds_id = up.json()["id"]

    prof_resp = profile_client.get(f"/api/v1/datasets/{ds_id}/profile?top_k=5")
    assert prof_resp.status_code == 200
    prof = prof_resp.json()
    assert prof["file_format"] == "xlsx"
    assert prof["overview"]["total_rows"] == 12
    assert prof["overview"]["total_columns"] == 3

    cols = {c["column_name"]: c for c in prof["columns"]}
    assert len(cols["item"]["categorical_stats"]["top_values"]) == 5
    assert cols["item"]["categorical_stats"]["unique_categories"] == 11

    const_col = cols["constant_val"]
    assert const_col["numeric_stats"]["minimum"] == 42.0
    assert const_col["numeric_stats"]["maximum"] == 42.0
    assert const_col["numeric_stats"]["variance"] == 0.0
    assert const_col["histogram"]["bin_count"] == 1
    assert const_col["histogram"]["bins"][0]["count"] == 12

    assert cols["day"]["detected_type"] == "date"
    assert cols["day"]["date_stats"]["date_range_days"] == 11


def test_profiling_errors_and_cache_reuse(profile_client: TestClient):
    csv_bytes = b"a,b\n1,x\n2,y\n"
    up = profile_client.post(
        "/api/v1/datasets/upload",
        files={"file": ("cache_test.csv", csv_bytes, "text/csv")},
    )
    ds_id = up.json()["id"]

    # Invalid dataset IDs
    assert profile_client.get("/api/v1/datasets/missing-id/profile").status_code == 404
    assert profile_client.get("/api/v1/datasets/missing-id/profile/a").status_code == 404

    # Invalid column name
    bad_col = profile_client.get(f"/api/v1/datasets/{ds_id}/profile/no_such_col")
    assert bad_col.status_code == 404
    assert "no_such_col" in bad_col.json()["error"]["message"]

    # Verify second column request hits in-memory profile cache without re-computing
    profiling_service.invalidate_dataset_profile_cache(ds_id)
    with patch.object(
        profiling_service,
        "compute_dataset_profile",
        wraps=profiling_service.compute_dataset_profile,
    ) as spy_compute:
        assert profile_client.get(f"/api/v1/datasets/{ds_id}/profile").status_code == 200
        assert profile_client.get(f"/api/v1/datasets/{ds_id}/profile/a").status_code == 200
        assert profile_client.get(f"/api/v1/datasets/{ds_id}/profile/b").status_code == 200
        assert spy_compute.call_count == 1
