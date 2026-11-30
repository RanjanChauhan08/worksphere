import { describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool.js';
import { api, bearer, GLOBEX_OWNER, MEMBER, orgId, OWNER, PM, projectId, ADMIN } from '../helpers.js';

describe('tenant isolation', () => {
  it('a member of one organization cannot see another one (404, not 403)', async () => {
    const globex = await orgId('globex');
    const res = await api()
      .get(`/api/v1/orgs/${globex}/projects`)
      .set(await bearer(PM));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it("lists only the caller's own projects", async () => {
    const acme = await orgId('acme');
    const res = await api()
      .get(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(MEMBER));
    expect(res.status).toBe(200);
    expect(res.body.data.map((p: { name: string }) => p.name)).not.toContain('Globex secret plan');
  });

  it("cannot reach another tenant's record through its own org URL", async () => {
    const acme = await orgId('acme');
    const globexProject = await projectId(await orgId('globex'), 'Globex secret plan');
    const read = await api()
      .get(`/api/v1/orgs/${acme}/projects/${globexProject}`)
      .set(await bearer(OWNER));
    expect(read.status).toBe(404);
    const write = await api()
      .post(`/api/v1/orgs/${acme}/projects/${globexProject}/tasks`)
      .set(await bearer(OWNER))
      .send({ title: 'Sneaky task' });
    expect(write.status).toBe(404);
  });

  it('the database itself rejects a task whose project belongs to another tenant', async () => {
    const acme = await orgId('acme');
    const globexProject = await projectId(await orgId('globex'), 'Globex secret plan');
    const { rows } = await pool.query('SELECT id FROM users LIMIT 1');
    await expect(
      pool.query(`INSERT INTO tasks (org_id, project_id, number, title, created_by) VALUES ($1, $2, 9999, 'x task', $3)`, [
        acme,
        globexProject,
        rows[0].id,
      ]),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('platform admins manage tenants but cannot read tenant work data', async () => {
    const acme = await orgId('acme');
    expect(
      (
        await api()
          .get('/api/v1/admin/organizations')
          .set(await bearer(ADMIN))
      ).status,
    ).toBe(200);
    expect(
      (
        await api()
          .get(`/api/v1/orgs/${acme}/projects`)
          .set(await bearer(ADMIN))
      ).status,
    ).toBe(404);
    expect(
      (
        await api()
          .get('/api/v1/admin/organizations')
          .set(await bearer(GLOBEX_OWNER))
      ).status,
    ).toBe(403);
  });

  it('rejects a malformed org id without leaking details', async () => {
    const res = await api()
      .get('/api/v1/orgs/not-a-uuid/projects')
      .set(await bearer(PM));
    expect(res.status).toBe(400);
  });
});
