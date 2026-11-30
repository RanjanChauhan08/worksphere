# ADR 1: Plain SQL with `pg` instead of an ORM

**Status:** accepted

**Context.** The brief asks the learner to choose and justify the query layer. The domain depends on
database features that ORMs often hide or make awkward: composite foreign keys for tenant safety,
partial unique indexes, `SELECT … FOR UPDATE`, `FOR UPDATE SKIP LOCKED` for the outbox, `ON CONFLICT DO
NOTHING` for idempotency, and keyset pagination with row comparisons.

**Decision.** Use `node-postgres` with hand-written, parameterised SQL in repository files, and plain
`.sql` migrations with a small runner (checksums + advisory lock).

**Consequences.**
- Every query is visible and reviewable; tenant filtering is explicit (`WHERE org_id = $1`).
- No SQL injection risk: values are always parameters; the only dynamic SQL is a fixed allow-list of column names.
- More boilerplate than an ORM, and there is no generated type for each row. Interfaces are declared next to the queries.
- Alternatives considered: Prisma (weak support for composite FKs to non-primary unique keys and for row
  locking), Drizzle or Kysely (good, but they add a learning layer that the reviewer would need to understand too).
