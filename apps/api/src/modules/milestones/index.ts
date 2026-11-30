/**
 * Milestones: a small module, so schemas, repository, service, controller and routes share one file
 * but keep the same layers as the larger modules.
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool, type Db } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import { orgContext, type OrgContext } from '../../lib/context.js';
import { notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { isoDate, uuid, withOrg } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

// --- schemas
const createSchema = z.object({ name: z.string().trim().min(2).max(100), dueDate: isoDate.nullable().optional() });
const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  dueDate: isoDate.nullable().optional(),
  status: z.enum(['open', 'done']).optional(),
});
const projectParams = withOrg({ projectId: uuid });
const milestoneParams = withOrg({ milestoneId: uuid });

// --- repository
const COLS = `id, project_id AS "projectId", name, due_date AS "dueDate", status, created_at AS "createdAt"`;
const repo = {
  async list(db: Db, orgId: string, projectId: string) {
    const { rows } = await db.query(
      `SELECT ${COLS}, (SELECT count(*)::int FROM tasks t WHERE t.milestone_id = m.id) AS "taskCount",
              (SELECT count(*)::int FROM tasks t WHERE t.milestone_id = m.id AND t.status = 'done') AS "doneCount"
       FROM milestones m WHERE org_id = $1 AND project_id = $2 ORDER BY due_date NULLS LAST, created_at`,
      [orgId, projectId],
    );
    return rows;
  },
  async insert(db: Db, orgId: string, projectId: string, m: { name: string; dueDate?: string | null }) {
    const { rows } = await db.query(
      `INSERT INTO milestones (org_id, project_id, name, due_date) VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
      [orgId, projectId, m.name, m.dueDate ?? null],
    );
    return rows[0];
  },
  async update(db: Db, orgId: string, id: string, m: { name?: string; dueDate?: string | null; status?: string }) {
    const { rows } = await db.query(
      `UPDATE milestones SET name = coalesce($3, name), due_date = CASE WHEN $4::boolean THEN $5::date ELSE due_date END, status = coalesce($6, status)
       WHERE org_id = $1 AND id = $2 RETURNING ${COLS}`,
      [orgId, id, m.name ?? null, m.dueDate !== undefined, m.dueDate ?? null, m.status ?? null],
    );
    return rows[0] ?? null;
  },
};

// --- service
const service = {
  list: (orgId: string, projectId: string) => repo.list(pool, orgId, projectId),
  create: (ctx: OrgContext, projectId: string, input: { name: string; dueDate?: string | null }) =>
    withTransaction(async (db) => {
      // The composite foreign key (project_id, org_id) rejects a project from another tenant.
      const milestone = await repo.insert(db, ctx.orgId, projectId, input);
      await recordActivity(db, {
        orgId: ctx.orgId,
        projectId,
        actorId: ctx.actorId,
        type: 'milestone.created',
        payload: { milestoneId: milestone.id, name: milestone.name },
      });
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'milestone.created',
        entityType: 'milestone',
        entityId: milestone.id,
        after: milestone,
      });
      return milestone;
    }),
  update: (ctx: OrgContext, id: string, input: { name?: string; dueDate?: string | null; status?: string }) =>
    withTransaction(async (db) => {
      const milestone = await repo.update(db, ctx.orgId, id, input);
      if (!milestone) throw notFound('Milestone');
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'milestone.updated', entityType: 'milestone', entityId: id, after: input });
      return milestone;
    }),
};

// --- controller + routes
export const milestoneRoutes = Router({ mergeParams: true });
milestoneRoutes.get(
  '/projects/:projectId/milestones',
  validate({ params: projectParams }),
  requireOrg(),
  async (req: Request, res: Response) => {
    sendData(res, await service.list(req.org!.id, (req.valid.params as { projectId: string }).projectId));
  },
);
milestoneRoutes.post(
  '/projects/:projectId/milestones',
  validate({ params: projectParams, body: createSchema }),
  requireOrg('milestones:write'),
  async (req: Request, res: Response) => {
    sendData(
      res,
      await service.create(orgContext(req), (req.valid.params as { projectId: string }).projectId, req.valid.body as { name: string }),
      201,
    );
  },
);
milestoneRoutes.patch(
  '/milestones/:milestoneId',
  validate({ params: milestoneParams, body: updateSchema }),
  requireOrg('milestones:write'),
  async (req: Request, res: Response) => {
    sendData(
      res,
      await service.update(orgContext(req), (req.valid.params as { milestoneId: string }).milestoneId, req.valid.body as object),
    );
  },
);
