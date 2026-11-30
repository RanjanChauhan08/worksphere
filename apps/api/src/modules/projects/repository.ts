import type { Db } from '../../db/pool.js';
import type { Cursor } from '../../lib/pagination.js';

const COLUMNS = `p.id, p.org_id AS "orgId", p.team_id AS "teamId", p.name, p.description, p.status, p.priority,
  p.due_date AS "dueDate", p.created_by AS "createdBy", p.created_at, p.created_at AS "createdAt", p.updated_at AS "updatedAt", p.version`;

export interface ProjectRow {
  id: string;
  orgId: string;
  name: string;
  status: string;
  version: number;
  created_at: Date;
  [key: string]: unknown;
}

export const projectsRepository = {
  async list(db: Db, orgId: string, f: { status?: string; q?: string; limit: number; after: Cursor | null }) {
    // One query with aggregated counts instead of one count query per project (no N+1).
    const { rows } = await db.query<ProjectRow>(
      `SELECT ${COLUMNS},
              count(t.id)::int AS "taskCount",
              count(t.id) FILTER (WHERE t.status = 'done')::int AS "doneCount"
       FROM projects p LEFT JOIN tasks t ON t.project_id = p.id AND t.org_id = p.org_id AND t.parent_task_id IS NULL
       WHERE p.org_id = $1
         AND ($2::text IS NULL OR p.status = $2)
         AND ($3::text IS NULL OR p.name ILIKE '%' || $3 || '%')
         AND ($4::timestamptz IS NULL OR (p.created_at, p.id) < ($4::timestamptz, $5::uuid))
       GROUP BY p.id
       ORDER BY p.created_at DESC, p.id DESC LIMIT $6`,
      [orgId, f.status ?? null, f.q ?? null, f.after?.createdAt ?? null, f.after?.id ?? null, f.limit + 1],
    );
    return rows;
  },

  async get(db: Db, orgId: string, id: string) {
    const { rows } = await db.query<ProjectRow>(`SELECT ${COLUMNS} FROM projects p WHERE p.org_id = $1 AND p.id = $2`, [orgId, id]);
    return rows[0] ?? null;
  },

  async insert(
    db: Db,
    orgId: string,
    createdBy: string,
    p: { name: string; description: string; priority: string; dueDate: string | null; teamId?: string | null },
  ) {
    const { rows } = await db.query<ProjectRow>(
      `INSERT INTO projects AS p (org_id, name, description, priority, due_date, team_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNS}`,
      [orgId, p.name, p.description, p.priority, p.dueDate, p.teamId ?? null, createdBy],
    );
    return rows[0]!;
  },

  /** Optimistic concurrency: updates only if the version is unchanged since the caller read it. */
  async update(db: Db, orgId: string, id: string, version: number, changes: Record<string, unknown>) {
    const map: Record<string, string> = {
      name: 'name',
      description: 'description',
      priority: 'priority',
      status: 'status',
      dueDate: 'due_date',
    };
    const sets: string[] = [];
    const values: unknown[] = [orgId, id, version];
    for (const [key, column] of Object.entries(map)) {
      if (changes[key] !== undefined) {
        values.push(changes[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    const { rows } = await db.query<ProjectRow>(
      `UPDATE projects AS p SET ${sets.join(', ')}, version = p.version + 1, updated_at = now()
       WHERE p.org_id = $1 AND p.id = $2 AND p.version = $3 RETURNING ${COLUMNS}`,
      values,
    );
    return rows[0] ?? null;
  },
};
