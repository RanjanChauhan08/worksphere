import type { Db } from '../../db/pool.js';
import type { MembershipClaim } from './tokens.js';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  is_platform_admin: boolean;
  disabled_at: Date | null;
}

export const authRepository = {
  async findUserByEmail(db: Db, email: string) {
    const { rows } = await db.query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
    return rows[0] ?? null;
  },

  async findUserById(db: Db, id: string) {
    const { rows } = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] ?? null;
  },

  async memberships(db: Db, userId: string): Promise<MembershipClaim[]> {
    const { rows } = await db.query<MembershipClaim>(
      `SELECT m.org_id AS "orgId", o.name AS "orgName", m.role FROM memberships m
       JOIN organizations o ON o.id = m.org_id WHERE m.user_id = $1 ORDER BY m.created_at`,
      [userId],
    );
    return rows;
  },

  async createSession(db: Db, userId: string, userAgent: string | null, ip: string | null) {
    const { rows } = await db.query<{ id: string }>('INSERT INTO sessions (user_id, user_agent, ip) VALUES ($1, $2, $3) RETURNING id', [
      userId,
      userAgent?.slice(0, 300) ?? null,
      ip,
    ]);
    return rows[0]!.id;
  },

  async insertRefreshToken(db: Db, sessionId: string, tokenHash: string, ttlDays: number) {
    await db.query(`INSERT INTO refresh_tokens (session_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [
      sessionId,
      tokenHash,
      ttlDays,
    ]);
  },

  /** Locks the token row so two concurrent refreshes with the same token are handled one after the other. */
  async lockRefreshToken(db: Db, tokenHash: string) {
    const { rows } = await db.query<{
      id: string;
      session_id: string;
      user_id: string;
      expires_at: Date;
      rotated_at: Date | null;
      session_revoked_at: Date | null;
    }>(
      `SELECT rt.id, rt.session_id, s.user_id, rt.expires_at, rt.rotated_at, s.revoked_at AS session_revoked_at
       FROM refresh_tokens rt JOIN sessions s ON s.id = rt.session_id
       WHERE rt.token_hash = $1 FOR UPDATE OF rt`,
      [tokenHash],
    );
    return rows[0] ?? null;
  },

  async markRotated(db: Db, tokenId: string) {
    await db.query('UPDATE refresh_tokens SET rotated_at = now() WHERE id = $1', [tokenId]);
  },

  async revokeSession(db: Db, sessionId: string, reason: string) {
    await db.query('UPDATE sessions SET revoked_at = now(), revoke_reason = $2 WHERE id = $1 AND revoked_at IS NULL', [sessionId, reason]);
  },

  async revokeAllSessions(db: Db, userId: string, reason: string) {
    const { rowCount } = await db.query(
      'UPDATE sessions SET revoked_at = now(), revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL',
      [userId, reason],
    );
    return rowCount ?? 0;
  },
};
