import type pg from 'pg';
import { withTransaction } from '../../db/tx.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../lib/errors.js';
import { applyTaskUpdate } from '../tasks/service.js';
import type { RuleAction, RuleConditions } from './schemas.js';

export interface EventRow {
  id: number;
  org_id: string;
  project_id: string | null;
  task_id: string | null;
  actor_id: string | null;
  actor_kind: 'user' | 'system' | 'integration';
  type: string;
  payload: Record<string, unknown>;
}

interface RuleRow {
  id: string;
  name: string;
  conditions: RuleConditions;
  actions: RuleAction[];
  created_by: string;
}

/** Pure check: does this rule's condition match this event? */
export function matches(conditions: RuleConditions, event: EventRow, task: { priority: string; projectId: string }): boolean {
  if (conditions.projectId && conditions.projectId !== task.projectId) return false;
  if (conditions.priority && conditions.priority !== task.priority) return false;
  if (event.type === 'task.status_changed') {
    if (conditions.fromStatus && conditions.fromStatus !== event.payload.from) return false;
    if (conditions.toStatus && conditions.toStatus !== event.payload.to) return false;
  }
  return true;
}

async function runActions(db: pg.PoolClient, rule: RuleRow, event: EventRow) {
  const orgId = event.org_id;
  const taskId = event.task_id!;
  for (const action of rule.actions) {
    switch (action.type) {
      case 'assign':
        await applyTaskUpdate(db, orgId, taskId, null, { assigneeId: action.userId }, { id: null, kind: 'system' });
        break;
      case 'set_priority':
        await applyTaskUpdate(db, orgId, taskId, null, { priority: action.priority }, { id: null, kind: 'system' });
        break;
      case 'set_status':
        await applyTaskUpdate(db, orgId, taskId, null, { status: action.status }, { id: null, kind: 'system' });
        break;
      case 'notify':
        await db.query(
          `INSERT INTO notifications (org_id, user_id, type, title, body, entity_type, entity_id, dedupe_key)
           SELECT $1, $2, 'workflow', $3, $4, 'task', $5, $6
           WHERE EXISTS (SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2)
           ON CONFLICT (dedupe_key) DO NOTHING`,
          [
            orgId,
            action.userId,
            `Rule "${rule.name}" ran`,
            String(event.payload.title ?? ''),
            taskId,
            `rule:${rule.id}:${event.id}:${action.userId}`,
          ],
        );
        break;
      case 'add_comment':
        await db.query('INSERT INTO comments (org_id, task_id, author_id, body) VALUES ($1, $2, $3, $4)', [
          orgId,
          taskId,
          rule.created_by,
          `[Automation: ${rule.name}] ${action.body}`,
        ]);
        break;
    }
  }
}

/**
 * Runs the organization's enabled rules for one event. Each (rule, event) pair is recorded in
 * workflow_runs inside the same transaction as its actions, so a retried job never runs a rule twice.
 * Events caused by automation itself are ignored to prevent rule loops.
 */
export async function runWorkflowRules(event: EventRow): Promise<{ ran: number; skipped: number }> {
  if (!event.task_id || event.actor_kind === 'system') return { ran: 0, skipped: 0 };
  if (event.type !== 'task.created' && event.type !== 'task.status_changed') return { ran: 0, skipped: 0 };

  return withTransaction(async (db) => {
    const { rows: rules } = await db.query<RuleRow>(
      `SELECT id, name, conditions, actions, created_by FROM workflow_rules WHERE org_id = $1 AND trigger = $2 AND enabled ORDER BY created_at`,
      [event.org_id, event.type],
    );
    const { rows: tasks } = await db.query<{ priority: string; project_id: string }>(
      'SELECT priority, project_id FROM tasks WHERE id = $1 AND org_id = $2',
      [event.task_id, event.org_id],
    );
    const task = tasks[0];
    if (!task) return { ran: 0, skipped: 0 };

    let ran = 0;
    let skipped = 0;
    for (const rule of rules) {
      if (!matches(rule.conditions, event, { priority: task.priority, projectId: task.project_id })) continue;
      const claimed = await db.query(
        'INSERT INTO workflow_runs (rule_id, event_id, org_id, outcome) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
        [rule.id, event.id, event.org_id, 'running'],
      );
      if (claimed.rowCount === 0) continue; // already ran for this event
      await db.query('SAVEPOINT rule_actions');
      try {
        await runActions(db, rule, event);
        await db.query('RELEASE SAVEPOINT rule_actions');
        await db.query(`UPDATE workflow_runs SET outcome = 'applied' WHERE rule_id = $1 AND event_id = $2`, [rule.id, event.id]);
        ran++;
      } catch (err) {
        // An expected rule failure (for example an invalid status move) is recorded and does not retry forever.
        if (!(err instanceof AppError)) throw err;
        await db.query('ROLLBACK TO SAVEPOINT rule_actions');
        await db.query('UPDATE workflow_runs SET outcome = $3 WHERE rule_id = $1 AND event_id = $2', [
          rule.id,
          event.id,
          `skipped: ${err.code}`,
        ]);
        logger.info({ ruleId: rule.id, eventId: event.id, code: err.code }, 'workflow rule skipped');
        skipped++;
      }
    }
    return { ran, skipped };
  });
}
