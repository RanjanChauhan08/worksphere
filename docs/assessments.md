# Assessment map

Where each mandatory assessment is implemented, how it is tested, and the evidence. Status is stated
honestly: **Done** means implemented and verified by automated tests in this repository. **Prepared** means
complete and validated, but it needs something only you can provide (an account, a server, a recording).

| # | Assessment | Status | Implementation | Tests and evidence |
|---|---|---|---|---|
| 01 | Frontend architecture | Done | `apps/web`: role layouts for 5 roles (`src/app/{admin,owner,manager,member,auditor}`), shared workspace pages, server components for layouts and the session, client components for interaction, reusable accessible `Field` forms, BFF proxy, TanStack Query, live updates | 52 unit/component/route tests; 25 Playwright tests (desktop + mobile); `evidence/screenshots/`, `evidence/demo/` |
| 02 | Node.js/Express core API | Done | `apps/api/src/modules/*`: routes → controller → service → repository, Zod validation, middleware (request id, auth, tenant, idempotency, rate limit, errors), `/api/v1` versioning, keyset pagination, filters | 76 API integration tests; `evidence/test-results/` |
| 03 | PostgreSQL data model | Done | `apps/api/src/db/migrations/*.sql`, migration runner with checksums and lock, seed; composite tenant FKs, unique and partial indexes, check constraints, audit trigger | tenancy and constraint tests; [database.md](database.md) with the ER diagram |
| 04 | Authentication and authorization | Done | `modules/auth` (15-min access JWT, rotating refresh tokens stored hashed, reuse detection, logout, logout-all), `middleware/auth.ts`, `lib/permissions.ts`, record-level rules in services | `auth.test.ts` (11), `tenancy.test.ts`, role tests in every module |
| 05 | Advanced Python processing | Done | `packages/taskstats`: streaming CSV/JSONL reader, validation with error threshold, constant-memory metrics, overdue detection, atomic CSV/JSON writers, CLI | 24 pytest tests (98% coverage); `samples/`; `BENCHMARK_RESULTS.txt` (900,000 events in 0.18 MB peak) |
| 06 | FastAPI analytics service | Done | `services/analytics`: project health, workload, cycle time, delivery; Pydantic validation; service-token auth; `/health`, `/ready`, `/metrics`; JSON logs with request id | 16 pytest + HTTPX tests (99% coverage); API ↔ service tests in `integrations.test.ts` |
| 07 | Real-time updates and job queues | Done | Transactional outbox → BullMQ (`jobs/`), idempotent processors, failed-job table and admin retry, hourly overdue scan, SSE with Redis pub/sub and `Last-Event-ID` replay | `jobs.test.ts` (11); e2e "live updates" |
| 08 | Third-party integrations | Done (sandbox) | Inbound GitHub webhook (HMAC on raw body, delivery-id dedupe, "Fixes KEY-n"); outbound signed webhooks with timeout, retries, backoff, SSRF guard; analytics client with timeout and retries; **MOCK** email provider (`lib/email.ts`) | `integrations.test.ts`, `jobs.test.ts` (signature, 5xx retry, 4xx stop) |
| 09 | Docker and environments | Prepared | Dockerfiles (multi-stage, non-root, healthchecks, tini), `docker-compose.yml` (dev), `docker-compose.prod.yml` (prod), `.env.example` files, config validated at startup | Compose files validated; standalone build runs; **images are built in CI** (Docker Hub was not reachable from the build environment) |
| 10 | Git and collaboration | Done | Conventional-commit history; PR and issue templates; CODEOWNERS; Dependabot; [git-workflow.md](git-workflow.md) with branch-protection settings | `git log --oneline` |
| 11 | CI/CD pipeline | Prepared | `.github/workflows/ci.yml` (5 jobs: API with Postgres/Redis services, web, Python, e2e, Docker); `deploy.yml` (GHCR images, SSH rollout, health check, automatic rollback) | Runs when you push to GitHub; add CI screenshots to `evidence/ci/` |
| 12 | Testing strategy | Done | [testing-strategy.md](testing-strategy.md): 214 automated tests across unit, API, component, service, e2e, contract and performance | `evidence/test-results/` |
| 13 | API documentation | Done | `apps/api/openapi.yaml` (OpenAPI 3.0, validated with Redocly), Swagger UI at `/api/docs`, Postman collection (`docs/api/`), [api.md](api.md); FastAPI docs at `/docs` | Contract test: every documented route exists |
| 14 | Production deployment | Prepared | nginx (TLS, HSTS, CSP, rate limits, SSE), deployment guide, backups with checksums and retention, restore script, monitoring and alerts | Restore verified locally (`evidence/backup-restore-check.txt`); **live URL needs your VM and domain** |
| 15 | Architecture and incident response | Done | [architecture.md](architecture.md), [data-flow.md](data-flow.md), 6 ADRs, [runbook](operations/runbook.md), [incident response](operations/incident-response.md) with the capstone analysis, 3 real postmortems | Capstone tests in API, component and e2e suites |

## Mocks, stubs and known limitations

- **MOCK email provider** (`apps/api/src/lib/email.ts`): records emails instead of sending them. Invitation links are also shown to the owner in the UI. Replace with an SMTP or email-API sandbox for real delivery.
- **GitHub integration** is real code tested with signed requests, but it has not been connected to a live GitHub repository. To connect it: repository → Settings → Webhooks → payload URL `https://<domain>/api/v1/integrations/github/<org-slug>`, content type JSON, secret = `GITHUB_WEBHOOK_SECRET`, events "Pushes".
- **Not deployed yet.** Deployment needs a VM, a domain and GitHub secrets (see [deployment.md](deployment.md)).
- **Docker images were not built in the authoring environment** (no Docker Hub access). The Dockerfiles follow standard patterns, and CI builds them on every push.
- Attachments are stored on a local volume. Object storage (S3-compatible) would be the next step for multiple servers.
- Webhook signing secrets are stored in plain text because they are needed to sign. In production, encrypt them at rest with a key from a secret manager.
- Analytics requests are capped at 5,000 tasks per organization (see ADR 6).
- One active organization per user in the UI (the first membership). The API supports many; an org switcher is a UI addition.
- Login rate limiting fails open if Redis is down (chosen so that sign-in keeps working); nginx limits still apply.

## Synthetic data

All seed data is invented (`@acme.test`, `@globex.test`, `@worksphere.test` addresses). No real personal data, credentials or payments are used.
