# Data flow: events, jobs, live updates, integrations

![Data flow](diagrams/data-flow.png)

<details><summary>Diagram source (Mermaid)</summary>

```mermaid
flowchart TB
  subgraph tx[One database transaction]
    change[Task / project / comment change] --> act[(activity_events row)]
    change --> aud[(audit_events row)]
  end
  act -- "dispatcher: SELECT … FOR UPDATE SKIP LOCKED<br/>every 0.5 s" --> q1[[BullMQ queue: events<br/>jobId = event-id-createdAt]]
  q1 --> p[processEvent]
  p --> n[(notifications<br/>ON CONFLICT dedupe_key DO NOTHING)]
  p --> wd[(webhook_deliveries<br/>UNIQUE endpoint+event)]
  p --> wr[workflow rules<br/>workflow_runs PK rule+event]
  p --> pub[Redis PUBLISH org:id:events]
  wd --> q2[[queue: webhooks]] --> deliver[signed POST, 5 s timeout,<br/>6 attempts, exponential backoff]
  pub --> sse[Every API instance → SSE clients] --> ui[Browser: TanStack Query refetch]
  q1 & q2 -- all attempts used --> failed[(failed_jobs)] --> admin[Admin: Failed jobs → Retry]
  cron[[Hourly overdue-scan]] --> n
```

</details>

## Why an outbox

Publishing to Redis inside the request would lose the event if Redis were down or the process died
after commit. Writing the activity row in the same transaction as the change, and dispatching it
afterwards, means an event exists if and only if the change committed ([ADR 3](adr/0003-activity-table-as-transactional-outbox.md)).

## Delivery guarantees

The pipeline is **at least once**. Each consumer step is made idempotent by a unique key, so retries
are safe:

| Step | Idempotency key |
|---|---|
| Enqueue | BullMQ job id `event-<id>-<created_at>`; the timestamp keeps ids unique after a database restore ([postmortem 1](operations/postmortems/2026-11-30-events-not-processed-after-db-reset.md)) |
| Notification | `notifications.dedupe_key = event:<id>:<user>` |
| Workflow rule | `workflow_runs (rule_id, event_id)` claimed in the same transaction as the rule's actions |
| Webhook | `webhook_deliveries (endpoint_id, event_id)`; receivers get `X-WorkSphere-Delivery` to dedupe on their side |
| Overdue reminder | `overdue:<task>:<due_date>` |
| Live update | Best effort. The timeline in Postgres is the source of truth, and SSE replays from `Last-Event-ID` |

Automation cannot loop: changes made by rules are recorded with `actor_kind = 'system'`, and rules ignore
system events.

## Failure handling

| Failure | Behaviour |
|---|---|
| Redis down | API keeps serving reads and writes (`/ready` reports `degraded`); events stay in the outbox and are dispatched when Redis returns; login rate limiting fails open, with a warning |
| Worker crash mid-job | BullMQ re-runs the job; unique keys prevent duplicates |
| Webhook receiver slow or 5xx | 5 s timeout, retried with backoff up to 6 attempts, then `failed_jobs` |
| Webhook receiver 4xx (not 408/429) | Not retried (`UnrecoverableError`); marked failed |
| Analytics service down | API retries twice with jittered backoff (compute is idempotent), then `503 ANALYTICS_UNAVAILABLE`; the UI says "temporarily unavailable" |
| A rule's action is invalid (for example a disallowed status move) | Recorded as `skipped: <code>` in `workflow_runs`; other rules still run |

## Analytics

The API reads up to 5,000 tasks for the organization, signs a 60-second service token
(`aud=worksphere-analytics`, `sub=<orgId>`) and POSTs the snapshot. FastAPI validates it with Pydantic,
computes, and returns. Cycle-time percentiles use `taskstats.DurationStats`, the same constant-memory
histogram the batch package uses, so batch and online numbers agree.

## GitHub integration (inbound)

`POST /api/v1/integrations/github/<org-slug>`: the signature is verified on the raw body; the delivery id
is stored in the same transaction as the processing (a failure rolls it back so GitHub's redelivery
works); commit messages that mention `ACME-12` are linked on the task timeline, and `Fixes ACME-12`
closes it through the normal state machine, as the `integration` actor.
