import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { getQueue, QUEUES } from './queues.js';

/**
 * The job id combines the event id with its creation time. The id alone is not enough: after a
 * database restore ids start again at 1, and BullMQ would treat new events as already-seen jobs.
 */
export const eventJobId = (e: { id: number; created_at: Date }) => `event-${e.id}-${e.created_at.getTime()}`;

/**
 * Transactional outbox dispatcher. Claims undispatched activity rows with SKIP LOCKED (several
 * workers can run safely), enqueues one job per event, then marks them dispatched. The job id is
 * derived from the event id, so if the process dies after enqueueing but before marking, the
 * re-enqueue is ignored by BullMQ rather than duplicated.
 */
export async function dispatchPendingEvents(batchSize = 100): Promise<number> {
  return withTransaction(async (db) => {
    const { rows } = await db.query<{ id: number; type: string; created_at: Date }>(
      `SELECT id, type, created_at FROM activity_events WHERE dispatched_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`,
      [batchSize],
    );
    if (!rows.length) return 0;
    await getQueue(QUEUES.events).addBulk(rows.map((r) => ({ name: r.type, data: { eventId: r.id }, opts: { jobId: eventJobId(r) } })));
    await db.query('UPDATE activity_events SET dispatched_at = now() WHERE id = ANY($1)', [rows.map((r) => r.id)]);
    return rows.length;
  });
}

export async function outboxBacklog(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM activity_events WHERE dispatched_at IS NULL');
  return rows[0]!.n;
}
