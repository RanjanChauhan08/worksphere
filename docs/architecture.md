# Architecture

## System overview

![System overview](diagrams/system-overview.png)

<details><summary>Diagram source (Mermaid)</summary>

```mermaid
flowchart LR
  user([Browser]) -- HTTPS --> nginx[nginx<br/>TLS, headers, rate limits]
  github([GitHub]) -- signed webhook --> nginx
  nginx --> web[Next.js web app<br/>pages + BFF proxy]
  nginx -- /api/v1/integrations, /api/docs --> api
  web -- REST + Bearer token --> api[Express API<br/>business rules]
  api --> pg[(PostgreSQL<br/>system of record)]
  api --> redis[(Redis<br/>queues, pub/sub, rate limits)]
  worker[Worker<br/>BullMQ jobs] --> pg
  worker --> redis
  worker -- signed POST --> receivers([Customer webhook URLs])
  api -- service token --> analytics[FastAPI analytics<br/>stateless compute]
  analytics -. uses .-> taskstats[[taskstats package]]
```

</details>

## Responsibilities and data ownership

| Service | Responsibility | Owns data? |
|---|---|---|
| **Web (Next.js)** | UI for five roles; server-side session handling; a backend-for-frontend (BFF) proxy so the browser never holds a token | No. Reads everything through the API |
| **API (Express)** | All business rules: auth, RBAC, tenant checks, validation, state machine, concurrency, audit | **Yes.** Sole writer to PostgreSQL |
| **Worker** | Same codebase as the API. Dispatches the outbox, sends notifications, delivers webhooks, runs workflow rules, overdue scan | Writes derived rows only (notifications, deliveries, workflow runs) |
| **Analytics (FastAPI)** | Project health, workload, cycle time, delivery | **No.** Receives a snapshot per request and keeps nothing, so there is no second copy of business data to drift |
| **PostgreSQL** | System of record | All entities (see [database.md](database.md)) |
| **Redis** | Job queues, pub/sub fan-out for live updates, rate-limit counters | Nothing authoritative; can be emptied without losing business data |

## Module structure (API)

Each module keeps the same layers:

```
routes.ts      URL + middleware chain (validate → authenticate → requireOrg(permission) → controller)
controller.ts  HTTP in/out only
service.ts     Business rules, transactions, audit and activity records
repository.ts  SQL only; every query filters by org_id
schemas.ts     Zod schemas for body, query and params
```

Small modules (milestones, comments, attachments, activity, audit, notifications) keep the same
layers in one file. Cross-cutting code lives in `src/lib` (errors, pagination, audit, activity, crypto,
HTTP client with retries) and `src/middleware` (request IDs, validation, auth, idempotency, rate
limiting, error handling).

## Trace: a member moves a task to "In review"

![Request trace](diagrams/request-trace.png)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Next.js BFF
  participant A as Express API
  participant P as PostgreSQL
  participant Q as Worker (BullMQ)
  participant R as Redis pub/sub
  B->>W: PATCH /api/bff/orgs/:org/tasks/:id {version: 3, status: in_review}
  Note over W: reads ws_at cookie (refreshes if expiring),<br/>checks Origin (CSRF)
  W->>A: PATCH /api/v1/orgs/:org/tasks/:id + Bearer token + X-Request-Id
  Note over A: validate body (Zod) → verify JWT → session not revoked<br/>→ membership + role from DB → member edits own tasks only
  A->>P: BEGIN, SELECT … FOR UPDATE, check version = 3,<br/>check transition, UPDATE … version = 4,<br/>INSERT activity_events, INSERT audit_events, COMMIT
  A-->>W: 200 {data: task v4}, ETag "4"
  W-->>B: 200, UI shows "Saved."
  Q->>P: SELECT undispatched activity FOR UPDATE SKIP LOCKED
  Q->>Q: job event-id-time: notifications (dedupe key), webhooks, rules
  Q->>R: PUBLISH org channel
  R-->>A: every API instance receives it
  A-->>B: SSE "activity" event → TanStack Query refetches
```

If another person saved version 4 first, step 4 finds `version ≠ 3` and the API returns
`409 VERSION_CONFLICT` with the current task. The UI shows both versions and lets the user choose. Their
own edits are reapplied only to the fields they changed (see
[postmortem 2](operations/postmortems/2026-11-30-keep-my-changes-overwrote-fields.md)).

## Security

| Concern | Control | Where |
|---|---|---|
| Credentials | bcrypt; dummy hash for unknown emails (no user enumeration); login rate limit | `modules/auth/service.ts`, `middleware/rate-limit.ts` |
| Sessions | 15-min JWT access token; rotating refresh token stored as SHA-256; reuse detection revokes the session; logout and logout-all | `modules/auth` |
| Token exposure | Tokens only in `httpOnly` cookies; the BFF adds the Bearer header server-side | `apps/web/src/app/api/bff` |
| CSRF | `SameSite=Lax` + Origin check on non-GET proxy calls | BFF route |
| Authorization | Role read from DB per request; permission matrix; record-level rules in services | `middleware/auth.ts`, `lib/permissions.ts` |
| Tenant isolation | `org_id` on every row and query; composite FKs `(id, org_id)`; non-members get 404 | migrations, repositories |
| Input | Zod on every route (params, query, body); Pydantic in analytics | `schemas.ts` files |
| Errors and logs | One error shape, no stack traces; pino redaction of tokens, cookies, passwords | `middleware/error-handler.ts`, `lib/logger.ts` |
| Service-to-service | 60-second HS256 token, audience `worksphere-analytics`, scoped to one org | `lib/service-token.ts`, `services/analytics/app/auth.py` |
| Webhooks | Inbound: HMAC-SHA256 on the raw body, constant-time compare, delivery-id dedupe. Outbound: signed timestamp+body, SSRF block on private IPs | `modules/integrations`, `modules/webhooks` |
| Files | Type allow-list, 10 MB cap, random storage keys, sanitised names, `nosniff`, download as attachment | `modules/attachments` |
| Audit | Append-only (`BEFORE UPDATE OR DELETE` trigger raises) | `003_events.sql` |

## Key decisions

See [adr/](adr/). In short: plain SQL with `pg` instead of an ORM ([ADR 1](adr/0001-sql-with-pg-instead-of-an-orm.md));
a BFF that keeps tokens server-side ([ADR 2](adr/0002-bff-and-httponly-cookies.md)); the activity
table as a transactional outbox ([ADR 3](adr/0003-activity-table-as-transactional-outbox.md));
optimistic concurrency with versions ([ADR 4](adr/0004-optimistic-concurrency.md)); Server-Sent Events
instead of WebSockets ([ADR 5](adr/0005-server-sent-events.md)); a stateless analytics service
([ADR 6](adr/0006-stateless-analytics-service.md)).
