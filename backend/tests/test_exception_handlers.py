from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.exception_handlers import (
    http_exception_handler,
    validation_exception_handler,
    general_exception_handler,
)
from starlette.exceptions import HTTPException
from fastapi.exceptions import RequestValidationError


class TestPayload(BaseModel):
    name: str
    age: int


test_app = FastAPI()

test_app.add_exception_handler(HTTPException, http_exception_handler)
test_app.add_exception_handler(
    RequestValidationError,
    validation_exception_handler,
)
test_app.add_exception_handler(Exception, general_exception_handler)


@test_app.post("/validate")
def validate_payload(payload: TestPayload):
    return payload.model_dump()


@test_app.get("/error")
def trigger_error():
    raise RuntimeError("Test internal error")


client = TestClient(test_app, raise_server_exceptions=False)


def test_http_error():
    response = client.get("/missing")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "HTTP_ERROR"


def test_validation_error():
    response = client.post("/validate", json={"name": "Rudheer"})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_internal_server_error():
    response = client.get("/error")

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"