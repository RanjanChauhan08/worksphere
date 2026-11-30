import { describe, expect, it } from 'vitest';
import { api, bearer, GLOBEX_OWNER, MEMBER, orgId, OWNER, PM, projectId } from '../helpers.js';
import { pool } from '../../src/db/pool.js';

async function aTask() {
  const acme = await orgId('acme');
  const project = await projectId(acme);
  const base = `/api/v1/orgs/${acme}`;
  const task = (
    await api()
      .post(`${base}/projects/${project}/tasks`)
      .set(await bearer(PM))
      .send({ title: 'Collaboration task' })
  ).body.data;
  return { base, task, acme };
}

describe('comments', () => {
  it('anyone in the org can comment; only the author can edit', async () => {
    const { base, task } = await aTask();
    const c = await api()
      .post(`${base}/tasks/${task.id}/comments`)
      .set(await bearer(MEMBER))
      .send({ body: 'Looks good' });
    expect(c.status).toBe(201);
    expect(c.body.data.authorName).toBe('Max Member');
    expect(
      (
        await api()
          .patch(`${base}/comments/${c.body.data.id}`)
          .set(await bearer(PM))
          .send({ body: 'Edited by someone else' })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .patch(`${base}/comments/${c.body.data.id}`)
          .set(await bearer(MEMBER))
          .send({ body: 'Looks great' })
      ).body.data.editedAt,
    ).not.toBeNull();
  });

  it('an owner can delete any comment; it disappears from the list', async () => {
    const { base, task } = await aTask();
    const c = (
      await api()
        .post(`${base}/tasks/${task.id}/comments`)
        .set(await bearer(MEMBER))
        .send({ body: 'Delete me' })
    ).body.data;
    expect(
      (
        await api()
          .delete(`${base}/comments/${c.id}`)
          .set(await bearer(OWNER))
      ).status,
    ).toBe(204);
    const list = await api()
      .get(`${base}/tasks/${task.id}/comments`)
      .set(await bearer(MEMBER));
    expect(list.body.data.map((x: { id: string }) => x.id)).not.toContain(c.id);
  });

  it('rejects an empty comment', async () => {
    const { base, task } = await aTask();
    expect(
      (
        await api()
          .post(`${base}/tasks/${task.id}/comments`)
          .set(await bearer(MEMBER))
          .send({ body: '   ' })
      ).status,
    ).toBe(400);
  });
});

describe('attachments', () => {
  it('uploads, lists and downloads a file safely', async () => {
    const { base, task } = await aTask();
    const up = await api()
      .post(`${base}/tasks/${task.id}/attachments`)
      .set(await bearer(MEMBER))
      .attach('file', Buffer.from('hello world'), { filename: '../notes.txt', contentType: 'text/plain' });
    expect(up.status).toBe(201);
    expect(up.body.data).toMatchObject({ fileName: 'notes.txt', sizeBytes: 11 });
    const down = await api()
      .get(`${base}/attachments/${up.body.data.id}/download`)
      .set(await bearer(PM));
    expect(down.status).toBe(200);
    expect(down.headers['content-disposition']).toContain('attachment; filename="notes.txt"');
    expect(down.headers['x-content-type-options']).toBe('nosniff');
    expect(down.text).toBe('hello world');
  });

  it('rejects disallowed types, oversize files and other tenants', async () => {
    const { base, task, acme } = await aTask();
    const exe = await api()
      .post(`${base}/tasks/${task.id}/attachments`)
      .set(await bearer(MEMBER))
      .attach('file', Buffer.from('MZ'), { filename: 'x.exe', contentType: 'application/x-msdownload' });
    expect(exe.status).toBe(415);
    const big = await api()
      .post(`${base}/tasks/${task.id}/attachments`)
      .set(await bearer(MEMBER))
      .attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), { filename: 'big.txt', contentType: 'text/plain' });
    expect(big.status).toBe(413);
    const missing = await api()
      .post(`${base}/tasks/${task.id}/attachments`)
      .set(await bearer(MEMBER));
    expect(missing.status).toBe(400);
    const { rows } = await pool.query('SELECT id FROM attachments WHERE org_id = $1 LIMIT 1', [acme]);
    const globex = await orgId('globex');
    expect(
      (
        await api()
          .get(`/api/v1/orgs/${globex}/attachments/${rows[0].id}/download`)
          .set(await bearer(GLOBEX_OWNER))
      ).status,
    ).toBe(404);
  });
});

describe('milestones and teams', () => {
  it('a manager adds a milestone; a member cannot', async () => {
    const acme = await orgId('acme');
    const project = await projectId(acme);
    const ok = await api()
      .post(`/api/v1/orgs/${acme}/projects/${project}/milestones`)
      .set(await bearer(PM))
      .send({ name: 'GA release', dueDate: '2027-03-01' });
    expect(ok.status).toBe(201);
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/projects/${project}/milestones`)
          .set(await bearer(MEMBER))
          .send({ name: 'Nope' })
      ).status,
    ).toBe(403);
    const list = await api()
      .get(`/api/v1/orgs/${acme}/projects/${project}/milestones`)
      .set(await bearer(MEMBER));
    expect(list.body.data.map((m: { name: string }) => m.name)).toContain('GA release');
  });

  it('only real members can be added to a team', async () => {
    const acme = await orgId('acme');
    const team = (
      await api()
        .post(`/api/v1/orgs/${acme}/teams`)
        .set(await bearer(OWNER))
        .send({ name: `Design ${Date.now()}` })
    ).body.data;
    const { rows } = await pool.query(`SELECT id FROM users WHERE email = 'owner@globex.test'`);
    const res = await api()
      .post(`/api/v1/orgs/${acme}/teams/${team.id}/members`)
      .set(await bearer(OWNER))
      .send({ userId: rows[0].id });
    expect(res.status).toBe(422);
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/teams`)
          .set(await bearer(PM))
          .send({ name: 'PM team' })
      ).status,
    ).toBe(403);
  });
});

describe('notifications API', () => {
  it('lists and marks notifications read for the current user only', async () => {
    const acme = await orgId('acme');
    const { rows } = await pool.query(`SELECT id FROM users WHERE email = $1`, [MEMBER]);
    await pool.query(`INSERT INTO notifications (org_id, user_id, type, title, dedupe_key) VALUES ($1, $2, 'test', 'Hello', $3)`, [
      acme,
      rows[0].id,
      `test:${Date.now()}`,
    ]);
    const list = await api()
      .get(`/api/v1/orgs/${acme}/notifications?unread=true`)
      .set(await bearer(MEMBER));
    expect(list.body.data.length).toBeGreaterThan(0);
    const id = list.body.data[0].id;
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/notifications/${id}/read`)
          .set(await bearer(PM))
      ).status,
    ).toBe(404);
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/notifications/${id}/read`)
          .set(await bearer(MEMBER))
      ).status,
    ).toBe(204);
  });
});
