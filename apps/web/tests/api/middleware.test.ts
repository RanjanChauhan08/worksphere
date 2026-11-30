// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { accessToken } from '../tokens';

const at = (path: string, cookies: Record<string, string> = {}) =>
  middleware(
    new NextRequest(`http://localhost:3000${path}`, {
      headers: {
        cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join('; '),
      },
    }),
  );

describe('middleware', () => {
  it('sends anonymous users to login', async () => {
    expect((await at('/manager')).headers.get('location')).toBe('http://localhost:3000/login');
  });

  it('rotates an expired session before showing the page', async () => {
    const res = await at('/manager?tab=1', {
      ws_at: await accessToken({ role: 'project_manager', expSeconds: -5 }),
      ws_rt: 'r'.repeat(64),
    });
    expect(res.headers.get('location')).toBe('http://localhost:3000/api/auth/refresh?next=%2Fmanager%3Ftab%3D1');
  });

  it("blocks other roles' sections", async () => {
    const res = await at('/admin', { ws_at: await accessToken({ role: 'member' }) });
    expect(res.headers.get('location')).toBe('http://localhost:3000/forbidden');
  });

  it('lets a signed-in user skip the login page', async () => {
    const res = await at('/login', { ws_at: await accessToken({ role: 'auditor' }) });
    expect(res.headers.get('location')).toBe('http://localhost:3000/auditor');
  });
});
