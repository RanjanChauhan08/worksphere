import { describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool.js';
import { api, AUDITOR, bearer, MEMBER, orgId, OWNER, PM, projectId, unique, userId } from '../helpers.js';

async function setup() {
  const acme = await orgId('acme');
  const project = await projectId(acme);
  return { acme, project, base: `/api/v1/orgs/${acme}` };
}

async function createTask(who: string, body: Record<string, unknown> = {}) {
  const { base, project } = await setup();
  const res = await api()
    .post(`${base}/projects/${project}/tasks`)
    .set(await bearer(who))
    .send({ title: unique('Task'), ...body });
  expect(res.status).toBe(201);
  return res.body.data;
}

describe('creating tasks', () => {
  it('gives each task the next per-organization key and records activity', async () => {
    const a = await createTask(PM);
    const b = await createTask(PM);
    expect(b.number).toBe(a.number + 1);
    expect(a.key).toBe(`ACME-${a.number}`);
    const { rows } = await pool.query(`SELECT type FROM activity_events WHERE task_id = $1`, [a.id]);
    expect(rows.map((r) => r.type)).toContain('task.created');
  });

  it('never hands out the same number to concurrent creates', async () => {
    const tasks = await Promise.all(Array.from({ length: 8 }, () => createTask(PM)));
    const numbers = tasks.map((t) => t.number);
    expect(new Set(numbers).size).toBe(8);
  });

  it('lets a member create a task for themselves but not assign it to others', async () => {
    const { base, project } = await setup();
    const me = await userId(MEMBER);
    expect((await createTask(MEMBER, { assigneeId: me })).assigneeId).toBe(me);
    const res = await api()
      .post(`${base}/projects/${project}/tasks`)
      .set(await bearer(MEMBER))
      .send({ title: 'For the PM', assigneeId: await userId(PM) });
    expect(res.status).toBe(403);
  });

  it('auditors are read-only', async () => {
    const { base, project } = await setup();
    expect(
      (
        await api()
          .post(`${base}/projects/${project}/tasks`)
          .set(await bearer(AUDITOR))
          .send({ title: 'Nope' })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .get(`${base}/tasks`)
          .set(await bearer(AUDITOR))
      ).status,
    ).toBe(200);
  });

  it('rejects an assignee from outside the organization', async () => {
    const { base, project } = await setup();
    const res = await api()
      .post(`${base}/projects/${project}/tasks`)
      .set(await bearer(PM))
      .send({ title: 'Outsider', assigneeId: await userId('owner@globex.test') });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_ASSIGNEE');
  });

  it('supports one level of subtasks', async () => {
    const { base } = await setup();
    const parent = await createTask(PM);
    const child = await createTask(PM, { parentTaskId: parent.id });
    const grandchild = await api()
      .post(`${base}/projects/${parent.projectId}/tasks`)
      .set(await bearer(PM))
      .send({ title: 'Too deep', parentTaskId: child.id });
    expect(grandchild.status).toBe(422);
    const detail = await api()
      .get(`${base}/tasks/${parent.id}`)
      .set(await bearer(MEMBER));
    expect(detail.body.data.subtasks).toHaveLength(1);
  });
});

describe('updating tasks', () => {
  it('follows the status state machine and sets completion time', async () => {
    const { base } = await setup();
    const t = await createTask(PM);
    const done = await api()
      .patch(`${base}/tasks/${t.id}`)
      .set(await bearer(PM))
      .send({ version: 1, status: 'done' });
    expect(done.status).toBe(200);
    expect(done.body.data.completedAt).not.toBeNull();
    expect(done.headers.etag).toBe('"2"');
    const bad = await api()
      .patch(`${base}/tasks/${t.id}`)
      .set(await bearer(PM))
      .send({ version: 2, status: 'todo' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('CAPSTONE: two people saving the same version at the same time cannot silently overwrite each other', async () => {
    const { base } = await setup();
    const t = await createTask(PM);
    const [a, b] = await Promise.all([
      api()
        .patch(`${base}/tasks/${t.id}`)
        .set(await bearer(PM))
        .send({ version: 1, title: 'Title from Priya' }),
      api()
        .patch(`${base}/tasks/${t.id}`)
        .set(await bearer(OWNER))
        .send({ version: 1, title: 'Title from Omar' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    const winner = a.status === 200 ? a : b;
    expect(loser.body.error.code).toBe('VERSION_CONFLICT');
    expect(loser.body.error.details.current.title).toBe(winner.body.data.title);
    // The history keeps exactly one change.
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM activity_events WHERE task_id = $1 AND type = 'task.updated'`, [
      t.id,
    ]);
    expect(rows[0].n).toBe(1);
  });

  it('members may edit only their own tasks', async () => {
    const { base } = await setup();
    const pmTask = await createTask(PM);
    const res = await api()
      .patch(`${base}/tasks/${pmTask.id}`)
      .set(await bearer(MEMBER))
      .send({ version: 1, title: 'Hijack' });
    expect(res.status).toBe(403);
    const mine = await createTask(MEMBER);
    expect(
      (
        await api()
          .patch(`${base}/tasks/${mine.id}`)
          .set(await bearer(MEMBER))
          .send({ version: 1, status: 'in_progress' })
      ).status,
    ).toBe(200);
  });

  it('requires a version and checks If-Match agrees with it', async () => {
    const { base } = await setup();
    const t = await createTask(PM);
    expect(
      (
        await api()
          .patch(`${base}/tasks/${t.id}`)
          .set(await bearer(PM))
          .send({ title: 'No version' })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .patch(`${base}/tasks/${t.id}`)
          .set(await bearer(PM))
          .set('If-Match', '"7"')
          .send({ version: 1, title: 'Mismatch' })
      ).status,
    ).toBe(400);
  });

  it('returns 404 for a task that does not exist', async () => {
    const { base } = await setup();
    const res = await api()
      .patch(`${base}/tasks/00000000-0000-4000-8000-000000000000`)
      .set(await bearer(PM))
      .send({ version: 1, title: 'Ghost' });
    expect(res.status).toBe(404);
  });
});

describe('listing and deleting tasks', () => {
  it('filters by assignee "me" and by overdue', async () => {
    const { base } = await setup();
    const mine = await api()
      .get(`${base}/tasks?assigneeId=me`)
      .set(await bearer(MEMBER));
    const me = await userId(MEMBER);
    expect(mine.body.data.length).toBeGreaterThan(0);
    expect(mine.body.data.every((t: { assigneeId: string }) => t.assigneeId === me)).toBe(true);
    const overdue = await api()
      .get(`${base}/tasks?overdue=true`)
      .set(await bearer(PM));
    expect(overdue.body.data.map((t: { title: string }) => t.title)).toContain('Set up analytics tracking');
  });

  it('only owners and managers can delete, and deletion is audited', async () => {
    const { base } = await setup();
    const t = await createTask(PM);
    expect(
      (
        await api()
          .delete(`${base}/tasks/${t.id}`)
          .set(await bearer(MEMBER))
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .delete(`${base}/tasks/${t.id}`)
          .set(await bearer(PM))
      ).status,
    ).toBe(204);
    const audit = await api()
      .get(`${base}/audit?action=task.deleted`)
      .set(await bearer(AUDITOR));
    expect(audit.body.data.some((a: { entityId: string }) => a.entityId === t.id)).toBe(true);
  });
});
