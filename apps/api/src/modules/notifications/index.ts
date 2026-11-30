import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import { sendData, sendPage } from '../../lib/http.js';
import { orgParams, uuid, withOrg } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

const query = z.object({
  unread: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const notificationRoutes = Router({ mergeParams: true });

/** Notifications are created by the worker; people only read them and mark them read. */
notificationRoutes.get('/notifications', validate({ params: orgParams, query }), requireOrg(), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof query>;
  const { rows } = await pool.query(
    `SELECT id, type, title, body, entity_type AS "entityType", entity_id AS "entityId", read_at AS "readAt", created_at AS "createdAt"
     FROM notifications WHERE user_id = $1 AND org_id = $2 AND (NOT $3 OR read_at IS NULL) ORDER BY created_at DESC LIMIT $4`,
    [req.auth!.userId, req.org!.id, q.unread, q.limit],
  );
  const { rows: count } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND org_id = $2 AND read_at IS NULL',
    [req.auth!.userId, req.org!.id],
  );
  res.setHeader('X-Unread-Count', String(count[0]!.n));
  sendPage(res, rows, null);
});

notificationRoutes.get(
  '/notifications/unread-count',
  validate({ params: orgParams }),
  requireOrg(),
  async (req: Request, res: Response) => {
    const { rows } = await pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND org_id = $2 AND read_at IS NULL',
      [req.auth!.userId, req.org!.id],
    );
    sendData(res, { unread: rows[0]!.n });
  },
);

notificationRoutes.post(
  '/notifications/:notificationId/read',
  validate({ params: withOrg({ notificationId: uuid }) }),
  requireOrg(),
  async (req: Request, res: Response) => {
    const { rowCount } = await pool.query(
      'UPDATE notifications SET read_at = coalesce(read_at, now()) WHERE id = $1 AND user_id = $2 AND org_id = $3',
      [(req.valid.params as { notificationId: string }).notificationId, req.auth!.userId, req.org!.id],
    );
    if (!rowCount) throw notFound('Notification');
    res.status(204).end();
  },
);

notificationRoutes.post('/notifications/read-all', validate({ params: orgParams }), requireOrg(), async (req: Request, res: Response) => {
  const { rowCount } = await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND org_id = $2 AND read_at IS NULL', [
    req.auth!.userId,
    req.org!.id,
  ]);
  sendData(res, { marked: rowCount ?? 0 });
});
