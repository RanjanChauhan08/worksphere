import { Router, type Request, type Response } from 'express';
import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordAudit } from '../../lib/audit.js';
import { orgContext } from '../../lib/context.js';
import { AppError, notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { orgParams } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { createRuleSchema, ruleParams, updateRuleSchema, type RuleAction } from './schemas.js';

const COLS = `id, name, trigger, conditions, actions, enabled, created_by AS "createdBy", created_at AS "createdAt"`;

export const workflowRoutes = Router({ mergeParams: true });

workflowRoutes.get(
  '/workflow-rules',
  validate({ params: orgParams }),
  requireOrg('workflows:manage'),
  async (req: Request, res: Response) => {
    const { rows } = await pool.query(`SELECT ${COLS} FROM workflow_rules WHERE org_id = $1 ORDER BY created_at`, [req.org!.id]);
    sendData(res, rows);
  },
);

workflowRoutes.post(
  '/workflow-rules',
  validate({ params: orgParams, body: createRuleSchema }),
  requireOrg('workflows:manage'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const body = req.valid.body as { name: string; trigger: string; conditions: object; actions: RuleAction[]; enabled: boolean };
    const rule = await withTransaction(async (db) => {
      // Users named in actions must belong to this organization.
      const userIds = body.actions.flatMap((a) => ('userId' in a ? [a.userId] : []));
      if (userIds.length) {
        const { rows } = await db.query<{ n: number }>(
          'SELECT count(DISTINCT user_id)::int AS n FROM memberships WHERE org_id = $1 AND user_id = ANY($2)',
          [ctx.orgId, userIds],
        );
        if (rows[0]!.n !== new Set(userIds).size)
          throw new AppError(422, 'INVALID_ASSIGNEE', 'Every user in a rule must be a member of this organization.');
      }
      const { rows } = await db.query(
        `INSERT INTO workflow_rules (org_id, name, trigger, conditions, actions, enabled, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLS}`,
        [ctx.orgId, body.name, body.trigger, JSON.stringify(body.conditions), JSON.stringify(body.actions), body.enabled, ctx.actorId],
      );
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'workflow_rule.created',
        entityType: 'workflow_rule',
        entityId: rows[0].id,
        after: rows[0],
      });
      return rows[0];
    });
    sendData(res, rule, 201);
  },
);

workflowRoutes.patch(
  '/workflow-rules/:ruleId',
  validate({ params: ruleParams, body: updateRuleSchema }),
  requireOrg('workflows:manage'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const { ruleId } = req.valid.params as { ruleId: string };
    const { enabled } = req.valid.body as { enabled: boolean };
    const rule = await withTransaction(async (db) => {
      const { rows } = await db.query(`UPDATE workflow_rules SET enabled = $3 WHERE org_id = $1 AND id = $2 RETURNING ${COLS}`, [
        ctx.orgId,
        ruleId,
        enabled,
      ]);
      if (!rows[0]) throw notFound('Workflow rule');
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: enabled ? 'workflow_rule.enabled' : 'workflow_rule.disabled',
        entityType: 'workflow_rule',
        entityId: ruleId,
      });
      return rows[0];
    });
    sendData(res, rule);
  },
);

workflowRoutes.delete(
  '/workflow-rules/:ruleId',
  validate({ params: ruleParams }),
  requireOrg('workflows:manage'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const { ruleId } = req.valid.params as { ruleId: string };
    await withTransaction(async (db) => {
      const { rowCount } = await db.query('DELETE FROM workflow_rules WHERE org_id = $1 AND id = $2', [ctx.orgId, ruleId]);
      if (!rowCount) throw notFound('Workflow rule');
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'workflow_rule.deleted', entityType: 'workflow_rule', entityId: ruleId });
    });
    res.status(204).end();
  },
);
