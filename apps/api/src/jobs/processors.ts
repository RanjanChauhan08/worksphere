import { pool } from '../db/pool.js';
import { publishLive } from '../lib/realtime.js';
import { runWorkflowRules, type EventRow } from '../modules/workflows/engine.js';
import { loadRecipientContext, planNotifications } from './recipients.js';

export interface EventProcessingResult {
  notified: number;
  enqueueWebhooks: string[];
  rules: { ran: number; skipped: number };
}

async function loadEvent(eventId: number): Promise<EventRow | null> {
  const { rows } = await pool.query<EventRow & { created_at: Date }>(
    'SELECT id, org_id, project_id, task_id, actor_id, actor_kind, type, payload, created_at FROM activity_events WHERE id = $1',
    [eventId],
  );
  return rows[0] ?? null;
}

/**
 * Fans one activity event out to notifications, webhook deliveries, workflow rules and live updates.
 * Every step is idempotent (unique keys + ON CONFLICT DO NOTHING), so the queue can retry the whole job
 * after a crash or timeout without creating duplicate notifications or deliveries.
 */
export async function processEvent(eventId: number): Promise<EventProcessingResult> {
  const event = await loadEvent(eventId);
  if (!event) return { notified: 0, rules: { ran: 0, skipped: 0 }, enqueueWebhooks: [] };

  // 1. Notifications. dedupe_key = event + user, unique in the database.
  const { task, owners } = await loadRecipientContext(pool, event);
  let notified = 0;
  for (const n of planNotifications(event, task, owners)) {
    const r = await pool.query(
      `INSERT INTO notifications (org_id, user_id, type, title, body, entity_type, entity_id, dedupe_key)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8 WHERE EXISTS (SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [
        event.org_id,
        n.userId,
        n.type,
        n.title.slice(0, 200),
        n.body.slice(0, 500),
        event.task_id ? 'task' : null,
        event.task_id,
        `event:${event.id}:${n.userId}`,
      ],
    );
    notified += r.rowCount ?? 0;
  }

  // 2. Webhook deliveries: one row per (endpoint, event), unique in the database.
  const { rows: deliveries } = await pool.query<{ id: string }>(
    `INSERT INTO webhook_deliveries (endpoint_id, org_id, event_id, event_type)
     SELECT e.id, e.org_id, $2, $3 FROM webhook_endpoints e WHERE e.org_id = $1 AND e.enabled AND $3 = ANY(e.events)
     ON CONFLICT (endpoint_id, event_id) DO UPDATE SET endpoint_id = EXCLUDED.endpoint_id
     RETURNING id`,
    [event.org_id, event.id, event.type],
  );

  // 3. Workflow automation (once per rule per event, enforced by workflow_runs).
  const rules = await runWorkflowRules(event);

  // 4. Live update to connected browsers. Best effort; never fails the job.
  if (!event.type.startsWith('invitation.')) {
    await publishLive(event.org_id, {
      id: event.id,
      type: event.type,
      projectId: event.project_id,
      taskId: event.task_id,
      actorId: event.actor_id,
      payload: event.payload,
      createdAt: new Date((event as EventRow & { created_at: Date }).created_at).toISOString(),
    });
  }

  return { notified, rules, enqueueWebhooks: deliveries.map((d) => d.id) };
}

/** Hourly: notify assignees of overdue tasks, once per task per due date. */
export async function scanOverdueTasks(): Promise<number> {
  const { rowCount } = await pool.query(
    `INSERT INTO notifications (org_id, user_id, type, title, entity_type, entity_id, dedupe_key)
     SELECT t.org_id, t.assignee_id, 'task_overdue', o.task_key || '-' || t.number || ' ' || t.title || ' is overdue', 'task', t.id,
            'overdue:' || t.id || ':' || t.due_date
     FROM tasks t JOIN organizations o ON o.id = t.org_id
     WHERE t.status <> 'done' AND t.due_date < current_date AND t.assignee_id IS NOT NULL
     ON CONFLICT (dedupe_key) DO NOTHING`,
  );
  return rowCount ?? 0;
}
