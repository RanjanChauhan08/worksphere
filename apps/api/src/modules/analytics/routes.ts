import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { AppError, notFound } from '../../lib/errors.js';
import { fetchWithRetry } from '../../lib/http-client.js';
import { sendData } from '../../lib/http.js';
import { logger } from '../../lib/logger.js';
import { orgParams, uuid, withOrg } from '../../lib/schemas.js';
import { signServiceToken } from '../../lib/service-token.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

/** Upper bound on rows sent per request; larger tenants would move to the batch path (see docs). */
export const MAX_TASKS_PER_REQUEST = 5_000;

/**
 * Postgres stays the system of record. The API reads the tenant's tasks and sends a snapshot to the
 * stateless FastAPI service, which only computes. No business data is stored twice.
 */
async function loadTasks(orgId: string, projectId?: string) {
  const { rows } = await pool.query(
    `SELECT t.id, t.project_id AS project_id, t.status, t.priority, t.assignee_id, u.name AS assignee_name, t.due_date,
            t.created_at, t.started_at, t.completed_at
     FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.org_id = $1 AND ($2::uuid IS NULL OR t.project_id = $2) ORDER BY t.created_at DESC LIMIT $3`,
    [orgId, projectId ?? null, MAX_TASKS_PER_REQUEST],
  );
  return rows;
}

async function callAnalytics(path: string, orgId: string, body: unknown, requestId: string) {
  try {
    // Analytics calls only compute, so retrying them is safe.
    const res = await fetchWithRetry(
      `${env.ANALYTICS_URL}${path}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await signServiceToken(orgId)}`,
          'X-Request-Id': requestId,
        },
        body: JSON.stringify(body),
      },
      { timeoutMs: 3_000, retries: 2 },
    );
    return (await res.json()) as { data: unknown };
  } catch (err) {
    logger.warn({ requestId, path, err: (err as Error).message }, 'analytics service call failed');
    throw new AppError(503, 'ANALYTICS_UNAVAILABLE', 'Analytics is temporarily unavailable. Your project data is safe; try again shortly.');
  }
}

const daysQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

export const analyticsRoutes = Router({ mergeParams: true });

analyticsRoutes.get(
  '/analytics/projects/:projectId/health',
  validate({ params: withOrg({ projectId: uuid }) }),
  requireOrg('analytics:read'),
  async (req: Request, res: Response) => {
    const { projectId } = req.valid.params as { projectId: string };
    const { rows } = await pool.query('SELECT id, name, due_date FROM projects WHERE org_id = $1 AND id = $2', [req.org!.id, projectId]);
    if (!rows[0]) throw notFound('Project');
    const out = await callAnalytics(
      '/v1/project-health',
      req.org!.id,
      { project: rows[0], tasks: await loadTasks(req.org!.id, projectId) },
      req.requestId,
    );
    sendData(res, out.data);
  },
);

analyticsRoutes.get(
  '/analytics/workload',
  validate({ params: orgParams }),
  requireOrg('analytics:read'),
  async (req: Request, res: Response) => {
    const out = await callAnalytics('/v1/workload', req.org!.id, { tasks: await loadTasks(req.org!.id) }, req.requestId);
    sendData(res, out.data);
  },
);

analyticsRoutes.get(
  '/analytics/cycle-time',
  validate({ params: orgParams, query: daysQuery }),
  requireOrg('analytics:read'),
  async (req: Request, res: Response) => {
    const { days } = req.valid.query as { days: number };
    const out = await callAnalytics('/v1/cycle-time', req.org!.id, { days, tasks: await loadTasks(req.org!.id) }, req.requestId);
    sendData(res, out.data);
  },
);

analyticsRoutes.get(
  '/analytics/delivery',
  validate({ params: orgParams, query: daysQuery }),
  requireOrg('analytics:read'),
  async (req: Request, res: Response) => {
    const { days } = req.valid.query as { days: number };
    const out = await callAnalytics('/v1/delivery', req.org!.id, { days, tasks: await loadTasks(req.org!.id) }, req.requestId);
    sendData(res, out.data);
  },
);
