import { describe, expect, it } from 'vitest';
import { api, AUDITOR, bearer, MEMBER, orgId, PM, unique } from '../helpers.js';

describe('projects', () => {
  it('a project manager creates a project and it appears in the activity timeline', async () => {
    const acme = await orgId('acme');
    const name = unique('Mobile app');
    const res = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .send({ name, priority: 'high', dueDate: '2027-01-31' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name, priority: 'high', dueDate: '2027-01-31', status: 'active', version: 1, orgId: acme });
    const timeline = await api()
      .get(`/api/v1/orgs/${acme}/activity?projectId=${res.body.data.id}`)
      .set(await bearer(MEMBER));
    expect(timeline.body.data[0].type).toBe('project.created');
  });

  it('ignores an orgId in the body: the tenant always comes from the URL membership', async () => {
    const acme = await orgId('acme');
    const res = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .send({ name: unique('Tenant test'), orgId: await orgId('globex') });
    expect(res.body.data.orgId).toBe(acme);
  });

  it('members and auditors cannot create projects', async () => {
    const acme = await orgId('acme');
    for (const who of [MEMBER, AUDITOR]) {
      const res = await api()
        .post(`/api/v1/orgs/${acme}/projects`)
        .set(await bearer(who))
        .send({ name: unique('Nope') });
      expect(res.status).toBe(403);
    }
  });

  it('validates input on the server', async () => {
    const acme = await orgId('acme');
    const res = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .send({ name: 'x', dueDate: '2026-02-31', priority: 'urgent' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(expect.arrayContaining(['name', 'dueDate', 'priority']));
  });

  it('rejects a duplicate name in the same organization', async () => {
    const acme = await orgId('acme');
    const res = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .send({ name: 'WEBSITE RELAUNCH' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_EXISTS');
  });

  it('detects a stale update (optimistic concurrency)', async () => {
    const acme = await orgId('acme');
    const created = (
      await api()
        .post(`/api/v1/orgs/${acme}/projects`)
        .set(await bearer(PM))
        .send({ name: unique('Versioned') })
    ).body.data;
    const ok = await api()
      .patch(`/api/v1/orgs/${acme}/projects/${created.id}`)
      .set(await bearer(PM))
      .send({ version: 1, status: 'on_hold' });
    expect(ok.body.data.version).toBe(2);
    const stale = await api()
      .patch(`/api/v1/orgs/${acme}/projects/${created.id}`)
      .set(await bearer(PM))
      .send({ version: 1, status: 'active' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect(stale.body.error.details.current.status).toBe('on_hold');
  });

  it('replays an Idempotency-Key instead of creating a duplicate', async () => {
    const acme = await orgId('acme');
    const key = `idem-${Date.now()}`;
    const body = { name: unique('Idempotent') };
    const first = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .set('Idempotency-Key', key)
      .send(body);
    const again = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .set('Idempotency-Key', key)
      .send(body);
    expect(again.status).toBe(201);
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(again.body.data.id).toBe(first.body.data.id);
    const misuse = await api()
      .post(`/api/v1/orgs/${acme}/projects`)
      .set(await bearer(PM))
      .set('Idempotency-Key', key)
      .send({ name: unique('Other') });
    expect(misuse.status).toBe(422);
  });

  it('paginates with a stable cursor and filters', async () => {
    const acme = await orgId('acme');
    const page1 = await api()
      .get(`/api/v1/orgs/${acme}/projects?limit=2`)
      .set(await bearer(MEMBER));
    expect(page1.body.data).toHaveLength(2);
    const page2 = await api()
      .get(`/api/v1/orgs/${acme}/projects?limit=2&cursor=${page1.body.page.nextCursor}`)
      .set(await bearer(MEMBER));
    const ids = [...page1.body.data, ...page2.body.data].map((p: { id: string }) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const filtered = await api()
      .get(`/api/v1/orgs/${acme}/projects?q=website`)
      .set(await bearer(MEMBER));
    expect(filtered.body.data[0].name).toBe('Website relaunch');
    expect(filtered.body.data[0].taskCount).toBeGreaterThanOrEqual(5);
    expect(
      (
        await api()
          .get(`/api/v1/orgs/${acme}/projects?cursor=garbage`)
          .set(await bearer(MEMBER))
      ).status,
    ).toBe(400);
  });
});
