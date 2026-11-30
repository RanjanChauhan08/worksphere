import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordAudit } from '../../lib/audit.js';
import type { OrgContext } from '../../lib/context.js';
import { notFound } from '../../lib/errors.js';
import { teamsRepository as repo } from './repository.js';

export const teamsService = {
  list: (orgId: string) => repo.list(pool, orgId),

  create: (ctx: OrgContext, name: string) =>
    withTransaction(async (db) => {
      const team = await repo.insert(db, ctx.orgId, name);
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'team.created', entityType: 'team', entityId: team.id, after: team });
      return team;
    }),

  /** The composite foreign key rejects users who are not members of this organization. */
  addMember: (ctx: OrgContext, teamId: string, userId: string) =>
    withTransaction(async (db) => {
      if (!(await repo.exists(db, ctx.orgId, teamId))) throw notFound('Team');
      await repo.addMember(db, ctx.orgId, teamId, userId);
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'team.member_added',
        entityType: 'team',
        entityId: teamId,
        after: { userId },
      });
    }),

  removeMember: (ctx: OrgContext, teamId: string, userId: string) =>
    withTransaction(async (db) => {
      if (!(await repo.removeMember(db, ctx.orgId, teamId, userId))) throw notFound('Team member');
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'team.member_removed',
        entityType: 'team',
        entityId: teamId,
        before: { userId },
      });
    }),
};
