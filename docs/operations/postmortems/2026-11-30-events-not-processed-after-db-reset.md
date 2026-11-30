# 2026-11-30: Events not processed after a database reset

**Severity:** SEV3 (in testing; it would be SEV2 in production) · **Detected by:** end-to-end test "live updates"

## Impact
After the end-to-end database was reset, new changes produced no notifications, webhooks or live
updates. The changes themselves were saved correctly.

## Timeline
- E2E "live updates" passed on the first run and failed on every run after.
- Probe: the SSE stream connected, but no event arrived; `activity_events.dispatched_at` was set.
- Redis showed completed jobs `event-1`, `event-5`, `event-8` from earlier runs.

## Root cause
The outbox dispatcher used `event-<activity id>` as the BullMQ job id so that a re-dispatch would be
ignored. After the database was reset, ids started again at 1. BullMQ still remembered the completed
jobs with those ids, treated the new events as duplicates, and silently dropped them. A production
database restore from backup would have caused the same failure.

## Fix
- Job id is now `event-<id>-<created_at in ms>`: still stable for the same row (dedupe works), but unique across restores.
- `db:reset` also clears the job queues.
- While investigating: BullMQ does not close Redis connections it is given, so `closeQueues()` and the worker now quit them (see the shutdown-hang postmortem).

## Regression tests
- `jobs.test.ts`: "job ids after a database restore differ for a reused event id".
- E2E "live updates" runs after a reset on every CI run.

## Lessons
Deduplication keys must be unique across the lifetime of the *queue*, not just of the database.
Added to the review checklist: "Is this idempotency key still unique after a restore?"
