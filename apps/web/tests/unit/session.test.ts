// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { safeNext, verifyAccessToken } from '@/lib/auth/session';
import { accessToken } from '../tokens';

describe('access token verification', () => {
  it('reads the role and organization from an API token', async () => {
    const s = await verifyAccessToken(await accessToken({ role: 'project_manager' }));
    expect(s).toMatchObject({ userId: 'user-1', role: 'project_manager', orgName: 'Acme Corp', sessionId: 'session-1' });
  });

  it('treats platform admins as admins with no organization', async () => {
    const s = await verifyAccessToken(await accessToken({ pa: true }));
    expect(s).toMatchObject({ role: 'platform_admin', orgId: null });
  });

  it('rejects missing, tampered, expired and foreign tokens', async () => {
    const good = await accessToken({ role: 'member' });
    expect(await verifyAccessToken(undefined)).toBeNull();
    expect(await verifyAccessToken(good.slice(0, -2) + (good.endsWith('AA') ? 'BB' : 'AA'))).toBeNull();
    expect(await verifyAccessToken(await accessToken({ role: 'member', expSeconds: -60 }))).toBeNull();
    expect(
      await verifyAccessToken(await accessToken({ role: 'member', secret: 'another-secret-that-is-also-32-characters-long' })),
    ).toBeNull();
  });

  it('rejects an unknown role and users with no organization', async () => {
    expect(await verifyAccessToken(await accessToken({ role: 'superuser' }))).toBeNull();
    expect(await verifyAccessToken(await accessToken({}))).toBeNull();
  });
});

describe('safeNext', () => {
  it('only allows same-site relative paths', () => {
    expect(safeNext('/manager?x=1')).toBe('/manager?x=1');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil.test', '', null]) expect(safeNext(bad)).toBe('/');
  });
});
