import type pg from 'pg';
import { pool, type Db } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity, type ActorKind } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import type { OrgContext } from '../../lib/context.js';
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js';
import { decodeCursor, paginate } from '../../lib/pagination.js';
import { can } from '../../lib/permissions.js';
import { tasksRepository as repo, type TaskFilters, type TaskRow } from './repository.js';
import { ALLOWED_TRANSITIONS, type TaskStatus } from './schemas.js';

export const publicTask = (t: TaskRow) => {
  const { created_at: _c, ...rest } = t;
  return rest;
};

const EDITABLE = ['title', 'description', 'status', 'priority', 'assigneeId', 'dueDate', 'milestoneId'] as const;
type Changes = Partial<Record<(typeof EDITABLE)[number], unknown>>;

export interface Actor {
  id: string | null;
  kind: ActorKind;
}

/**
 * The single write path for task changes, used by people (with a version) and by workflow rules and
 * integrations (without one). The row is locked first, so writes to one task happen one at a time.
 */
export async function applyTaskUpdate(
  db: pg.PoolClient,
  orgId: string,
  taskId: string,
  expectedVersion: number | null,
  changes: Changes,
  actor: Actor,
  audit?: OrgContext,
) {
  const current = await repo.get(db, orgId, taskId, { lock: true });
  if (!current) throw notFound('Task');
  if (expectedVersion !== null && expectedVersion !== current.version) {
    throw conflict('VERSION_CONFLICT', 'Someone else changed this task. Review their changes and try again.', {
      current: publicTask(current),
    });
  }

  const fields: Record<string, unknown> = {};
  const diff: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of EDITABLE) {
    const value = changes[key];
    if (value !== undefined && value !== current[key]) {
      fields[key] = value;
      diff[key] = { from: current[key], to: value };
    }
  }
  if (Object.keys(fields).length === 0) return { task: current, changed: false };

  if (fields.status !== undefined) {
    const to = fields.status as TaskStatus;
    if (!ALLOWED_TRANSITIONS[current.status].includes(to)) {
      throw new AppError(422, 'INVALID_TRANSITION', `A task cannot move from ${current.status} to ${to}.`, { from: current.status, to });
    }
    fields.completedAt = to === 'done' ? new Date() : null;
    if (to !== 'todo' && !current.startedAt) fields.startedAt = new Date();
  }
  if (fields.assigneeId && !(await repo.isMember(db, orgId, fields.assigneeId as string))) {
    throw new AppError(422, 'INVALID_ASSIGNEE', 'The assignee must be a member of this organization.', {
      fields: { assigneeId: ['Not a member.'] },
    });
  }
  if (fields.milestoneId) {
    const milestoneProject = await repo.milestoneProject(db, orgId, fields.milestoneId as string);
    if (milestoneProject !== current.projectId) {
      throw new AppError(422, 'INVALID_MILESTONE', 'The milestone must belong to the same project.', {
        fields: { milestoneId: ['Wrong project.'] },
      });
    }
  }

  await repo.update(db, orgId, taskId, fields);
  const base = { orgId, projectId: current.projectId, taskId, actorId: actor.id, actorKind: actor.kind };
  if (diff.status) {
    await recordActivity(db, {
      ...base,
      type: 'task.status_changed',
      payload: { key: current.key, title: current.title, from: diff.status.from, to: diff.status.to },
    });
  }
  if (diff.assigneeId) {
    await recordActivity(db, {
      ...base,
      type: 'task.assigned',
      payload: { key: current.key, title: current.title, from: diff.assigneeId.from, to: diff.assigneeId.to },
    });
  }
  const other = Object.fromEntries(Object.entries(diff).filter(([k]) => k !== 'status' && k !== 'assigneeId'));
  if (Object.keys(other).length) {
    await recordActivity(db, { ...base, type: 'task.updated', payload: { key: current.key, title: current.title, changes: other } });
  }
  if (audit)
    await recordAudit(db, audit, {
      orgId,
      action: 'task.updated',
      entityType: 'task',
      entityId: taskId,
      before: Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.from])),
      after: Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.to])),
    });
  const task = (await repo.get(db, orgId, taskId))!;
  return { task, changed: true };
}

/** Members may edit only tasks assigned to them or created by them, and may assign only to themselves. */
function assertCanEdit(ctx: OrgContext, task: TaskRow, changes: Changes) {
  if (can(ctx.role, 'tasks:write_any')) return;
  if (task.assigneeId !== ctx.actorId && task.createdBy !== ctx.actorId)
    throw forbidden('You can only edit tasks assigned to you or created by you.');
  if (changes.assigneeId !== undefined && changes.assigneeId !== null && changes.assigneeId !== ctx.actorId) {
    throw forbidden('Members can only assign tasks to themselves.');
  }
}

export const tasksService = {
  async list(ctx: OrgContext, q: Omit<TaskFilters, 'after'> & { cursor?: string }) {
    const assigneeId = q.assigneeId === 'me' ? ctx.actorId : q.assigneeId;
    const rows = await repo.list(pool, ctx.orgId, { ...q, assigneeId, after: decodeCursor(q.cursor) });
    const { items, nextCursor } = paginate(rows, q.limit);
    return { items: items.map(publicTask), nextCursor };
  },

  async get(orgId: string, id: string) {
    const task = await repo.get(pool, orgId, id);
    if (!task) throw notFound('Task');
    return { ...publicTask(task), ...(await repo.counts(pool, orgId, id)) };
  },

  async create(
    ctx: OrgContext,
    projectId: string,
    input: {
      title: string;
      description: string;
      priority: string;
      assigneeId?: string | null;
      dueDate?: string | null;
      milestoneId?: string | null;
      parentTaskId?: string | null;
    },
  ) {
    if (!can(ctx.role, 'tasks:write_any') && input.assigneeId && input.assigneeId !== ctx.actorId) {
      throw forbidden('Members can only assign tasks to themselves.');
    }
    return withTransaction(async (db) => {
      const project = await repo.projectExists(db, ctx.orgId, projectId);
      if (!project) throw notFound('Project');
      if (project.status === 'archived') throw new AppError(422, 'PROJECT_ARCHIVED', 'Tasks cannot be added to an archived project.');
      if (input.parentTaskId) {
        const parent = await repo.get(db, ctx.orgId, input.parentTaskId);
        if (!parent || parent.projectId !== projectId)
          throw new AppError(422, 'INVALID_PARENT', 'The parent task must be in the same project.', {
            fields: { parentTaskId: ['Wrong project.'] },
          });
        if (parent.parentTaskId)
          throw new AppError(422, 'INVALID_PARENT', 'Subtasks cannot have their own subtasks.', {
            fields: { parentTaskId: ['Too deep.'] },
          });
      }
      if (input.milestoneId && (await repo.milestoneProject(db, ctx.orgId, input.milestoneId)) !== projectId) {
        throw new AppError(422, 'INVALID_MILESTONE', 'The milestone must belong to the same project.', {
          fields: { milestoneId: ['Wrong project.'] },
        });
      }
      if (input.assigneeId && !(await repo.isMember(db, ctx.orgId, input.assigneeId))) {
        throw new AppError(422, 'INVALID_ASSIGNEE', 'The assignee must be a member of this organization.', {
          fields: { assigneeId: ['Not a member.'] },
        });
      }
      const number = await repo.nextNumber(db, ctx.orgId);
      const id = await repo.insert(db, {
        orgId: ctx.orgId,
        projectId,
        number,
        title: input.title,
        description: input.description,
        priority: input.priority,
        assigneeId: input.assigneeId ?? null,
        dueDate: input.dueDate ?? null,
        milestoneId: input.milestoneId ?? null,
        parentTaskId: input.parentTaskId ?? null,
        createdBy: ctx.actorId,
      });
      const task = (await repo.get(db, ctx.orgId, id))!;
      await recordActivity(db, {
        orgId: ctx.orgId,
        projectId,
        taskId: id,
        actorId: ctx.actorId,
        type: 'task.created',
        payload: { key: task.key, title: task.title, assigneeId: task.assigneeId, priority: task.priority },
      });
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'task.created', entityType: 'task', entityId: id, after: publicTask(task) });
      return publicTask(task);
    });
  },

  async update(ctx: OrgContext, taskId: string, input: { version: number } & Changes) {
    const { version, ...changes } = input;
    return withTransaction(async (db) => {
      const existing = await repo.get(db, ctx.orgId, taskId);
      if (!existing) throw notFound('Task');
      assertCanEdit(ctx, existing, changes);
      const { task } = await applyTaskUpdate(db, ctx.orgId, taskId, version, changes, { id: ctx.actorId, kind: 'user' }, ctx);
      return publicTask(task);
    });
  },

  async remove(ctx: OrgContext, taskId: string) {
    await withTransaction(async (db: Db) => {
      const task = await repo.get(db, ctx.orgId, taskId);
      if (!task) throw notFound('Task');
      await repo.delete(db, ctx.orgId, taskId);
      await recordActivity(db, {
        orgId: ctx.orgId,
        projectId: task.projectId,
        actorId: ctx.actorId,
        type: 'task.deleted',
        payload: { taskId, key: task.key, title: task.title },
      });
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'task.deleted',
        entityType: 'task',
        entityId: taskId,
        before: publicTask(task),
      });
    });
  },
};
