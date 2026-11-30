import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool, type Db } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import { orgContext, type OrgContext } from '../../lib/context.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { uuid, withOrg } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { idempotent } from '../../middleware/idempotency.js';
import { validate } from '../../middleware/validate.js';

// --- schemas
const bodySchema = z.object({ body: z.string().trim().min(1, 'Comment cannot be empty.').max(5000, 'Comment is too long.') });
const taskParams = withOrg({ taskId: uuid });
const commentParams = withOrg({ commentId: uuid });

// --- repository
const COLS = `c.id, c.task_id AS "taskId", c.author_id AS "authorId", u.name AS "authorName", c.body, c.created_at AS "createdAt", c.edited_at AS "editedAt"`;
const repo = {
  async list(db: Db, orgId: string, taskId: string) {
    const { rows } = await db.query(
      `SELECT ${COLS} FROM comments c JOIN users u ON u.id = c.author_id
       WHERE c.org_id = $1 AND c.task_id = $2 AND c.deleted_at IS NULL ORDER BY c.created_at`,
      [orgId, taskId],
    );
    return rows;
  },
  async task(db: Db, orgId: string, taskId: string) {
    const { rows } = await db.query<{ project_id: string; title: string }>(
      'SELECT project_id, title FROM tasks WHERE org_id = $1 AND id = $2',
      [orgId, taskId],
    );
    return rows[0] ?? null;
  },
  async insert(db: Db, orgId: string, taskId: string, authorId: string, body: string) {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO comments (org_id, task_id, author_id, body) VALUES ($1, $2, $3, $4) RETURNING id',
      [orgId, taskId, authorId, body],
    );
    return this.get(db, orgId, rows[0]!.id);
  },
  async get(db: Db, orgId: string, id: string) {
    const { rows } = await db.query(
      `SELECT ${COLS} FROM comments c JOIN users u ON u.id = c.author_id WHERE c.org_id = $1 AND c.id = $2 AND c.deleted_at IS NULL`,
      [orgId, id],
    );
    return rows[0] ?? null;
  },
};

// --- service
const service = {
  async list(orgId: string, taskId: string) {
    if (!(await repo.task(pool, orgId, taskId))) throw notFound('Task');
    return repo.list(pool, orgId, taskId);
  },
  create: (ctx: OrgContext, taskId: string, body: string) =>
    withTransaction(async (db) => {
      const task = await repo.task(db, ctx.orgId, taskId);
      if (!task) throw notFound('Task');
      const comment = await repo.insert(db, ctx.orgId, taskId, ctx.actorId, body);
      await recordActivity(db, {
        orgId: ctx.orgId,
        projectId: task.project_id,
        taskId,
        actorId: ctx.actorId,
        type: 'comment.created',
        payload: { commentId: comment.id, title: task.title, excerpt: body.slice(0, 140) },
      });
      return comment;
    }),
  /** Only the author may edit. The author or an owner may delete (soft delete keeps history). */
  update: (ctx: OrgContext, id: string, body: string) =>
    withTransaction(async (db) => {
      const comment = await repo.get(db, ctx.orgId, id);
      if (!comment) throw notFound('Comment');
      if (comment.authorId !== ctx.actorId) throw forbidden('You can only edit your own comments.');
      await db.query('UPDATE comments SET body = $3, edited_at = now() WHERE org_id = $1 AND id = $2', [ctx.orgId, id, body]);
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'comment.edited',
        entityType: 'comment',
        entityId: id,
        before: { body: comment.body },
        after: { body },
      });
      return repo.get(db, ctx.orgId, id);
    }),
  remove: (ctx: OrgContext, id: string) =>
    withTransaction(async (db) => {
      const comment = await repo.get(db, ctx.orgId, id);
      if (!comment) throw notFound('Comment');
      if (comment.authorId !== ctx.actorId && ctx.role !== 'org_owner') throw forbidden('You can only delete your own comments.');
      await db.query('UPDATE comments SET deleted_at = now() WHERE org_id = $1 AND id = $2', [ctx.orgId, id]);
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'comment.deleted',
        entityType: 'comment',
        entityId: id,
        before: { body: comment.body },
      });
    }),
};

// --- routes
export const commentRoutes = Router({ mergeParams: true });
commentRoutes.get('/tasks/:taskId/comments', validate({ params: taskParams }), requireOrg(), async (req: Request, res: Response) => {
  sendData(res, await service.list(req.org!.id, (req.valid.params as { taskId: string }).taskId));
});
commentRoutes.post(
  '/tasks/:taskId/comments',
  validate({ params: taskParams, body: bodySchema }),
  requireOrg('comments:write'),
  idempotent,
  async (req: Request, res: Response) => {
    sendData(
      res,
      await service.create(orgContext(req), (req.valid.params as { taskId: string }).taskId, (req.valid.body as { body: string }).body),
      201,
    );
  },
);
commentRoutes.patch(
  '/comments/:commentId',
  validate({ params: commentParams, body: bodySchema }),
  requireOrg('comments:write'),
  async (req: Request, res: Response) => {
    sendData(
      res,
      await service.update(
        orgContext(req),
        (req.valid.params as { commentId: string }).commentId,
        (req.valid.body as { body: string }).body,
      ),
    );
  },
);
commentRoutes.delete(
  '/comments/:commentId',
  validate({ params: commentParams }),
  requireOrg('comments:write'),
  async (req: Request, res: Response) => {
    await service.remove(orgContext(req), (req.valid.params as { commentId: string }).commentId);
    res.status(204).end();
  },
);
