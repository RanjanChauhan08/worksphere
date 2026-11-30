import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordAudit, type AuditContext } from '../../lib/audit.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { AppError, unauthenticated } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { authRepository as repo, type UserRow } from './repository.js';
import { signAccessToken } from './tokens.js';

// A real bcrypt hash used when the email is unknown, so both failure cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
/** Two refreshes of the same token inside this window are treated as a benign race, not theft. */
export const REFRESH_RACE_GRACE_SECONDS = 30;

export interface ClientInfo {
  userAgent: string | null;
  ip: string | null;
  requestId: string;
}

async function issueTokens(db: Parameters<typeof repo.createSession>[0], user: UserRow, sessionId: string) {
  const refreshToken = randomToken(48);
  await repo.insertRefreshToken(db, sessionId, sha256(refreshToken), env.REFRESH_TOKEN_TTL_DAYS);
  const memberships = await repo.memberships(db, user.id);
  const accessToken = await signAccessToken({
    userId: user.id,
    sessionId,
    email: user.email,
    name: user.name,
    isPlatformAdmin: user.is_platform_admin,
    memberships,
  });
  return {
    accessToken,
    refreshToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    user: { id: user.id, email: user.email, name: user.name, isPlatformAdmin: user.is_platform_admin, memberships },
  };
}

export const authService = {
  async login(email: string, password: string, client: ClientInfo) {
    const user = await repo.findUserByEmail(pool, email);
    const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok || user.disabled_at) {
      logger.info({ requestId: client.requestId, event: 'login_failed' }, 'login failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    return withTransaction(async (db) => {
      const sessionId = await repo.createSession(db, user.id, client.userAgent, client.ip);
      const ctx: AuditContext = { actorId: user.id, requestId: client.requestId, ip: client.ip ?? undefined };
      await recordAudit(db, ctx, { orgId: null, action: 'auth.login', entityType: 'session', entityId: sessionId });
      return issueTokens(db, user, sessionId);
    });
  },

  /**
   * Refresh-token rotation. Every refresh token works once. Presenting an already-used token after the
   * grace window means it was probably stolen, so the whole session is revoked.
   */
  async refresh(refreshToken: string, client: ClientInfo) {
    const outcome = await withTransaction(async (db) => {
      const row = await repo.lockRefreshToken(db, sha256(refreshToken));
      if (!row) return { error: unauthenticated('Please sign in again.', 'REFRESH_INVALID') };
      if (row.session_revoked_at) return { error: unauthenticated('Your session has ended. Please sign in again.', 'SESSION_REVOKED') };
      if (row.expires_at.getTime() < Date.now())
        return { error: unauthenticated('Your session has expired. Please sign in again.', 'REFRESH_EXPIRED') };

      if (row.rotated_at) {
        const ageSeconds = (Date.now() - row.rotated_at.getTime()) / 1000;
        if (ageSeconds <= REFRESH_RACE_GRACE_SECONDS) {
          return { error: new AppError(409, 'REFRESH_ALREADY_ROTATED', 'This session was just refreshed by another request.') };
        }
        await repo.revokeSession(db, row.session_id, 'refresh_token_reuse');
        await recordAudit(
          db,
          { actorId: row.user_id, requestId: client.requestId, ip: client.ip ?? undefined },
          {
            orgId: null,
            action: 'auth.refresh_token_reuse_detected',
            entityType: 'session',
            entityId: row.session_id,
          },
        );
        logger.warn({ requestId: client.requestId, sessionId: row.session_id }, 'refresh token reuse detected; session revoked');
        return { error: unauthenticated('Your session has ended. Please sign in again.', 'TOKEN_REUSED') };
      }

      const user = await repo.findUserById(db, row.user_id);
      if (!user || user.disabled_at) return { error: unauthenticated('Please sign in again.', 'REFRESH_INVALID') };
      await repo.markRotated(db, row.id);
      return { tokens: await issueTokens(db, user, row.session_id) };
    });
    // Thrown after commit, so a revocation is saved even though the request fails.
    if ('error' in outcome) throw outcome.error;
    return outcome.tokens;
  },

  async logout(opts: { sessionId?: string; refreshToken?: string; userId?: string }, client: ClientInfo) {
    await withTransaction(async (db) => {
      let sessionId = opts.sessionId;
      let userId = opts.userId ?? null;
      if (!sessionId && opts.refreshToken) {
        const row = await repo.lockRefreshToken(db, sha256(opts.refreshToken));
        sessionId = row?.session_id;
        userId = row?.user_id ?? null;
      }
      if (!sessionId) return; // logging out twice is not an error
      await repo.revokeSession(db, sessionId, 'logout');
      await recordAudit(
        db,
        { actorId: userId, requestId: client.requestId, ip: client.ip ?? undefined },
        {
          orgId: null,
          action: 'auth.logout',
          entityType: 'session',
          entityId: sessionId,
        },
      );
    });
  },

  async logoutAll(userId: string, client: ClientInfo) {
    return withTransaction(async (db) => {
      const count = await repo.revokeAllSessions(db, userId, 'logout_all');
      await recordAudit(
        db,
        { actorId: userId, requestId: client.requestId, ip: client.ip ?? undefined },
        {
          orgId: null,
          action: 'auth.logout_all',
          entityType: 'user',
          entityId: userId,
          after: { revokedSessions: count },
        },
      );
      return count;
    });
  },

  async me(userId: string) {
    const user = await repo.findUserById(pool, userId);
    if (!user) throw unauthenticated();
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      isPlatformAdmin: user.is_platform_admin,
      memberships: await repo.memberships(pool, user.id),
    };
  },
};
