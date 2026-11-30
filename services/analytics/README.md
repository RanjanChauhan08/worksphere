# WorkSphere analytics service (FastAPI)

Stateless: the API sends one organization's task snapshot with a 60-second service token; this service validates,
computes and returns. It stores nothing.

```bash
python -m venv .venv && . .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt                # also installs ../../packages/taskstats
cp .env.example .env                               # SERVICE_TOKEN_SECRET = the API's value
uvicorn app.main:app --port 8000 --env-file .env   # docs at http://localhost:8000/docs
pytest --cov=app
```

| Endpoint | Purpose |
|---|---|
| `POST /v1/project-health` | RAG status, risk score, reasons |
| `POST /v1/workload` | Open work per person, priority-weighted, overload flag |
| `POST /v1/cycle-time` | Start-to-done percentiles over a window (uses `taskstats.DurationStats`) |
| `POST /v1/delivery` | Weekly created vs completed, throughput, on-time rate |
| `GET /health`, `/ready`, `/metrics` | Liveness, readiness, Prometheus metrics |
