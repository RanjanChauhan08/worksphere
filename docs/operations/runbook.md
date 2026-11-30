# Operations runbook

All commands assume `COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"` in the app folder.

## First look for any incident

```bash
$COMPOSE ps                                    # anything restarting or unhealthy?
curl -s localhost:4000/ready   # (inside the VM via: $COMPOSE exec api wget -qO- localhost:4000/ready)
$COMPOSE logs --since 15m api worker | grep -E '"level":(50|60)'      # errors
$COMPOSE logs --since 15m api | grep '<requestId from the user>'      # one request end to end
```

Every error a user sees includes a `requestId`. Search all services' logs for it.

## Playbooks

### API returns 503 or `/ready` shows `database: fail`
1. `$COMPOSE logs db --tail 100`: disk full? out of memory? crash loop?
2. `df -h` on the host; `$COMPOSE exec db pg_isready`.
3. If the disk is full: delete old backups off-box first, then `docker system prune` (images only, never volumes).
4. When the database is back, the API recovers by itself (pool reconnects); no restart needed.

### `/ready` shows `redis: fail` (status `degraded`)
Reads and writes keep working. Notifications, webhooks and live updates pause; events wait safely in the outbox.
1. `$COMPOSE restart redis` (data persists with `appendonly`).
2. Watch the backlog drain: `$COMPOSE exec db psql -U worksphere -c "select count(*) from activity_events where dispatched_at is null"`.

### Notifications or live updates are late
1. Backlog query above. Growing → is the worker running? `$COMPOSE ps worker`, `$COMPOSE logs worker --tail 50`.
2. `$COMPOSE restart worker`. Jobs are idempotent, so a restart cannot duplicate notifications.
3. If the backlog is not growing but nothing arrives, check that event job ids are unique (see postmortem 1).

### Failed jobs appear (Admin → Failed jobs)
1. Read the error. A webhook 4xx means the customer's endpoint rejected it: contact them; do not retry until fixed.
2. Transient errors (timeouts, 5xx, database blips): press **Retry**. It is safe because every processor is idempotent.

### Analytics cards say "temporarily unavailable"
Only analytics is affected. `$COMPOSE logs analytics --tail 50`. A secret mismatch shows as 401
`TOKEN_INVALID` in its logs: `SERVICE_TOKEN_SECRET` must be identical for api and analytics. `$COMPOSE restart analytics`.

### Users are logged out unexpectedly
1. Search the audit log for `auth.refresh_token_reuse_detected`. Bursts mean either an attack (tokens copied) or a client bug sending old refresh tokens.
2. `JWT_ACCESS_SECRET` changed? Every session then becomes invalid, which is expected after a secret rotation.

### Suspected account compromise
`POST /api/v1/auth/logout-all` as the user (or `UPDATE sessions SET revoked_at = now(), revoke_reason = 'admin' WHERE user_id = …`), then reset their password.
Investigate with the audit log filtered by `actorId`.

### Bad deployment
`deploy.yml` rolls back automatically when `/ready` fails. Manual rollback:
`sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=sha-<previous>/' .env && $COMPOSE up -d`. Migrations are additive, so the
previous version runs on the newer schema.

### Restore from backup
See [deployment.md § Backups](../deployment.md#5-backups-and-restore). Restore into a new database, verify, stop the
app, swap databases, start the app. Record the time and result.
