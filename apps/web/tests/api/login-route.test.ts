// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/auth/login/route';
import { accessToken } from '../tokens';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => vi.unstubAllGlobals());

describe('POST /api/auth/login (calls the Express API)', () => {
  it('returns 400 for malformed JSON without calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(request('{not json'));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('validates input first', async () => {
    const res = await POST(request({ email: 'not-an-email', password: '' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.fields.email).toBeDefined();
  });

  it('stores both tokens in httpOnly cookies and returns the role home', async () => {
    const token = await accessToken({ role: 'project_manager' });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: { accessToken: token, refreshToken: 'r'.repeat(64), expiresIn: 900 } }), { status: 200 }),
      ),
    );
    const res = await POST(request({ email: 'pm@acme.test', password: 'Password123!' }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.redirectTo).toBe('/manager');
    const cookies = res.headers.getSetCookie().join('\n');
    expect(cookies).toMatch(/ws_at=.*HttpOnly/i);
    expect(cookies).toMatch(/ws_rt=.*HttpOnly/i);
    expect(cookies).not.toContain('Password123!');
  });

  it("passes through the API's safe error for wrong credentials", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } }), {
            status: 401,
          }),
      ),
    );
    const res = await POST(request({ email: 'pm@acme.test', password: 'nope' }));
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie()).toHaveLength(0);
  });

  it('returns 503 when the API cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const res = await POST(request({ email: 'pm@acme.test', password: 'Password123!' }));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('API_UNAVAILABLE');
  });
});
