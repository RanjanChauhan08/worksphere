# 2026-11-30: Job queue connections kept processes alive on shutdown

**Severity:** SEV3 · **Detected by:** the end-to-end startup timing out (the reset script never exited)

## Impact
`db:reset` finished its work but never exited. The same leak would have made worker and API containers
ignore `SIGTERM` until Docker killed them after 10 s, cutting off in-flight jobs instead of letting them finish.

## Root cause
BullMQ `Queue` and `Worker` objects do not close Redis connections that were passed to them. The code
created a connection per queue/worker and only called `queue.close()`.

## Fix
`closeQueues()` and the worker's shutdown now quit each connection after closing its queue or worker.
Verified: the reset exits in 0.5 s; `SIGTERM` to the worker exits cleanly within 3 s.

## Prevention
Graceful shutdown is part of the deployment checklist: `docker compose stop worker` must finish well under
the 10-second grace period.
