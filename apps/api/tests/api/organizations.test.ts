import { describe, expect, it } from 'vitest';
import { api, ADMIN, bearer, MEMBER, orgId, OWNER, userId } from '../helpers.js';

describe('organizations and invitations', () => {
  it('a platform admin creates a tenant and its first owner joins by invitation', async () => {
    const slug = `initech-${Date.now()}`;
    const created = await api()
      .post('/api/v1/admin/organizations')
      .set(await bearer(ADMIN))
      .send({ name: 'Initech', slug, taskKey: 'INI', ownerEmail: `boss-${Date.now()}@initech.test` });
    expect(created.status).toBe(201);
    const token = created.body.data.ownerInvitation.token;

    const joined = await api().post('/api/v1/invitations/accept').send({ token, name: 'Bill Lumbergh', password: 'Yeah-if-you-could-123' });
    expect(joined.status).toBe(201);
    expect(joined.body.data.user.memberships[0]).toMatchObject({ orgName: 'Initech', role: 'org_owner' });

    const again = await api().post('/api/v1/invitations/accept').send({ token, name: 'Bill', password: 'Yeah-if-you-could-123' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVITATION_USED');
  });

  it('validates tenant details', async () => {
    const res = await api()
      .post('/api/v1/admin/organizations')
      .set(await bearer(ADMIN))
      .send({ name: 'X', slug: 'Bad Slug', taskKey: 'toolongkey', ownerEmail: 'no' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(expect.arrayContaining(['name', 'slug', 'taskKey', 'ownerEmail']));
  });

  it('owners invite; members cannot; existing members cannot be invited again', async () => {
    const acme = await orgId('acme');
    const base = `/api/v1/orgs/${acme}/invitations`;
    const ok = await api()
      .post(base)
      .set(await bearer(OWNER))
      .send({ email: `new-${Date.now()}@acme.test`, role: 'member' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.token).toBeTruthy();
    expect(
      (
        await api()
          .post(base)
          .set(await bearer(MEMBER))
          .send({ email: 'x@acme.test', role: 'member' })
      ).status,
    ).toBe(403);
    const dup = await api()
      .post(base)
      .set(await bearer(OWNER))
      .send({ email: MEMBER, role: 'member' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_MEMBER');
  });

  it('rejects an invalid or revoked invitation token', async () => {
    const acme = await orgId('acme');
    const inv = (
      await api()
        .post(`/api/v1/orgs/${acme}/invitations`)
        .set(await bearer(OWNER))
        .send({ email: `rev-${Date.now()}@acme.test`, role: 'member' })
    ).body.data;
    expect(
      (
        await api()
          .delete(`/api/v1/orgs/${acme}/invitations/${inv.id}`)
          .set(await bearer(OWNER))
      ).status,
    ).toBe(204);
    const res = await api().post('/api/v1/invitations/accept').send({ token: inv.token, name: 'Late', password: 'Long-enough-pass1' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('INVITATION_INVALID');
  });

  it('an organization always keeps at least one owner', async () => {
    const acme = await orgId('acme');
    const owner = await userId(OWNER);
    const res = await api()
      .patch(`/api/v1/orgs/${acme}/members/${owner}`)
      .set(await bearer(OWNER))
      .send({ role: 'member' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LAST_OWNER');
  });

  it('lists members with roles', async () => {
    const acme = await orgId('acme');
    const res = await api()
      .get(`/api/v1/orgs/${acme}/members`)
      .set(await bearer(MEMBER));
    expect(res.body.data.map((m: { role: string }) => m.role)).toEqual(
      expect.arrayContaining(['org_owner', 'project_manager', 'member', 'auditor']),
    );
    const org = await api()
      .get(`/api/v1/orgs/${acme}`)
      .set(await bearer(MEMBER));
    expect(org.body.data).toMatchObject({ name: 'Acme Corp', myRole: 'member' });
  });
});
