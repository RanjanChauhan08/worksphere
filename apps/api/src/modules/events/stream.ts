import { Router, type Request, type Response } from 'express';
import type { Redis } from 'ioredis';
import { pool } from '../../db/pool.js';
import { logger } from '../../lib/logger.js';
import { newRedisConnection } from '../../lib/redis.js';
import { orgParams } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

type Client = { res: Response };
const clients = new Map<string, Set<Client>>();
let subscriber: Redis | null = null;

/** One Redis subscription per API process; events are fanned out to that process's SSE clients. */
function ensureSubscriber() {
  if (subscriber) return;
  subscriber = newRedisConnection();
  subscriber.psubscribe('org:*:events').catch((err) => logger.error({ err: err.message }, 'redis psubscribe failed'));
  subscriber.on('pmessage', (_pattern, channel, message) => {
    const orgId = channel.split(':')[1]!;
    const event = JSON.parse(message) as { id: number; type: string };
    for (const c of clients.get(orgId) ?? []) c.res.write(`id: ${event.id}\nevent: activity\ndata: ${message}\n\n`);
  });
}

export async function closeEventStreams() {
  for (const set of clients.values()) for (const c of set) c.res.end();
  clients.clear();
  if (subscriber) await subscriber.quit().catch(() => undefined);
  subscriber = null;
}

export const eventStreamRoutes = Router({ mergeParams: true });

/**
 * Server-Sent Events: live activity for one organization. A reconnecting browser sends Last-Event-ID
 * and first receives what it missed, read from the activity timeline in Postgres.
 */
eventStreamRoutes.get('/events/stream', validate({ params: orgParams }), requireOrg(), async (req: Request, res: Response) => {
  const orgId = req.org!.id;
  ensureSubscriber();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');

  const lastId = Number(req.header('last-event-id'));
  if (Number.isInteger(lastId) && lastId > 0) {
    const { rows } = await pool.query(
      `SELECT id, type, project_id AS "projectId", task_id AS "taskId", actor_id AS "actorId", payload, created_at AS "createdAt"
       FROM activity_events WHERE org_id = $1 AND id > $2 AND type NOT LIKE 'invitation.%' ORDER BY id LIMIT 200`,
      [orgId, lastId],
    );
    for (const e of rows) res.write(`id: ${e.id}\nevent: activity\ndata: ${JSON.stringify(e)}\n\n`);
  }

  const client = { res };
  if (!clients.has(orgId)) clients.set(orgId, new Set());
  clients.get(orgId)!.add(client);
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.get(orgId)?.delete(client);
  });
});
