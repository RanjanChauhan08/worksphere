import type { Db } from '../db/pool.js';

export type ActorKind = 'user' | 'system' | 'integration';

export interface ActivityInput {
  orgId: string;
  projectId?: string | null;
  taskId?: string | null;
  actorId: string | null;
  actorKind?: ActorKind;
  type: string;
  payload?: Record<string, unknown>;
}

/**
 * Adds a timeline entry. It doubles as the transactional outbox: the worker dispatches each
 * undispatched row to notifications, webhooks, workflow rules and live updates.
 */
export async function recordActivity(db: Db, a: ActivityInput): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO activity_events (org_id, project_id, task_id, actor_id, actor_kind, type, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [a.orgId, a.projectId ?? null, a.taskId ?? null, a.actorId, a.actorKind ?? 'user', a.type, JSON.stringify(a.payload ?? {})],
  );
  return rows[0]!.id;
}
