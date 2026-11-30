import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import type { OrgContext } from '../../lib/context.js';
import { conflict, notFound } from '../../lib/errors.js';
import { decodeCursor, paginate } from '../../lib/pagination.js';
import { projectsRepository as repo } from './repository.js';

const strip = <T extends { created_at?: unknown }>(row: T) => {
  const { created_at: _c, ...rest } = row;
  return rest;
};

export const projectsService = {
  async list(orgId: string, q: { status?: string; q?: string; limit: number; cursor?: string }) {
    const rows = await repo.list(pool, orgId, { ...q, after: decodeCursor(q.cursor) });
    const { items, nextCursor } = paginate(rows, q.limit);
    return { items: items.map(strip), nextCursor };
  },

  async get(orgId: string, id: string) {
    const project = await repo.get(pool, orgId, id);
    if (!project) throw notFound('Project');
    return strip(project);
  },

  async create(
    ctx: OrgContext,
    input: { name: string; description: string; priority: string; dueDate: string | null; teamId?: string | null },
  ) {
    return withTransaction(async (db) => {
      const project = await repo.insert(db, ctx.orgId, ctx.actorId, input);
      await recordActivity(db, {
        orgId: ctx.orgId,
        projectId: project.id,
        actorId: ctx.actorId,
        type: 'project.created',
        payload: { name: project.name },
      });
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'project.created',
        entityType: 'project',
        entityId: project.id,
        after: strip(project),
      });
      return strip(project);
    });
  },

  async update(ctx: OrgContext, id: string, input: { version: number } & Record<string, unknown>) {
    return withTransaction(async (db) => {
      const { version, ...changes } = input;
      const updated = await repo.update(db, ctx.orgId, id, version, changes);
      if (!updated) {
        const current = await repo.get(db, ctx.orgId, id);
        if (!current) throw notFound('Project');
        throw conflict('VERSION_CONFLICT', 'Someone else changed this project. Review the latest version and try again.', {
          current: strip(current),
        });
      }
      await recordActivity(db, { orgId: ctx.orgId, projectId: id, actorId: ctx.actorId, type: 'project.updated', payload: { changes } });
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'project.updated', entityType: 'project', entityId: id, after: changes });
      return strip(updated);
    });
  },
};
