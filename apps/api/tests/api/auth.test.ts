import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { pool } from '../../src/db/pool.js';
import { api, MEMBER, PASSWORD, PM } from '../helpers.js';

const login = (email: string, password = PASSWORD) => api().post('/api/v1/auth/login').send({ email, password });

describe('login', () => {
  it('returns tokens, the user and their memberships', async () => {
    const res = await login(PM);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      expiresIn: 900,
      user: { email: PM, memberships: [{ role: 'project_manager', orgName: 'Acme Corp' }] },
    });
    expect(res.body.data.refreshToken).toHaveLength(64);
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('rejects bad input with field errors', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: 'nope', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields).toHaveProperty('email');
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const a = await login(PM, 'wrong-password');
    const b = await login('nobody@acme.test');
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('rejects malformed JSON safely', async () => {
    const res = await api().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts/); // no stack trace
  });

  it('rate-limits repeated attempts for one email', async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await login('limit@acme.test', 'x')).status;
    expect(last).toBe(429);
  });
});

describe('access tokens', () => {
  it('protects endpoints and rejects forged or expired tokens', async () => {
    expect((await api().get('/api/v1/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set('Authorization', 'Bearer forged.token.value')).status).toBe(401);
    const expired = await new SignJWT({ sid: '00000000-0000-0000-0000-000000000000', email: 'x' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u')
      .setIssuer('worksphere-api')
      .setAudience('worksphere')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));
    const res = await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
  });
});

describe('refresh-token rotation', () => {
  it('issues a new pair and the old refresh token stops working', async () => {
    const first = (await login(MEMBER)).body.data;
    const rotated = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.refreshToken).not.toBe(first.refreshToken);

    // Inside the grace window a second use is treated as a race: rejected, but the session survives.
    const race = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(race.status).toBe(409);
    expect(race.body.error.code).toBe('REFRESH_ALREADY_ROTATED');
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${rotated.body.data.accessToken}`)).status).toBe(200);
  });

  it('revokes the whole session when an old refresh token is reused later (theft)', async () => {
    const first = (await login(MEMBER)).body.data;
    const rotated = (await api().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken })).body.data;
    await pool.query(`UPDATE refresh_tokens SET rotated_at = now() - interval '5 minutes' WHERE rotated_at IS NOT NULL`);

    const reuse = await api().post('/api/v1/auth/refresh').send({ refreshToken: first.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('TOKEN_REUSED');
    // The attacker's and the user's newer tokens are now both dead.
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${rotated.accessToken}`)).body.error.code).toBe(
      'SESSION_REVOKED',
    );
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: rotated.refreshToken })).status).toBe(401);
    const { rows } = await pool.query(`SELECT 1 FROM audit_events WHERE action = 'auth.refresh_token_reuse_detected'`);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('rejects an unknown refresh token', async () => {
    const res = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'x'.repeat(64) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_INVALID');
  });
});

describe('logout and revocation', () => {
  it('logout ends the session immediately, even for an unexpired access token', async () => {
    const s = (await login(PM)).body.data;
    const auth = { Authorization: `Bearer ${s.accessToken}` };
    expect((await api().post('/api/v1/auth/logout').set(auth).send({})).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(auth)).status).toBe(401);
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: s.refreshToken })).body.error.code).toBe('SESSION_REVOKED');
  });

  it('logout-all revokes every session of the user', async () => {
    const a = (await login(PM)).body.data;
    const b = (await login(PM)).body.data;
    const res = await api().post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${a.accessToken}`);
    expect(res.body.data.revokedSessions).toBeGreaterThanOrEqual(2);
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${b.accessToken}`)).status).toBe(401);
  });
});
