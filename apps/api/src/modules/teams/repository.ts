import type { Db } from '../../db/pool.js';

export const teamsRepository = {
  async list(db: Db, orgId: string) {
    const { rows } = await db.query(
      `SELECT t.id, t.name, t.created_at AS "createdAt",
              coalesce(json_agg(json_build_object('userId', u.id, 'name', u.name) ORDER BY u.name) FILTER (WHERE u.id IS NOT NULL), '[]') AS members
       FROM teams t LEFT JOIN team_members tm ON tm.team_id = t.id LEFT JOIN users u ON u.id = tm.user_id
       WHERE t.org_id = $1 GROUP BY t.id ORDER BY t.name`,
      [orgId],
    );
    return rows;
  },
  async insert(db: Db, orgId: string, name: string) {
    const { rows } = await db.query(`INSERT INTO teams (org_id, name) VALUES ($1, $2) RETURNING id, name, created_at AS "createdAt"`, [
      orgId,
      name,
    ]);
    return rows[0];
  },
  async addMember(db: Db, orgId: string, teamId: string, userId: string) {
    await db.query('INSERT INTO team_members (team_id, org_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [
      teamId,
      orgId,
      userId,
    ]);
  },
  async removeMember(db: Db, orgId: string, teamId: string, userId: string) {
    const { rowCount } = await db.query('DELETE FROM team_members WHERE team_id = $1 AND org_id = $2 AND user_id = $3', [
      teamId,
      orgId,
      userId,
    ]);
    return (rowCount ?? 0) > 0;
  },
  async exists(db: Db, orgId: string, teamId: string) {
    const { rows } = await db.query('SELECT 1 FROM teams WHERE id = $1 AND org_id = $2', [teamId, orgId]);
    return rows.length > 0;
  },
};
