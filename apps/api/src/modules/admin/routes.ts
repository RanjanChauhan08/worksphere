import { Router, type Request, type Response } from 'express';
import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { retryFailedJob } from '../../jobs/failed-jobs.js';
import { recordAudit } from '../../lib/audit.js';
import { auditContext } from '../../lib/context.js';
import { notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { uuid } from '../../lib/schemas.js';
import { authenticate, requirePlatformAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { z } from 'zod';

export const adminRoutes = Router();
adminRoutes.use(authenticate, requirePlatformAdmin);

/** Jobs that used all their retries, for the controlled recovery path. */
adminRoutes.get('/failed-jobs', async (_req: Request, res: Response) => {
  const { rows } = await pool.query(
    `SELECT id, queue, job_id AS "jobId", job_name AS "jobName", error, attempts, failed_at AS "failedAt", retried_at AS "retriedAt"
     FROM failed_jobs ORDER BY failed_at DESC LIMIT 100`,
  );
  sendData(res, rows);
});

adminRoutes.post('/failed-jobs/:id/retry', validate({ params: z.object({ id: uuid }) }), async (req: Request, res: Response) => {
  const { id } = req.valid.params as { id: string };
  const result = await retryFailedJob(id);
  if (!result) throw notFound('Failed job');
  await withTransaction((db) =>
    recordAudit(db, auditContext(req), { orgId: null, action: 'job.retried', entityType: 'failed_job', entityId: id, after: result }),
  );
  sendData(res, result);
});
