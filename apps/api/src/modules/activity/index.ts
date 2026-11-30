import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { sendPage } from '../../lib/http.js';
import { orgParams, uuid } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

const query = z.object({
  projectId: uuid.optional(),
  taskId: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  before: z.coerce.number().int().positive().optional(), // cursor: activity ids only grow
});

export const activityRoutes = Router({ mergeParams: true });

/** The activity timeline, newest first. */
activityRoutes.get('/activity', validate({ params: orgParams, query }), requireOrg(), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof query>;
  const { rows } = await pool.query(
    `SELECT a.id, a.type, a.project_id AS "projectId", a.task_id AS "taskId", a.actor_id AS "actorId", a.actor_kind AS "actorKind",
            u.name AS "actorName", a.payload, a.created_at AS "createdAt"
     FROM activity_events a LEFT JOIN users u ON u.id = a.actor_id
     WHERE a.org_id = $1 AND ($2::uuid IS NULL OR a.project_id = $2) AND ($3::uuid IS NULL OR a.task_id = $3)
       AND ($4::bigint IS NULL OR a.id < $4)
       AND a.type NOT LIKE 'invitation.%'
     ORDER BY a.id DESC LIMIT $5`,
    [req.org!.id, q.projectId ?? null, q.taskId ?? null, q.before ?? null, q.limit + 1],
  );
  const hasMore = rows.length > q.limit;
  const items = rows.slice(0, q.limit);
  sendPage(res, items, hasMore ? String(items[items.length - 1]!.id) : null);
});
