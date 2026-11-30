# WorkSphere

Multi-tenant project management and workflow automation platform. Organizations plan projects, assign
work, collaborate, automate workflows, track delivery and analyse team performance, and each
organization sees only its own data.

| Part | Technology | Folder |
|---|---|---|
| Web app | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form + Zod | `apps/web` |
| Core API and worker | Node.js 22, Express 5, TypeScript, PostgreSQL (`pg`, SQL migrations), Redis, BullMQ | `apps/api` |
| Analytics service | Python 3.13, FastAPI, Pydantic, PyJWT | `services/analytics` |
| Data-processing package | Python, standard library only (streaming) | `packages/taskstats` |
| Infrastructure | Docker, Docker Compose, nginx, GitHub Actions, GHCR | `docker-compose*.yml`, `infra/`, `.github/` |

Roles: platform administrator, organization owner, project manager, team member and auditor.

## Quick start (Docker)

Prerequisites: Docker Desktop (or Docker Engine with Compose v2).

```bash
cp .env.example .env            # then replace every "replace-with-…" value
docker compose up --build -d
docker compose run --rm api node dist/db/seed.js   # optional: synthetic demo data
```

Open http://localhost:3000. API docs (Swagger UI): http://localhost:4000/api/docs.
Demo accounts (password `Password123!`): `admin@worksphere.test`, `owner@acme.test`, `pm@acme.test`,
`member@acme.test`, `auditor@acme.test`.

## Local development without Docker for the apps

Prerequisites: Node.js 22+, Python 3.11+, and PostgreSQL 16 + Redis 7 (easiest: `docker compose up -d db redis`).

```bash
# API and worker
cd apps/api && cp .env.example .env && npm install
npm run migrate && npm run seed
npm run dev            # API on http://localhost:4000
npm run dev:worker     # second terminal: background jobs, notifications, webhooks, live updates

# Analytics service
cd services/analytics && python -m venv .venv && . .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env    # SERVICE_TOKEN_SECRET must equal the API's
uvicorn app.main:app --port 8000 --env-file .env

# Web app
cd apps/web && cp .env.example .env.local && npm install   # JWT_ACCESS_SECRET must equal the API's
npm run dev            # http://localhost:3000
```

## Tests

| Command | Where | What |
|---|---|---|
| `npm test` / `npm run test:coverage` | `apps/api` | 97 unit + API integration tests against real PostgreSQL and Redis |
| `npm test` | `apps/web` | 52 unit, component and route-handler tests |
| `npm run test:e2e` | `apps/web` | 25 Playwright end-to-end tests over the full stack (desktop + mobile) |
| `pytest` | `packages/taskstats` | 24 tests, including a memory-bound test |
| `pytest` | `services/analytics` | 16 tests with HTTPX |
| `python benchmark.py` | `packages/taskstats` | performance and memory benchmark |

The API tests need PostgreSQL and Redis (`docker compose up -d db redis`, then create the
`worksphere_test` database). The end-to-end tests start the API, worker and web app themselves. See
[docs/testing-strategy.md](docs/testing-strategy.md). Captured results are in [`evidence/`](evidence/).

## Documentation

- [Assessment map](docs/assessments.md): where each of the 15 assessments is implemented and evidenced, plus mocks and limitations
- [Architecture](docs/architecture.md): services, data ownership, a request traced from browser to database
- [Database](docs/database.md): ER diagram and modelling decisions
- [Data flow](docs/data-flow.md): events, outbox, jobs, live updates, webhooks, analytics
- [API](docs/api.md): authentication, errors, pagination, idempotency, versioning; [OpenAPI](apps/api/openapi.yaml), [Postman](docs/api/worksphere.postman_collection.json)
- [Testing strategy](docs/testing-strategy.md)
- [Deployment](docs/deployment.md): Render blueprint (`render.yaml`, free plan) or your own VM with DNS, HTTPS, CI/CD, backups and monitoring
- [Operations runbook](docs/operations/runbook.md) and [incident response](docs/operations/incident-response.md)
- [Git workflow](docs/git-workflow.md) and [contributing](CONTRIBUTING.md)
- [Architecture decision records](docs/adr/)

## Repository layout

```
apps/api              Express API + worker (modules: auth, organizations, invitations, teams, projects,
                      milestones, tasks, comments, attachments, activity, audit, notifications,
                      workflows, webhooks, integrations, analytics, admin, events, health)
apps/web              Next.js app (role layouts, BFF proxy, pages, components)
services/analytics    FastAPI analytics service
packages/taskstats    Streaming task-activity processing package + CLI + benchmark
infra/                nginx config, backup and restore scripts
docs/                 Architecture, decisions, operations, API collection
evidence/             Test runs, screenshots, demo video, benchmark, backup/restore check
.github/              CI, deploy, Dependabot, PR and issue templates
```
