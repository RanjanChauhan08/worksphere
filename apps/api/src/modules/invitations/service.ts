import bcrypt from 'bcryptjs';
import type pg from 'pg';
import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import type { OrgContext } from '../../lib/context.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { AppError, conflict, notFound } from '../../lib/errors.js';
import { authRepository } from '../auth/repository.js';
import { authService, type ClientInfo } from '../auth/service.js';
import { invitationsRepository as repo } from './repository.js';
import { sendInvitationEmail } from '../../lib/email.js';

export const invitationsService = {
  /**
   * The raw token is returned once so it can be emailed; only its hash is stored. It is never written to
   * the activity timeline, because that feeds webhooks. The email goes out after commit (MOCK provider).
   */
  async createInTx(
    db: pg.PoolClient,
    ctx: Pick<OrgContext, 'actorId' | 'requestId' | 'ip'>,
    orgId: string,
    input: { email: string; role: string },
  ) {
    const { rows } = await db.query('SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND u.email = $2', [
      orgId,
      input.email,
    ]);
    if (rows.length) throw conflict('ALREADY_MEMBER', 'This person is already a member of the organization.');
    const token = randomToken(32);
    const invitation = await repo.insert(db, {
      orgId,
      email: input.email,
      role: input.role,
      tokenHash: sha256(token),
      invitedBy: ctx.actorId,
    });
    await recordAudit(db, ctx, {
      orgId,
      action: 'invitation.created',
      entityType: 'invitation',
      entityId: invitation.id,
      after: { email: input.email, role: input.role },
    });
    await recordActivity(db, {
      orgId,
      actorId: ctx.actorId,
      type: 'invitation.created',
      payload: { invitationId: invitation.id, email: input.email, role: input.role },
    });
    return { ...invitation, token };
  },

  async create(ctx: OrgContext, input: { email: string; role: string }) {
    const invitation = await withTransaction((db) => this.createInTx(db, ctx, ctx.orgId, input));
    await sendInvitationEmail(ctx.orgId, invitation.email, invitation.token);
    return invitation;
  },

  listOpen: (orgId: string) => repo.listOpen(pool, orgId),

  async revoke(ctx: OrgContext, id: string) {
    await withTransaction(async (db) => {
      if (!(await repo.revoke(db, ctx.orgId, id))) throw notFound('Invitation');
      await recordAudit(db, ctx, { orgId: ctx.orgId, action: 'invitation.revoked', entityType: 'invitation', entityId: id });
    });
  },

  /**
   * Accepts an invitation. New people choose a name and password; existing users must confirm their
   * current password. The invitation row is locked, so it can be used only once.
   */
  async accept(input: { token: string; name?: string; password: string }, client: ClientInfo) {
    const email = await withTransaction(async (db) => {
      const inv = await repo.lockByTokenHash(db, sha256(input.token));
      if (!inv || inv.revoked_at) throw new AppError(404, 'INVITATION_INVALID', 'This invitation link is not valid.');
      if (inv.accepted_at) throw conflict('INVITATION_USED', 'This invitation has already been accepted.');
      if (inv.expires_at.getTime() < Date.now())
        throw new AppError(410, 'INVITATION_EXPIRED', 'This invitation has expired. Ask for a new one.');

      let user = await authRepository.findUserByEmail(db, inv.email);
      if (user) {
        if (!(await bcrypt.compare(input.password, user.password_hash))) {
          throw new AppError(401, 'INVALID_CREDENTIALS', 'You already have an account. Enter its current password to join.');
        }
      } else {
        if (!input.name)
          throw new AppError(400, 'VALIDATION_ERROR', 'Please enter your name.', { fields: { name: ['Name is required.'] } });
        const { rows } = await db.query('INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING *', [
          inv.email,
          input.name,
          await bcrypt.hash(input.password, 10),
        ]);
        user = rows[0];
      }
      await db.query('INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, $3)', [inv.org_id, user!.id, inv.role]);
      await repo.markAccepted(db, inv.id);
      await recordAudit(
        db,
        { actorId: user!.id, requestId: client.requestId },
        { orgId: inv.org_id, action: 'invitation.accepted', entityType: 'invitation', entityId: inv.id, after: { role: inv.role } },
      );
      await recordActivity(db, {
        orgId: inv.org_id,
        actorId: user!.id,
        type: 'member.joined',
        payload: { userId: user!.id, role: inv.role },
      });
      return inv.email;
    });
    return authService.login(email, input.password, client);
  },
};
