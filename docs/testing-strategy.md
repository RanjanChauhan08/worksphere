# Testing strategy

## Layers

| Layer | Tool | Count | What it proves |
|---|---|---|---|
| Unit | Vitest, pytest | ~70 | Pure rules: permissions, state machine, pagination cursors, signature checks, notification planning, workflow matching, SSRF checks, streaming metrics, percentiles |
| API integration | Vitest + Supertest, real PostgreSQL and Redis | 76 | Each endpoint through the full middleware chain and SQL, including transactions and constraints |
| Component | React Testing Library | 16 | Forms validate before calling the API, show server errors next to fields, handle 403 and 409 |
| Route handlers | Vitest (Node) | 15 | Login, BFF proxy (token forwarding, refresh, CSRF block, 503), middleware redirects |
| Service | pytest + HTTPX `TestClient` | 16 | FastAPI auth, validation and computations |
| End-to-end | Playwright (Chromium desktop + Pixel 7) | 25 | Real browser → Next.js → API + worker → PostgreSQL + Redis |
| Contract | Vitest | 1 | Every operation in `openapi.yaml` exists in the running API |
| Performance | `benchmark.py` + a pytest memory test | 1 | Memory stays flat while file size grows 10× |

Totals: API 97, web 52, taskstats 24, analytics 16, end-to-end 25 (**214**).

## Required categories (per the brief) and where they are

| Category | Examples |
|---|---|
| Success path | create project, task, comment, upload; login; invitation acceptance; webhook delivery |
| Invalid input | field errors for bad names, dates (`2026-02-31`), enums; malformed JSON; bad cursor; bad org id; oversize and disallowed files; Pydantic 422 with field paths |
| Authorization and boundaries | member/auditor cannot create projects; member edits only own tasks; tenant isolation (404 across orgs, DB rejects cross-tenant FKs); admin cannot read tenant data; owner-only webhooks; last-owner rule; analytics role check |
| Failure paths | analytics down → 503 and retry on transient 503; webhook 5xx retried and 4xx not; API unreachable from the BFF → 503; expired and forged tokens; refresh-token reuse revokes the session; internal error hides details; Redis outage is non-fatal (`/ready` = degraded) |
| Concurrency and duplicates (capstone) | two simultaneous PATCHes → one 200, one 409, one history row; 8 parallel creates → unique numbers; job processed twice → one notification; rule runs once per event; GitHub redelivery ignored; Idempotency-Key replay |
| Security | no account enumeration, rate limiting, CSRF block, httpOnly cookies, no stack traces, security headers, signature verification, file-name sanitising, SSRF address checks |

## Running

```bash
docker compose up -d db redis
createdb -h localhost -U worksphere worksphere_test      # once (or use any database named in TEST_DATABASE_URL)

cd apps/api && npm test                  # or npm run test:coverage
cd apps/web && npm test
cd apps/web && npx playwright install chromium && npm run test:e2e
cd packages/taskstats && pytest && python benchmark.py
cd services/analytics && pytest
```

API tests rebuild their own database from the migrations once per run (`tests/global-setup.ts`), so they
also prove the migrations apply cleanly. End-to-end tests reset `worksphere_e2e` and the Redis queues on start.

## Coverage (last run)

| Package | Statements | Note |
|---|---|---|
| API | 89% | Uncovered: mostly server/worker bootstrap and rare error branches |
| taskstats | 98% | |
| analytics service | 99% | |
| Web (unit/component only) | 33% | Pages and data panels are covered by the 25 end-to-end tests instead; unit tests focus on auth, the proxy, forms and conflict handling |

## Bugs the tests caught during development

Three real defects were found by these tests before release; each now has a regression test. See the
[postmortems](operations/postmortems/).
