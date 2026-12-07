from datetime import date
import io
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
import openpyxl
import pytest
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.core.database import Base, build_engine, get_db
from app.main import app
from app.models.dataset import Dataset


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
def dataset_client(tmp_path: Path):
    db_file = tmp_path / "datasets_test.db"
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
        yield client, TestSessionLocal, upload_dir, test_settings
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def test_upload_valid_csv_stores_file_and_metadata(dataset_client):
    client, SessionLocal, upload_dir, _ = dataset_client
    csv_bytes = (
        b"order_id,order_date,region,amount,active\n"
        b"ORD-1,2026-01-10,North,120.5,true\n"
        b"ORD-2,2026-01-11,,250,false\n"
        b"ORD-3,2026-01-12,South,NULL,true\n"
    )

    response = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("sales_2026.csv", csv_bytes, "text/csv")},
    )

    assert response.status_code == 201
    data = response.json()
    assert data["original_filename"] == "sales_2026.csv"
    assert data["file_format"] == "csv"
    assert data["file_size"] == len(csv_bytes)
    assert data["row_count"] == 3
    assert data["column_count"] == 5
    assert data["column_names"] == ["order_id", "order_date", "region", "amount", "active"]
    assert data["stored_filename"] == f"{data['id']}.csv"

    stored_file = upload_dir / data["stored_filename"]
    assert stored_file.is_file()
    assert stored_file.read_bytes() == csv_bytes

    with SessionLocal() as db:
        record = db.get(Dataset, data["id"])
        assert record is not None
        assert record.original_filename == "sales_2026.csv"
        assert record.row_count == 3


def test_upload_valid_xlsx_and_preview(dataset_client):
    client, _, upload_dir, _ = dataset_client
    xlsx_bytes = _make_xlsx_bytes(
        [
            ["id", "created_on", "segment", "revenue"],
            [1, date(2026, 2, 1), "Enterprise", 1500.25],
            [2, date(2026, 2, 2), None, 900],
            [3, date(2026, 2, 3), "SMB", None],
        ]
    )

    upload_resp = client.post(
        "/api/v1/datasets/upload",
        files={
            "file": (
                "quarterly.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )

    assert upload_resp.status_code == 201
    meta = upload_resp.json()
    assert meta["file_format"] == "xlsx"
    assert meta["row_count"] == 3
    assert meta["column_count"] == 4
    assert (upload_dir / meta["stored_filename"]).is_file()

    preview_resp = client.get(f"/api/v1/datasets/{meta['id']}/preview?limit=2&offset=1")
    assert preview_resp.status_code == 200
    preview = preview_resp.json()
    assert preview["total_rows"] == 3
    assert preview["limit"] == 2
    assert preview["offset"] == 1
    assert preview["columns"] == ["id", "created_on", "segment", "revenue"]
    assert preview["rows"] == [
        {"id": 2, "created_on": "2026-02-02", "segment": None, "revenue": 900},
        {"id": 3, "created_on": "2026-02-03", "segment": "SMB", "revenue": None},
    ]


def test_upload_csv_duplicates_mixed_types_and_unique_storage(dataset_client):
    client, _, upload_dir, _ = dataset_client
    csv_bytes = (
        b"sku,qty,price,promo,ship_date\n"
        b"A-1,2,19.99,true,2026-03-01\n"
        b"A-1,2,19.99,true,2026-03-01\n"
        b"B-2,5,45.0,false,2026-03-02\n"
    )

    first = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("inventory.csv", csv_bytes, "text/csv")},
    )
    second = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("inventory.csv", csv_bytes, "text/csv")},
    )

    assert first.status_code == 201
    assert second.status_code == 201
    d1, d2 = first.json(), second.json()
    assert d1["id"] != d2["id"]
    assert d1["stored_filename"] != d2["stored_filename"]
    assert d1["row_count"] == 3
    assert d1["column_count"] == 5
    schema_types = {col["name"]: col["type"] for col in d1["column_schema"]}
    assert schema_types == {
        "sku": "string",
        "qty": "number",
        "price": "number",
        "promo": "boolean",
        "ship_date": "timestamp",
    }
    assert (upload_dir / d1["stored_filename"]).is_file()
    assert (upload_dir / d2["stored_filename"]).is_file()


def test_upload_xlsx_multisheet_and_empty_or_malformed(dataset_client):
    client, _, _, _ = dataset_client

    # Multi-worksheet workbook (uses active first sheet)
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = "Primary"
    ws1.append(["code", "score"])
    ws1.append(["X1", 95])
    ws2 = wb.create_sheet("Secondary")
    ws2.append(["other"])
    ws2.append([999])
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()

    multi_resp = client.post(
        "/api/v1/datasets/upload",
        files={
            "file": (
                "multisheet.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert multi_resp.status_code == 201
    assert multi_resp.json()["column_names"] == ["code", "score"]
    assert multi_resp.json()["row_count"] == 1

    # Empty workbook
    empty_wb = openpyxl.Workbook()
    empty_buf = io.BytesIO()
    empty_wb.save(empty_buf)
    empty_wb.close()
    empty_resp = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("empty.xlsx", empty_buf.getvalue(), "application/octet-stream")},
    )
    assert empty_resp.status_code == 400

    # Malformed XLSX (valid ZIP header with corrupted content)
    corrupt_zip_buf = io.BytesIO()
    import zipfile

    with zipfile.ZipFile(corrupt_zip_buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<broken>")
        zf.writestr("xl/workbook.xml", "<broken>")
    malformed_resp = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("corrupt.xlsx", corrupt_zip_buf.getvalue(), "application/octet-stream")},
    )
    assert malformed_resp.status_code == 400


def test_upload_rejects_unsupported_and_spoofed_files(dataset_client):
    client, _, _, _ = dataset_client

    bad_ext = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("notes.txt", b"a,b\n1,2\n", "text/plain")},
    )
    assert bad_ext.status_code == 400
    assert "Unsupported file format" in bad_ext.json()["error"]["message"]

    legacy_xls = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("legacy.xls", b"a,b\n1,2\n", "application/vnd.ms-excel")},
    )
    assert legacy_xls.status_code == 400

    spoofed_xlsx = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("renamed_csv.xlsx", b"a,b\n1,2\n", "application/octet-stream")},
    )
    assert spoofed_xlsx.status_code == 400
    assert "XLSX" in spoofed_xlsx.json()["error"]["message"]

    spoofed_csv = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("renamed_zip.csv", b"PK\x03\x04\x00\x00binary", "text/csv")},
    )
    assert spoofed_csv.status_code == 400

    binary_csv = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("binary.csv", b"\x89PNG\r\n\x1a\n\x01\x02\x03", "text/csv")},
    )
    assert binary_csv.status_code == 400

    malformed_quote_csv = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("unclosed.csv", b'"col1,col2\n1,2', "text/csv")},
    )
    assert malformed_quote_csv.status_code == 400


def test_upload_rejects_empty_files(dataset_client):
    client, _, _, _ = dataset_client

    zero_bytes = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert zero_bytes.status_code == 400

    whitespace_only = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("blank.csv", b"   \n  \n", "text/csv")},
    )
    assert whitespace_only.status_code == 400

    header_only = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("header_only.csv", b"col1,col2\n", "text/csv")},
    )
    assert header_only.status_code == 400


def test_upload_enforces_max_size_and_rejects_path_traversal(dataset_client):
    client, _, upload_dir, test_settings = dataset_client

    for bad_name in ("../../etc/passwd.csv", "..\\..\\evil.csv", "dir/sub.csv"):
        traversal_resp = client.post(
            "/api/v1/datasets/upload",
            files={"file": (bad_name, b"a,b\n1,2\n", "text/csv")},
        )
        assert traversal_resp.status_code == 400
        assert "Unsafe filename" in traversal_resp.json()["error"]["message"]

    assert not (upload_dir.parent / "passwd.csv").exists()

    with patch.object(test_settings, "MAX_UPLOAD_SIZE_BYTES", 20):
        oversized = client.post(
            "/api/v1/datasets/upload",
            files={"file": ("big.csv", b"col1,col2\n1234567890,abcdefghij\n", "text/csv")},
        )
        assert oversized.status_code == 413


def test_list_search_details_and_pagination(dataset_client):
    client, _, _, _ = dataset_client

    client.post(
        "/api/v1/datasets/upload",
        files={"file": ("customers_eu.csv", b"id,name\n1,Alice\n2,Bob\n3,Cara\n4,Dan\n5,Eve\n", "text/csv")},
    )
    second = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("orders_us.csv", b"id,total\n10,99.5\n", "text/csv")},
    ).json()

    list_all = client.get("/api/v1/datasets")
    assert list_all.status_code == 200
    assert list_all.json()["total"] == 2

    search_resp = client.get("/api/v1/datasets?search=customers")
    assert search_resp.status_code == 200
    assert search_resp.json()["total"] == 1
    eu_id = search_resp.json()["items"][0]["id"]
    assert search_resp.json()["items"][0]["original_filename"] == "customers_eu.csv"

    detail_resp = client.get(f"/api/v1/datasets/{second['id']}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["original_filename"] == "orders_us.csv"

    page1 = client.get(f"/api/v1/datasets/{eu_id}/preview?limit=2&offset=0").json()
    page2 = client.get(f"/api/v1/datasets/{eu_id}/preview?limit=2&offset=2").json()
    page3 = client.get(f"/api/v1/datasets/{eu_id}/preview?limit=2&offset=4").json()

    assert [r["name"] for r in page1["rows"]] == ["Alice", "Bob"]
    assert [r["name"] for r in page2["rows"]] == ["Cara", "Dan"]
    assert [r["name"] for r in page3["rows"]] == ["Eve"]


def test_delete_dataset_and_invalid_ids(dataset_client):
    client, SessionLocal, upload_dir, _ = dataset_client
    unrelated_file = upload_dir.parent / "keep_me.txt"
    unrelated_file.write_text("do not delete", encoding="utf-8")

    created = client.post(
        "/api/v1/datasets/upload",
        files={"file": ("temp.csv", b"x,y\n1,2\n", "text/csv")},
    ).json()
    stored_path = upload_dir / created["stored_filename"]
    assert stored_path.is_file()

    del_resp = client.delete(f"/api/v1/datasets/{created['id']}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True
    assert not stored_path.exists()
    assert unrelated_file.is_file()

    with SessionLocal() as db:
        assert db.get(Dataset, created["id"]) is None

    assert client.get("/api/v1/datasets/non-existent-id").status_code == 404
    assert client.get("/api/v1/datasets/non-existent-id/preview").status_code == 404
    assert client.delete("/api/v1/datasets/non-existent-id").status_code == 404

    # Tampered stored_filename must not allow deletion outside upload_dir
    tampered = Dataset(
        id="tampered-id-1",
        original_filename="tampered.csv",
        stored_filename="../keep_me.txt",
        file_format="csv",
        file_size=10,
        row_count=1,
        column_count=1,
        column_names=["a"],
        column_schema=[{"name": "a", "type": "string", "null_pct": 0.0}],
    )
    with SessionLocal() as db:
        db.add(tampered)
        db.commit()

    tampered_del = client.delete("/api/v1/datasets/tampered-id-1")
    assert tampered_del.status_code == 400
    assert unrelated_file.is_file()
