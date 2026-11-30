import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordAudit, type AuditContext } from '../../lib/audit.js';
import type { OrgContext } from '../../lib/context.js';
import { conflict, notFound } from '../../lib/errors.js';
import { decodeCursor, paginate } from '../../lib/pagination.js';
import type { OrgRole } from '../../lib/permissions.js';
import { invitationsService } from '../invitations/service.js';
import { sendInvitationEmail } from '../../lib/email.js';
import { organizationsRepository as repo } from './repository.js';

export const organizationsService = {
  async list(limit: number, cursor?: string) {
    return paginate(await repo.list(pool, limit, decodeCursor(cursor)), limit);
  },

  /** Creates the tenant and invites its first owner in one transaction. */
  async create(ctx: AuditContext, input: { name: string; slug: string; taskKey: string; ownerEmail: string }) {
    const result = await withTransaction(async (db) => {
      const org = await repo.insert(db, input);
      const invitation = await invitationsService.createInTx(db, { ...ctx, actorId: ctx.actorId! }, org.id, {
        email: input.ownerEmail,
        role: 'org_owner',
      });
      await recordAudit(db, ctx, {
        orgId: org.id,
        action: 'organization.created',
        entityType: 'organization',
        entityId: org.id,
        after: org,
      });
      return { organization: org, ownerInvitation: invitation };
    });
    await sendInvitationEmail(result.organization.id, input.ownerEmail, result.ownerInvitation.token);
    return result;
  },

  async get(orgId: string) {
    const org = await repo.get(pool, orgId);
    if (!org) throw notFound('Organization');
    return org;
  },

  members: (orgId: string) => repo.members(pool, orgId),

  /** An organization must always keep at least one owner. */
  async changeRole(ctx: OrgContext, userId: string, role: OrgRole) {
    return withTransaction(async (db) => {
      const owners = await repo.lockOwners(db, ctx.orgId);
      const current = await repo.getMembership(db, ctx.orgId, userId);
      if (!current) throw notFound('Member');
      if (current.role === 'org_owner' && role !== 'org_owner' && owners.length <= 1) {
        throw conflict('LAST_OWNER', 'The organization must keep at least one owner.');
      }
      await repo.updateRole(db, ctx.orgId, userId, role);
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'member.role_changed',
        entityType: 'membership',
        entityId: userId,
        before: { role: current.role },
        after: { role },
      });
      return { userId, role };
    });
  },

  async removeMember(ctx: OrgContext, userId: string) {
    await withTransaction(async (db) => {
      const owners = await repo.lockOwners(db, ctx.orgId);
      const current = await repo.getMembership(db, ctx.orgId, userId);
      if (!current) throw notFound('Member');
      if (current.role === 'org_owner' && owners.length <= 1)
        throw conflict('LAST_OWNER', 'The organization must keep at least one owner.');
      await repo.removeMember(db, ctx.orgId, userId);
      await recordAudit(db, ctx, {
        orgId: ctx.orgId,
        action: 'member.removed',
        entityType: 'membership',
        entityId: userId,
        before: current,
      });
    });
  },
};
