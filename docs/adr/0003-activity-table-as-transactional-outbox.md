# ADR 3: The activity timeline is also the transactional outbox

**Status:** accepted

**Context.** Changes must produce notifications, webhook calls, workflow-rule runs and live updates.
Doing that inside the request makes the request slow and fragile; doing it after commit risks losing it
if the process crashes in between.

**Decision.** Each change inserts an `activity_events` row in the same transaction. A dispatcher in the
worker claims undispatched rows with `FOR UPDATE SKIP LOCKED`, enqueues one BullMQ job per event (job id
derived from the event), and marks them dispatched. Consumers are idempotent through unique keys.

**Consequences.**
- An event exists if and only if its change committed. Redis being down delays side effects but loses nothing.
- Delivery is at least once, so every consumer must be idempotent (see [data-flow.md](../data-flow.md)).
- The timeline doubles as the replay source for Server-Sent Events.
- Up to about half a second of extra latency for notifications (the polling interval). Acceptable here; `LISTEN/NOTIFY` could remove it.
