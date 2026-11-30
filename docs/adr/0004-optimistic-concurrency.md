# ADR 4: Optimistic concurrency with version numbers

**Status:** accepted

**Context.** Two people can edit the same task at nearly the same time (the capstone challenge). With a
plain `UPDATE`, the second save silently overwrites the first.

**Decision.** Tasks and projects carry an integer `version`. Clients send the version they read
(body field, optionally also `If-Match`). The service locks the row (`SELECT … FOR UPDATE`), compares
versions, and either applies the change and increments the version, or returns `409 VERSION_CONFLICT`
with the current record. The UI shows both versions and lets the user keep theirs (only the fields they
changed) or take the other person's.

**Consequences.**
- No lost updates, and no long-held locks while a person is editing.
- Every change records one activity row, so the history is complete.
- Clients must handle 409. Automation and integrations use the same locked write path without a version
  (they apply a specific change to whatever is current).
- Alternative considered: last-write-wins with field-level merge. It is simpler but hides conflicts from users.
