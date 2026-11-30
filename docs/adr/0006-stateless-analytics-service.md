# ADR 6: The analytics service is stateless and receives snapshots

**Status:** accepted

**Context.** The brief wants a separate FastAPI service with a clear responsibility and no duplicated
authoritative data.

**Decision.** FastAPI owns no database. For each request the API loads the organization's tasks (bounded
to 5,000), signs a 60-second service token scoped to that organization, and sends the snapshot. FastAPI
validates it with Pydantic and computes. The streaming statistics come from the `taskstats` package,
which is also used for large offline exports.

**Consequences.**
- No second copy of tenant data to secure or keep in sync, and the analytics service cannot read across tenants.
- It can be deployed and scaled on its own; if it is down, only analytics cards degrade.
- Very large organizations would exceed the snapshot cap. The path forward is the offline `taskstats`
  CLI over an export, or a read replica that the service queries with a read-only role.
