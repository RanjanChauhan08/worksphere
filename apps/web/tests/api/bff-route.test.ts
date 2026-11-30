// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/bff/[...path]/route';
import { accessToken } from '../tokens';

const ctx = (path: string) => ({ params: Promise.resolve({ path: path.split('/') }) });

function req(method: string, path: string, cookies: Record<string, string>, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost:3000/api/bff/${path}`, {
    method,
    headers: {
      host: 'localhost:3000',
      cookie: Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
      ...headers,
    },
    body: method === 'GET' ? undefined : JSON.stringify({ name: 'x' }),
  });
}

beforeEach(() => vi.unstubAllGlobals());

describe('BFF proxy', () => {
  it('forwards the access token from the cookie as a Bearer header', async () => {
    const token = await accessToken({ role: 'member' });
    const fetchMock = vi.fn(async () => new Response('{"data":[]}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await GET(req('GET', 'orgs/o1/projects', { ws_at: token }), ctx('orgs/o1/projects'));
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api.test/api/v1/orgs/o1/projects');
    expect((init.headers as Headers).get('authorization')).toBe(`Bearer ${token}`);
  });

  it('refreshes an expired access token and sets new cookies', async () => {
    const fresh = await accessToken({ role: 'member' });
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('/auth/refresh')
        ? new Response(JSON.stringify({ data: { accessToken: fresh, refreshToken: 'n'.repeat(64), expiresIn: 900 } }), { status: 200 })
        : new Response('{"data":[]}', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const expired = await accessToken({ role: 'member', expSeconds: -10 });
    const res = await GET(req('GET', 'orgs/o1/tasks', { ws_at: expired, ws_rt: 'r'.repeat(64) }), ctx('orgs/o1/tasks'));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join('\n')).toContain(`ws_at=${fresh}`);
  });

  it('returns 401 and clears cookies when the session is over', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":{"code":"SESSION_REVOKED"}}', { status: 401 })),
    );
    const res = await GET(req('GET', 'orgs/o1/tasks', { ws_rt: 'r'.repeat(64) }), ctx('orgs/o1/tasks'));
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie().join('\n')).toMatch(/ws_at=;/);
  });

  it('blocks cross-site state-changing requests (CSRF)', async () => {
    const token = await accessToken({ role: 'member' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(req('POST', 'orgs/o1/projects', { ws_at: token }, { origin: 'https://evil.test' }), ctx('orgs/o1/projects'));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('only proxies known API areas', async () => {
    const res = await GET(req('GET', 'auth/me', {}), ctx('auth/me'));
    expect(res.status).toBe(404);
  });

  it('returns a safe 503 when the API is down', async () => {
    const token = await accessToken({ role: 'member' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('ECONNREFUSED');
      }),
    );
    const res = await GET(req('GET', 'orgs/o1/projects', { ws_at: token }), ctx('orgs/o1/projects'));
    expect(res.status).toBe(503);
  });
});
