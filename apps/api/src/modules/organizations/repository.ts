import type { Db } from '../../db/pool.js';
import type { OrgRole } from '../../lib/permissions.js';

export const organizationsRepository = {
  async list(db: Db, limit: number, after: { createdAt: string; id: string } | null) {
    const { rows } = await db.query(
      `SELECT o.id, o.name, o.slug, o.task_key AS "taskKey", o.created_at,
              (SELECT count(*)::int FROM memberships m WHERE m.org_id = o.id) AS "memberCount",
              (SELECT count(*)::int FROM projects p WHERE p.org_id = o.id) AS "projectCount"
       FROM organizations o
       WHERE ($1::timestamptz IS NULL OR (o.created_at, o.id) < ($1::timestamptz, $2::uuid))
       ORDER BY o.created_at DESC, o.id DESC LIMIT $3`,
      [after?.createdAt ?? null, after?.id ?? null, limit + 1],
    );
    return rows;
  },

  async insert(db: Db, o: { name: string; slug: string; taskKey: string }) {
    const { rows } = await db.query(
      `INSERT INTO organizations (name, slug, task_key) VALUES ($1, $2, $3)
       RETURNING id, name, slug, task_key AS "taskKey", created_at AS "createdAt"`,
      [o.name, o.slug, o.taskKey],
    );
    return rows[0];
  },

  async get(db: Db, orgId: string) {
    const { rows } = await db.query(
      `SELECT id, name, slug, task_key AS "taskKey", created_at AS "createdAt" FROM organizations WHERE id = $1`,
      [orgId],
    );
    return rows[0] ?? null;
  },

  async members(db: Db, orgId: string) {
    const { rows } = await db.query(
      `SELECT u.id AS "userId", u.name, u.email, m.role, m.created_at AS "joinedAt"
       FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 ORDER BY u.name`,
      [orgId],
    );
    return rows;
  },

  /** Locks the org's owner memberships so two owners cannot demote each other at the same time. */
  async lockOwners(db: Db, orgId: string) {
    const { rows } = await db.query<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE org_id = $1 AND role = 'org_owner' FOR UPDATE`,
      [orgId],
    );
    return rows.map((r) => r.user_id);
  },

  async getMembership(db: Db, orgId: string, userId: string) {
    const { rows } = await db.query<{ role: OrgRole }>('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2 FOR UPDATE', [
      orgId,
      userId,
    ]);
    return rows[0] ?? null;
  },

  async updateRole(db: Db, orgId: string, userId: string, role: OrgRole) {
    await db.query('UPDATE memberships SET role = $3 WHERE org_id = $1 AND user_id = $2', [orgId, userId, role]);
  },

  async removeMember(db: Db, orgId: string, userId: string) {
    await db.query('DELETE FROM memberships WHERE org_id = $1 AND user_id = $2', [orgId, userId]);
  },
};
