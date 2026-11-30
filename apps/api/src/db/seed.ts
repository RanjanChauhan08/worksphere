/**
 * Synthetic demo data only. Run: npm run seed (after npm run migrate). Safe to run twice.
 * Every demo account uses the password Password123!
 */
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { withTransaction } from './tx.js';

export const DEMO_PASSWORD = 'Password123!';

export async function seed() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  await withTransaction(async (db) => {
    const users = [
      ['admin@worksphere.test', 'Ada Admin', true],
      ['owner@acme.test', 'Omar Owner', false],
      ['pm@acme.test', 'Priya Manager', false],
      ['member@acme.test', 'Max Member', false],
      ['auditor@acme.test', 'Aria Auditor', false],
      ['owner@globex.test', 'Gina Globex', false],
    ] as const;
    const ids: Record<string, string> = {};
    for (const [email, name, admin] of users) {
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash, is_platform_admin) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [email, name, hash, admin],
      );
      ids[email] = rows[0]!.id;
    }
    const org = async (name: string, slug: string, key: string) =>
      (
        await db.query<{ id: string }>(
          `INSERT INTO organizations (name, slug, task_key) VALUES ($1, $2, $3)
           ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
          [name, slug, key],
        )
      ).rows[0]!.id;
    const acme = await org('Acme Corp', 'acme', 'ACME');
    const globex = await org('Globex Inc', 'globex', 'GLX');
    const member = (orgId: string, email: string, role: string) =>
      db.query(
        `INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [orgId, ids[email], role],
      );
    await member(acme, 'owner@acme.test', 'org_owner');
    await member(acme, 'pm@acme.test', 'project_manager');
    await member(acme, 'member@acme.test', 'member');
    await member(acme, 'auditor@acme.test', 'auditor');
    await member(globex, 'owner@globex.test', 'org_owner');

    const { rows: existing } = await db.query('SELECT 1 FROM projects WHERE org_id = $1 LIMIT 1', [acme]);
    if (existing.length) return;

    const { rows: team } = await db.query<{ id: string }>(`INSERT INTO teams (org_id, name) VALUES ($1, 'Platform') RETURNING id`, [acme]);
    await db.query(`INSERT INTO team_members (team_id, org_id, user_id) VALUES ($1, $2, $3), ($1, $2, $4)`, [
      team[0]!.id,
      acme,
      ids['pm@acme.test'],
      ids['member@acme.test'],
    ]);
    const { rows: proj } = await db.query<{ id: string }>(
      `INSERT INTO projects (org_id, team_id, name, description, priority, due_date, created_by)
       VALUES ($1, $2, 'Website relaunch', 'Rebuild the marketing site.', 'high', current_date + 30, $3) RETURNING id`,
      [acme, team[0]!.id, ids['pm@acme.test']],
    );
    const projectId = proj[0]!.id;
    const { rows: ms } = await db.query<{ id: string }>(
      `INSERT INTO milestones (org_id, project_id, name, due_date) VALUES ($1, $2, 'Beta launch', current_date + 14) RETURNING id`,
      [acme, projectId],
    );
    const tasks: [string, string, string | null, string, number][] = [
      ['Design new home page', 'done', 'member@acme.test', 'high', -10],
      ['Write launch copy', 'in_progress', 'member@acme.test', 'medium', 5],
      ['Set up analytics tracking', 'todo', 'pm@acme.test', 'low', -2],
      ['Accessibility review', 'in_review', 'member@acme.test', 'high', 7],
      ['Plan launch announcement', 'todo', null, 'medium', 20],
    ];
    let n = 1;
    for (const [title, status, assignee, priority, dueOffset] of tasks) {
      await db.query(
        `INSERT INTO tasks (org_id, project_id, milestone_id, number, title, status, priority, assignee_id, due_date,
                            started_at, completed_at, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, current_date + $9::int,
                 CASE WHEN $6 <> 'todo' THEN now() - interval '6 days' END,
                 CASE WHEN $6 = 'done' THEN now() - interval '1 day' END,
                 $10, now() - interval '8 days')`,
        [acme, projectId, ms[0]!.id, n++, title, status, priority, assignee ? ids[assignee] : null, dueOffset, ids['pm@acme.test']],
      );
    }
    await db.query('UPDATE organizations SET next_task_number = $2 WHERE id = $1', [acme, n]);
    // A short, already-dispatched history so timelines are not empty (no notifications are sent for it).
    await db.query(
      `INSERT INTO activity_events (org_id, project_id, task_id, actor_id, type, payload, created_at, dispatched_at)
       SELECT $1::uuid, $2::uuid, NULL::uuid, $3::uuid, 'project.created', jsonb_build_object('name', 'Website relaunch'), now() - interval '9 days', now()
       UNION ALL
       SELECT t.org_id, t.project_id, t.id, $3::uuid, 'task.created',
              jsonb_build_object('key', 'ACME-' || t.number, 'title', t.title), t.created_at, now()
       FROM tasks t WHERE t.org_id = $1
       UNION ALL
       SELECT t.org_id, t.project_id, t.id, t.assignee_id, 'task.status_changed',
              jsonb_build_object('key', 'ACME-' || t.number, 'title', t.title, 'from', 'todo', 'to', t.status), now() - interval '2 days', now()
       FROM tasks t WHERE t.org_id = $1 AND t.status <> 'todo' AND t.assignee_id IS NOT NULL`,
      [acme, projectId, ids['pm@acme.test']],
    );
    await db.query(
      `INSERT INTO projects (org_id, name, description, created_by) VALUES ($1, 'Globex secret plan', 'Only Globex can see this.', $2)`,
      [globex, ids['owner@globex.test']],
    );
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed()
    .then(() => console.log('seed complete'))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
