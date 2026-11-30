import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordAudit } from '../../lib/audit.js';
import { orgContext } from '../../lib/context.js';
import { randomToken } from '../../lib/crypto.js';
import { notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { orgParams, uuid, withOrg } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { WEBHOOK_EVENTS } from './delivery.js';

const createSchema = z.object({
  url: z
    .string()
    .url('Enter a valid URL.')
    .max(500)
    .refine((u) => env.NODE_ENV !== 'production' || u.startsWith('https://'), 'Webhook URLs must use HTTPS.'),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, 'Choose at least one event.'),
});
const endpointParams = withOrg({ endpointId: uuid });
const COLS = `id, url, events, enabled, created_at AS "createdAt"`;

export const webhookRoutes = Router({ mergeParams: true });

webhookRoutes.get('/webhooks', validate({ params: orgParams }), requireOrg('webhooks:manage'), async (req: Request, res: Response) => {
  const { rows } = await pool.query(`SELECT ${COLS} FROM webhook_endpoints WHERE org_id = $1 ORDER BY created_at`, [req.org!.id]);
  sendData(res, rows);
});

/** The signing secret is shown once, at creation. */
webhookRoutes.post(
  '/webhooks',
  validate({ params: orgParams, body: createSchema }),
  requireOrg('webhooks:manage'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const { url, events } = req.valid.body as { url: string; events: string[] };
    const secret = `whsec_${randomToken(24)}`;
    const endpoint = await withTransaction(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO webhook_endpoints (org_id, url, secret, events) VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
        [ctx.orgId, url, secret, events],
      );
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'webhook.created',
        entityType: 'webhook_endpoint',
        entityId: rows[0].id,
        after: { url, events },
      });
      return rows[0];
    });
    sendData(res, { ...endpoint, secret }, 201);
  },
);

webhookRoutes.delete(
  '/webhooks/:endpointId',
  validate({ params: endpointParams }),
  requireOrg('webhooks:manage'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const { endpointId } = req.valid.params as { endpointId: string };
    await withTransaction(async (db) => {
      const { rowCount } = await db.query('DELETE FROM webhook_endpoints WHERE org_id = $1 AND id = $2', [ctx.orgId, endpointId]);
      if (!rowCount) throw notFound('Webhook');
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'webhook.deleted', entityType: 'webhook_endpoint', entityId: endpointId });
    });
    res.status(204).end();
  },
);

webhookRoutes.get(
  '/webhooks/:endpointId/deliveries',
  validate({ params: endpointParams }),
  requireOrg('webhooks:manage'),
  async (req: Request, res: Response) => {
    const { rows } = await pool.query(
      `SELECT id, event_id AS "eventId", event_type AS "eventType", status, attempts, response_code AS "responseCode", last_error AS "lastError",
            delivered_at AS "deliveredAt", created_at AS "createdAt"
     FROM webhook_deliveries WHERE org_id = $1 AND endpoint_id = $2 ORDER BY created_at DESC LIMIT 50`,
      [req.org!.id, (req.valid.params as { endpointId: string }).endpointId],
    );
    sendData(res, rows);
  },
);
