import type { Db } from '../../db/pool.js';
import type { Cursor } from '../../lib/pagination.js';

export const TASK_COLUMNS = `t.id, t.org_id AS "orgId", t.project_id AS "projectId", t.milestone_id AS "milestoneId",
  t.parent_task_id AS "parentTaskId", t.number, o.task_key || '-' || t.number AS key, t.title, t.description, t.status,
  t.priority, t.assignee_id AS "assigneeId", au.name AS "assigneeName", t.due_date AS "dueDate", t.started_at AS "startedAt",
  t.completed_at AS "completedAt", t.created_by AS "createdBy", t.created_at, t.created_at AS "createdAt",
  t.updated_at AS "updatedAt", t.version, p.name AS "projectName"`;

const FROM = `FROM tasks t JOIN organizations o ON o.id = t.org_id JOIN projects p ON p.id = t.project_id
  LEFT JOIN users au ON au.id = t.assignee_id`;

export interface TaskRow {
  id: string;
  orgId: string;
  projectId: string;
  milestoneId: string | null;
  parentTaskId: string | null;
  key: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'in_review' | 'done';
  priority: string;
  assigneeId: string | null;
  dueDate: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdBy: string;
  created_at: Date;
  version: number;
  [key: string]: unknown;
}

export interface TaskFilters {
  projectId?: string;
  assigneeId?: string;
  status?: string;
  parentTaskId?: string;
  overdue?: boolean;
  q?: string;
  limit: number;
  after: Cursor | null;
}

export const tasksRepository = {
  async list(db: Db, orgId: string, f: TaskFilters) {
    const { rows } = await db.query<TaskRow>(
      `SELECT ${TASK_COLUMNS} ${FROM}
       WHERE t.org_id = $1
         AND ($2::uuid IS NULL OR t.project_id = $2)
         AND ($3::uuid IS NULL OR t.assignee_id = $3)
         AND ($4::text IS NULL OR t.status = $4)
         AND ($5::uuid IS NULL OR t.parent_task_id = $5)
         AND (NOT $6::boolean OR (t.status <> 'done' AND t.due_date < current_date))
         AND ($7::text IS NULL OR t.title ILIKE '%' || $7 || '%')
         AND ($8::timestamptz IS NULL OR (t.created_at, t.id) < ($8::timestamptz, $9::uuid))
       ORDER BY t.created_at DESC, t.id DESC LIMIT $10`,
      [
        orgId,
        f.projectId ?? null,
        f.assigneeId ?? null,
        f.status ?? null,
        f.parentTaskId ?? null,
        f.overdue ?? false,
        f.q ?? null,
        f.after?.createdAt ?? null,
        f.after?.id ?? null,
        f.limit + 1,
      ],
    );
    return rows;
  },

  async get(db: Db, orgId: string, id: string, opts: { lock?: boolean } = {}) {
    // FOR UPDATE OF t locks only the task row: concurrent writers to the same task queue up here.
    const { rows } = await db.query<TaskRow>(
      `SELECT ${TASK_COLUMNS} ${FROM} WHERE t.org_id = $1 AND t.id = $2 ${opts.lock ? 'FOR UPDATE OF t' : ''}`,
      [orgId, id],
    );
    return rows[0] ?? null;
  },

  async findByNumber(db: Db, orgId: string, number: number) {
    const { rows } = await db.query<{ id: string }>('SELECT id FROM tasks WHERE org_id = $1 AND number = $2', [orgId, number]);
    return rows[0]?.id ?? null;
  },

  /** Reserves the next per-organization task number. The row lock makes concurrent creates take turns. */
  async nextNumber(db: Db, orgId: string) {
    const { rows } = await db.query<{ n: number }>(
      'UPDATE organizations SET next_task_number = next_task_number + 1 WHERE id = $1 RETURNING next_task_number - 1 AS n',
      [orgId],
    );
    return rows[0]!.n;
  },

  async insert(
    db: Db,
    t: {
      orgId: string;
      projectId: string;
      number: number;
      title: string;
      description: string;
      priority: string;
      assigneeId: string | null;
      dueDate: string | null;
      milestoneId: string | null;
      parentTaskId: string | null;
      createdBy: string;
    },
  ) {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO tasks (org_id, project_id, number, title, description, priority, assignee_id, due_date, milestone_id, parent_task_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        t.orgId,
        t.projectId,
        t.number,
        t.title,
        t.description,
        t.priority,
        t.assigneeId,
        t.dueDate,
        t.milestoneId,
        t.parentTaskId,
        t.createdBy,
      ],
    );
    return rows[0]!.id;
  },

  async update(db: Db, orgId: string, id: string, fields: Record<string, unknown>) {
    const columns: Record<string, string> = {
      title: 'title',
      description: 'description',
      status: 'status',
      priority: 'priority',
      assigneeId: 'assignee_id',
      dueDate: 'due_date',
      milestoneId: 'milestone_id',
      startedAt: 'started_at',
      completedAt: 'completed_at',
    };
    const sets: string[] = [];
    const values: unknown[] = [orgId, id];
    for (const [key, column] of Object.entries(columns)) {
      if (fields[key] !== undefined) {
        values.push(fields[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    await db.query(`UPDATE tasks SET ${sets.join(', ')}, version = version + 1, updated_at = now() WHERE org_id = $1 AND id = $2`, values);
  },

  async delete(db: Db, orgId: string, id: string) {
    await db.query('DELETE FROM tasks WHERE org_id = $1 AND id = $2', [orgId, id]);
  },

  async projectExists(db: Db, orgId: string, projectId: string) {
    const { rows } = await db.query<{ status: string }>('SELECT status FROM projects WHERE org_id = $1 AND id = $2', [orgId, projectId]);
    return rows[0] ?? null;
  },

  async milestoneProject(db: Db, orgId: string, milestoneId: string) {
    const { rows } = await db.query<{ project_id: string }>('SELECT project_id FROM milestones WHERE org_id = $1 AND id = $2', [
      orgId,
      milestoneId,
    ]);
    return rows[0]?.project_id ?? null;
  },

  async isMember(db: Db, orgId: string, userId: string) {
    const { rows } = await db.query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [orgId, userId]);
    return rows.length > 0;
  },

  async counts(db: Db, orgId: string, taskId: string) {
    const { rows } = await db.query<{ subtasks: unknown[]; commentCount: number; attachmentCount: number }>(
      `SELECT
         coalesce((SELECT json_agg(json_build_object('id', s.id, 'title', s.title, 'status', s.status, 'number', s.number) ORDER BY s.number)
                   FROM tasks s WHERE s.parent_task_id = $2 AND s.org_id = $1), '[]') AS subtasks,
         (SELECT count(*)::int FROM comments c WHERE c.task_id = $2 AND c.org_id = $1 AND c.deleted_at IS NULL) AS "commentCount",
         (SELECT count(*)::int FROM attachments a WHERE a.task_id = $2 AND a.org_id = $1) AS "attachmentCount"`,
      [orgId, taskId],
    );
    return rows[0]!;
  },
};
