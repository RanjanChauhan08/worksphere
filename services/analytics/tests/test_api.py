import time

import jwt

from tests.conftest import SECRET, make_token

TASK = {
    "id": "t1",
    "project_id": "p1",
    "status": "done",
    "priority": "high",
    "assignee_id": "u1",
    "assignee_name": "Max",
    "due_date": "2026-11-10",
    "created_at": "2026-11-01T09:00:00Z",
    "started_at": "2026-11-02T09:00:00Z",
    "completed_at": "2026-11-04T09:00:00Z",
}


def test_health_ready_and_metrics(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/ready").json() == {"status": "ready"}
    assert "analytics_request_seconds" in client.get("/metrics").text


def test_requires_a_service_token(client):
    res = client.post("/v1/workload", json={"tasks": []})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHENTICATED"


def test_rejects_forged_expired_wrong_audience_and_wrong_scope(client):
    forged = jwt.encode({"iss": "worksphere-api", "aud": "worksphere-analytics", "sub": "o", "exp": int(time.time()) + 60}, "x" * 40)
    expired = make_token(exp=int(time.time()) - 10)
    wrong_aud = make_token(aud="something-else")
    wrong_scope = make_token(scope="admin")
    no_exp = jwt.encode({"iss": "worksphere-api", "aud": "worksphere-analytics", "sub": "o", "scope": "analytics:compute"}, SECRET)
    for token, status, code in [
        (forged, 401, "TOKEN_INVALID"),
        (expired, 401, "TOKEN_EXPIRED"),
        (wrong_aud, 401, "TOKEN_INVALID"),
        (wrong_scope, 403, "FORBIDDEN"),
        (no_exp, 401, "TOKEN_INVALID"),
    ]:
        res = client.post("/v1/workload", json={"tasks": []}, headers={"Authorization": f"Bearer {token}"})
        assert (res.status_code, res.json()["error"]["code"]) == (status, code)


def test_validates_payloads_with_field_errors(client, auth):
    bad = {**TASK, "status": "finished", "created_at": "yesterday"}
    res = client.post("/v1/workload", json={"tasks": [bad]}, headers=auth)
    assert res.status_code == 422
    body = res.json()["error"]
    assert body["code"] == "VALIDATION_ERROR"
    assert "tasks.0.status" in body["fields"] and "tasks.0.created_at" in body["fields"]


def test_rejects_inconsistent_task_and_oversized_payload(client, auth):
    res = client.post("/v1/workload", json={"tasks": [{**TASK, "completed_at": None}]}, headers=auth)
    assert res.status_code == 422
    res = client.post("/v1/workload", json={"tasks": [TASK] * 5001}, headers=auth)
    assert res.status_code == 422


def test_rejects_out_of_range_window(client, auth):
    assert client.post("/v1/cycle-time", json={"tasks": [], "days": 0}, headers=auth).status_code == 422


def test_endpoints_return_computed_data(client, auth):
    res = client.post(
        "/v1/project-health",
        json={"project": {"id": "p1", "name": "Site", "due_date": "2026-12-31"}, "tasks": [TASK], "as_of": "2026-11-15"},
        headers=auth,
    )
    assert res.status_code == 200
    assert res.json()["data"]["completion"] == 1.0
    assert client.post("/v1/cycle-time", json={"tasks": [TASK], "days": 365}, headers=auth).json()["data"]["windowDays"] == 365
    assert "weeks" in client.post("/v1/delivery", json={"tasks": [TASK], "days": 365}, headers=auth).json()["data"]


def test_echoes_or_creates_request_ids(client, auth):
    assert client.get("/health", headers={"X-Request-Id": "trace-12345678"}).headers["x-request-id"] == "trace-12345678"
    assert client.get("/health", headers={"X-Request-Id": "<bad>"}).headers["x-request-id"] != "<bad>"


def test_unexpected_errors_are_hidden(client, auth, monkeypatch):
    from app import analytics

    def boom(*_):
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(analytics, "workload", boom)
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app, raise_server_exceptions=False) as c:
        res = c.post("/v1/workload", json={"tasks": []}, headers=auth)
    assert res.status_code == 500
    assert "secret" not in res.text


def test_refuses_to_start_without_a_strong_secret(monkeypatch):
    from app.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setenv("SERVICE_TOKEN_SECRET", "short")
    try:
        import pytest

        with pytest.raises(RuntimeError, match="SERVICE_TOKEN_SECRET"):
            get_settings()
    finally:
        get_settings.cache_clear()
