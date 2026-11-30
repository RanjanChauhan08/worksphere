# Incident response

## Severity

| Level | Meaning | Response |
|---|---|---|
| SEV1 | Data exposed across tenants, data loss, or the whole app down | Immediately, all hands, status page updated every 30 min |
| SEV2 | A core feature broken for many users (login, saving tasks) | Within 1 hour |
| SEV3 | Degraded or partial (analytics, notifications delayed) | Same working day |

## Process

1. **Detect.** An alert, user report, or failed check. Open an incident note with the time and symptoms.
2. **Stabilise first.** Roll back, disable a workflow rule or webhook, or scale down. Communicate.
3. **Reproduce.** Find a `requestId`, follow it through the logs, reproduce locally or in a test.
4. **Find the root cause.** Inspect data (`activity_events`, `audit_events`, `failed_jobs`) and the code path.
5. **Fix and add a regression test** that fails without the fix.
6. **Verify** in staging, deploy, and watch the metrics.
7. **Write a blameless postmortem** within 2 days using the template below, with actions to prevent recurrence.

## Capstone: concurrent edits and duplicate notifications

Scenario from the brief: two users update the same task at nearly the same time; the platform must prevent
silent overwrites, keep a complete history and avoid duplicate notifications when jobs retry.

| Requirement | Mechanism | Proof |
|---|---|---|
| No silent overwrite | `version` + `SELECT … FOR UPDATE` → `409 VERSION_CONFLICT` with the current task | `tests/api/tasks.test.ts` "CAPSTONE" (two parallel PATCHes → one 200, one 409); e2e "CAPSTONE" with two browsers |
| User decides on conflict | UI shows their version; "keep my changes" reapplies only the user's edited fields | `TaskEditor.test.tsx` (two capstone tests) |
| Complete history | One `activity_events` row per committed change, written in the same transaction | the same API test counts exactly one `task.updated` row |
| No duplicate notifications on retry | `notifications.dedupe_key` unique + `ON CONFLICT DO NOTHING`; rules claim `(rule_id, event_id)` | `tests/api/jobs.test.ts` "CAPSTONE" (process the same event twice → 1 notification) |

**How to reproduce during review:**

```bash
# Terminal: two saves of version 1 at the same moment
TOKEN_A=…; TOKEN_B=…; URL=http://localhost:4000/api/v1/orgs/$ORG/tasks/$TASK
curl -s -X PATCH $URL -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -d '{"version":1,"title":"A"}' &
curl -s -X PATCH $URL -H "Authorization: Bearer $TOKEN_B" -H 'content-type: application/json' -d '{"version":1,"title":"B"}' &
wait   # one 200, one 409 VERSION_CONFLICT showing the winner
```

## Postmortems

- [2026-11-30: events not processed after a database reset](postmortems/2026-11-30-events-not-processed-after-db-reset.md)
- [2026-11-30: "keep my changes" could overwrite a colleague's edit](postmortems/2026-11-30-keep-my-changes-overwrote-fields.md)
- [2026-11-30: job queue connections kept processes alive on shutdown](postmortems/2026-11-30-shutdown-hang.md)

## Postmortem template

```markdown
# <date>: <title>
Severity · Duration · Detected by
## Impact
## Timeline (UTC)
## Root cause
## Fix
## Regression test
## What went well / what did not
## Actions (owner, due date)
```
