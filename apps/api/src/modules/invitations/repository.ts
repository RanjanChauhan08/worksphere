import type { Db } from '../../db/pool.js';

export const invitationsRepository = {
  async insert(db: Db, i: { orgId: string; email: string; role: string; tokenHash: string; invitedBy: string }) {
    const { rows } = await db.query(
      `INSERT INTO invitations (org_id, email, role, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')
       RETURNING id, email, role, expires_at AS "expiresAt", created_at AS "createdAt"`,
      [i.orgId, i.email, i.role, i.tokenHash, i.invitedBy],
    );
    return rows[0];
  },

  async listOpen(db: Db, orgId: string) {
    const { rows } = await db.query(
      `SELECT i.id, i.email, i.role, i.expires_at AS "expiresAt", i.created_at AS "createdAt", u.name AS "invitedBy"
       FROM invitations i JOIN users u ON u.id = i.invited_by
       WHERE i.org_id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL ORDER BY i.created_at DESC`,
      [orgId],
    );
    return rows;
  },

  async revoke(db: Db, orgId: string, id: string) {
    const { rowCount } = await db.query(
      `UPDATE invitations SET revoked_at = now() WHERE id = $1 AND org_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
      [id, orgId],
    );
    return (rowCount ?? 0) > 0;
  },

  async lockByTokenHash(db: Db, tokenHash: string) {
    const { rows } = await db.query<{
      id: string;
      org_id: string;
      email: string;
      role: string;
      expires_at: Date;
      accepted_at: Date | null;
      revoked_at: Date | null;
    }>('SELECT id, org_id, email, role, expires_at, accepted_at, revoked_at FROM invitations WHERE token_hash = $1 FOR UPDATE', [
      tokenHash,
    ]);
    return rows[0] ?? null;
  },

  async markAccepted(db: Db, id: string) {
    await db.query('UPDATE invitations SET accepted_at = now() WHERE id = $1', [id]);
  },
};
