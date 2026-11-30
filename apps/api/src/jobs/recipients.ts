import type { Db } from '../db/pool.js';
import type { EventRow } from '../modules/workflows/engine.js';

export interface PlannedNotification {
  userId: string;
  type: string;
  title: string;
  body: string;
}

/** Pure rules for who hears about an event. The person who caused it is never notified. */
export function planNotifications(
  event: EventRow,
  task: { assigneeId: string | null; createdBy: string } | null,
  owners: string[],
): PlannedNotification[] {
  const p = event.payload as Record<string, string | null | undefined>;
  const label = [p.key, p.title].filter(Boolean).join(' ');
  const out: PlannedNotification[] = [];
  const add = (userId: string | null | undefined, type: string, title: string, body = '') => {
    if (userId && userId !== event.actor_id && !out.some((n) => n.userId === userId)) out.push({ userId, type, title, body });
  };
  switch (event.type) {
    case 'task.created':
      add(p.assigneeId, 'task_assigned', `You were assigned ${label}`);
      break;
    case 'task.assigned':
      add(p.to, 'task_assigned', `You were assigned ${label}`);
      break;
    case 'task.status_changed':
      add(task?.assigneeId, 'task_status', `${label} moved to ${String(p.to).replace('_', ' ')}`);
      add(task?.createdBy, 'task_status', `${label} moved to ${String(p.to).replace('_', ' ')}`);
      break;
    case 'comment.created':
      add(task?.assigneeId, 'comment', `New comment on ${p.title}`, String(p.excerpt ?? ''));
      add(task?.createdBy, 'comment', `New comment on ${p.title}`, String(p.excerpt ?? ''));
      break;
    case 'member.joined':
      for (const owner of owners) add(owner, 'member_joined', 'A new member joined your organization');
      break;
  }
  return out;
}

export async function loadRecipientContext(db: Db, event: EventRow) {
  let task: { assigneeId: string | null; createdBy: string } | null = null;
  if (event.task_id) {
    const { rows } = await db.query<{ assigneeId: string | null; createdBy: string }>(
      'SELECT assignee_id AS "assigneeId", created_by AS "createdBy" FROM tasks WHERE id = $1 AND org_id = $2',
      [event.task_id, event.org_id],
    );
    task = rows[0] ?? null;
  }
  let owners: string[] = [];
  if (event.type === 'member.joined') {
    const { rows } = await db.query<{ user_id: string }>(`SELECT user_id FROM memberships WHERE org_id = $1 AND role = 'org_owner'`, [
      event.org_id,
    ]);
    owners = rows.map((r) => r.user_id);
  }
  return { task, owners };
}
