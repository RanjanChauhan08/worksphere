import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { sendPage } from '../../lib/http.js';
import { orgParams, uuid } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

const query = z.object({
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(40).optional(),
  actorId: uuid.optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().positive().optional(),
});

export const auditRoutes = Router({ mergeParams: true });

/** Read-only audit log for owners and auditors. Rows cannot be changed (database trigger). */
auditRoutes.get('/audit', validate({ params: orgParams, query }), requireOrg('audit:read'), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof query>;
  const { rows } = await pool.query(
    `SELECT a.id, a.action, a.entity_type AS "entityType", a.entity_id AS "entityId", a.actor_id AS "actorId", u.name AS "actorName",
            u.email AS "actorEmail", a.before, a.after, a.request_id AS "requestId", a.created_at AS "createdAt"
     FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
     WHERE a.org_id = $1
       AND ($2::text IS NULL OR a.action LIKE $2 || '%')
       AND ($3::text IS NULL OR a.entity_type = $3)
       AND ($4::uuid IS NULL OR a.actor_id = $4)
       AND ($5::timestamptz IS NULL OR a.created_at >= $5)
       AND ($6::timestamptz IS NULL OR a.created_at < $6)
       AND ($7::bigint IS NULL OR a.id < $7)
     ORDER BY a.id DESC LIMIT $8`,
    [req.org!.id, q.action ?? null, q.entityType ?? null, q.actorId ?? null, q.from ?? null, q.to ?? null, q.before ?? null, q.limit + 1],
  );
  const hasMore = rows.length > q.limit;
  const items = rows.slice(0, q.limit);
  sendPage(res, items, hasMore ? String(items[items.length - 1]!.id) : null);
});
