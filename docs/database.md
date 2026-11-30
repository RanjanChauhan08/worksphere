# Database

PostgreSQL 16 is the system of record. Schema changes are plain SQL files in
`apps/api/src/db/migrations`, applied in order by `npm run migrate` (`src/db/migrate.ts`):

- each migration runs in its own transaction;
- a checksum is stored, and changing an applied migration stops startup, so changes must be new files;
- a Postgres advisory lock stops two instances migrating at the same time;
- migrations are additive, so the previous app version keeps working during a rolling deploy.

## Entity-relationship diagram

![ER diagram](diagrams/er-diagram.png)

<details><summary>Diagram source (Mermaid)</summary>

```mermaid
erDiagram
  organizations ||--o{ memberships : has
  users ||--o{ memberships : "belongs via"
  users ||--o{ sessions : "signs in"
  sessions ||--o{ refresh_tokens : rotates
  organizations ||--o{ invitations : sends
  organizations ||--o{ teams : has
  teams ||--o{ team_members : has
  memberships ||--o{ team_members : "same org"
  organizations ||--o{ projects : owns
  teams |o--o{ projects : "may own"
  projects ||--o{ milestones : has
  projects ||--o{ tasks : contains
  milestones |o--o{ tasks : groups
  tasks |o--o{ tasks : "parent of (subtasks)"
  memberships |o--o{ tasks : "assignee"
  tasks ||--o{ comments : has
  tasks ||--o{ attachments : has
  organizations ||--o{ activity_events : "timeline / outbox"
  organizations ||--o{ audit_events : "append-only"
  users ||--o{ notifications : receives
  organizations ||--o{ workflow_rules : automates
  workflow_rules ||--o{ workflow_runs : "ran for"
  activity_events ||--o{ workflow_runs : triggered
  organizations ||--o{ webhook_endpoints : configures
  webhook_endpoints ||--o{ webhook_deliveries : attempts

  organizations {
    uuid id PK
    text slug UK
    text task_key
    int next_task_number
  }
  users {
    uuid id PK
    citext email UK
    text password_hash
    bool is_platform_admin
  }
  memberships {
    uuid id PK
    uuid org_id FK
    uuid user_id FK
    text role
  }
  projects {
    uuid id PK
    uuid org_id FK
    text name
    text status
    int version
  }
  tasks {
    uuid id PK
    uuid org_id FK
    uuid project_id FK
    uuid parent_task_id FK
    uuid assignee_id FK
    int number
    text status
    int version
  }
  activity_events {
    bigint id PK
    uuid org_id FK
    text type
    jsonb payload
    timestamptz dispatched_at
  }
  audit_events {
    bigint id PK
    uuid org_id FK
    text action
    jsonb before
    jsonb after
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text dedupe_key UK
    timestamptz read_at
  }
```

</details>

## Modelling decisions

**Tenant ownership on every row.** Every tenant table has `org_id`, and every repository query filters
by it. Parents expose `UNIQUE (id, org_id)` and children reference `(parent_id, org_id)`, so the database
itself rejects a task pointing at another tenant's project, a team member who is not in the
organization, or an assignee from elsewhere. A test proves this (`tests/api/tenancy.test.ts`).

**Roles live on memberships**, not users: one person can be an owner in one organization and a member in
another. Platform admin is a user flag because it is not tenant-scoped.

**Per-organization task numbers** (`ACME-12`). `organizations.next_task_number` is incremented with
`UPDATE … RETURNING`. The row lock makes concurrent creates take turns, and `UNIQUE (org_id, number)` is
the safety net. A test creates 8 tasks in parallel and checks the numbers are unique.

**Explicit state.** `CHECK` constraints on every status column, `CHECK ((status = 'done') = (completed_at IS NOT NULL))`,
a no-self-parent check on tasks, and size limits on text and attachments. The status state machine is
enforced in the service.

**Optimistic concurrency.** `tasks.version` and `projects.version` increase on every update. Writers lock
the row (`SELECT … FOR UPDATE`) and compare versions, so concurrent edits queue up instead of
overwriting each other ([ADR 4](adr/0004-optimistic-concurrency.md)).

**Duplicate protection at the database level.**

| Risk | Constraint |
|---|---|
| Notification sent twice when a job retries | `notifications.dedupe_key UNIQUE` (`event:<id>:<user>`) |
| Webhook delivered twice for one event | `webhook_deliveries UNIQUE (endpoint_id, event_id)` |
| Workflow rule runs twice for one event | `workflow_runs PRIMARY KEY (rule_id, event_id)` |
| GitHub redelivers a webhook | `inbound_events PRIMARY KEY (provider, delivery_id)` |
| Client retries a create | `idempotency_keys PRIMARY KEY (user_id, key)` |
| Two open invitations for one email | partial unique index `WHERE accepted_at IS NULL AND revoked_at IS NULL` |

**Secrets are stored hashed.** Refresh-token and invitation-token rows hold SHA-256 hashes, not the
tokens.

**Audit is append-only.** A trigger raises on `UPDATE` or `DELETE` of `audit_events`.

## Indexes and the queries they serve

| Index | Query |
|---|---|
| `projects (org_id, status, created_at DESC)` | Project list, filtered and keyset-paginated |
| `tasks (org_id, project_id, status)` | Project board |
| `tasks (org_id, assignee_id, status) WHERE assignee_id IS NOT NULL` | "My tasks" |
| `tasks (org_id, due_date) WHERE status <> 'done' …` | Overdue filter and the hourly overdue scan |
| `activity_events (org_id, id DESC)`, `(org_id, task_id, id DESC)`, `(org_id, project_id, id DESC)` | Timelines |
| `activity_events (id) WHERE dispatched_at IS NULL` | Outbox dispatcher: stays tiny because dispatched rows leave it |
| `audit_events (org_id, id DESC)`, `(org_id, entity_type, entity_id)` | Audit log and per-record history |
| `notifications (user_id, org_id) WHERE read_at IS NULL` | Unread badge |

The project list avoids N+1 queries by aggregating task counts in the same query (`LEFT JOIN … GROUP BY`).
Lists use keyset pagination (`(created_at, id) < (cursor)`), which stays fast on deep pages and stable while rows are added.

## Transactions

Every write that must succeed or fail as a whole runs in `withTransaction` (`src/db/tx.ts`): the change, its
activity row (outbox) and its audit row commit together. Examples: create organization + owner invitation;
accept invitation (lock invitation → create user → membership → mark accepted); refresh-token rotation
(lock token → check → mark rotated → insert new); task update (lock → check version and transition →
update → activity → audit).
