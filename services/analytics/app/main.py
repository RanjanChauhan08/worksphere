"""WorkSphere analytics service.

Stateless: it receives a snapshot of one organization's tasks from the API, computes, and forgets.
PostgreSQL (owned by the API) stays the single source of truth.
"""

import time
import uuid
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest

from . import analytics
from .auth import require_service_token
from .config import get_settings
from .errors import ApiError
from .logging import configure, request_id_var
from .schemas import ProjectHealthRequest, TasksRequest, WindowRequest

REQUESTS = Histogram("analytics_request_seconds", "Request duration", ["path", "status"])
COMPUTATIONS = Counter("analytics_computations_total", "Computations by endpoint", ["endpoint"])
logger = configure("INFO")
state = {"ready": False}


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()  # fail fast on bad configuration
    logger.setLevel(settings.log_level)
    state["ready"] = True
    logger.info("analytics service started")
    yield
    state["ready"] = False  # graceful shutdown: report not-ready while in-flight requests finish
    logger.info("analytics service stopping")


app = FastAPI(title="WorkSphere Analytics", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def request_context(request: Request, call_next):
    incoming = request.headers.get("x-request-id", "")
    rid = incoming if 8 <= len(incoming) <= 64 and incoming.replace("-", "").replace("_", "").isalnum() else str(uuid.uuid4())
    token = request_id_var.set(rid)
    started = time.perf_counter()
    try:
        response = await call_next(request)
    finally:
        request_id_var.reset(token)
    elapsed = time.perf_counter() - started
    response.headers["X-Request-Id"] = rid
    if request.url.path not in ("/health", "/metrics"):
        REQUESTS.labels(request.url.path, str(response.status_code)).observe(elapsed)
        request_id_var.set(rid)
        logger.info("request", extra={"path": request.url.path, "status": response.status_code, "durationMs": round(elapsed * 1000, 1)})
    return response


def _error(status: int, code: str, message: str, fields: dict | None = None) -> JSONResponse:
    body: dict = {"error": {"code": code, "message": message, "requestId": request_id_var.get()}}
    if fields:
        body["error"]["fields"] = fields
    return JSONResponse(status_code=status, content=body)


@app.exception_handler(ApiError)
async def api_error(_: Request, exc: ApiError):
    return _error(exc.status, exc.code, exc.message)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    fields: dict[str, list[str]] = {}
    for err in exc.errors()[:20]:
        key = ".".join(str(p) for p in err["loc"][1:]) or "body"
        fields.setdefault(key, []).append(err["msg"])
    return _error(422, "VALIDATION_ERROR", "The payload is not valid.", fields)


@app.exception_handler(Exception)
async def unexpected(_: Request, exc: Exception):
    logger.error(f"unhandled error: {type(exc).__name__}")
    return _error(500, "INTERNAL_ERROR", "Something went wrong.")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    if not state["ready"]:
        return JSONResponse(status_code=503, content={"status": "not_ready"})
    return {"status": "ready"}


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


OrgId = Annotated[str, Depends(require_service_token)]


@app.post("/v1/project-health")
def project_health(body: ProjectHealthRequest, org_id: OrgId):
    COMPUTATIONS.labels("project-health").inc()
    return {"data": analytics.project_health(body.project, body.tasks, body.as_of)}


@app.post("/v1/workload")
def workload(body: TasksRequest, org_id: OrgId):
    COMPUTATIONS.labels("workload").inc()
    return {"data": analytics.workload(body.tasks)}


@app.post("/v1/cycle-time")
def cycle_time(body: WindowRequest, org_id: OrgId):
    COMPUTATIONS.labels("cycle-time").inc()
    return {"data": analytics.cycle_time(body.tasks, body.days)}


@app.post("/v1/delivery")
def delivery(body: WindowRequest, org_id: OrgId):
    COMPUTATIONS.labels("delivery").inc()
    return {"data": analytics.delivery(body.tasks, body.days)}
