import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { jwtVerify } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hmacSha256 } from '../../src/lib/crypto.js';
import { pool } from '../../src/db/pool.js';
import { api, bearer, MEMBER, orgId, PM, projectId } from '../helpers.js';

const SECRET = 'test-github-webhook-secret';

function githubPost(body: object, opts: { delivery?: string; event?: string; signature?: string } = {}) {
  const raw = JSON.stringify(body);
  return api()
    .post('/api/v1/integrations/github/acme')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', opts.event ?? 'push')
    .set('X-GitHub-Delivery', opts.delivery ?? `d-${Date.now()}-${Math.random()}`)
    .set('X-Hub-Signature-256', opts.signature ?? `sha256=${hmacSha256(SECRET, raw)}`)
    .send(raw);
}

describe('GitHub inbound webhook', () => {
  it('rejects a missing or wrong signature', async () => {
    expect((await githubPost({ commits: [] }, { signature: 'sha256=deadbeef' })).status).toBe(401);
  });

  it('links commits, closes "Fixes" references, and ignores a redelivery', async () => {
    const acme = await orgId('acme');
    const task = (
      await api()
        .post(`/api/v1/orgs/${acme}/projects/${await projectId(acme)}/tasks`)
        .set(await bearer(PM))
        .send({ title: 'Fix login bug' })
    ).body.data;
    const body = {
      repository: { full_name: 'acme/site' },
      commits: [{ id: 'abc123def4567890', message: `Fixes ${task.key}: handle empty password` }],
    };
    const delivery = `delivery-${Date.now()}`;
    const res = await githubPost(body, { delivery });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ linked: [task.key], closed: [task.key] });

    const detail = await api()
      .get(`/api/v1/orgs/${acme}/tasks/${task.id}`)
      .set(await bearer(MEMBER));
    expect(detail.body.data.status).toBe('done');
    const { rows } = await pool.query(`SELECT actor_kind FROM activity_events WHERE task_id = $1 AND type = 'task.status_changed'`, [
      task.id,
    ]);
    expect(rows[0].actor_kind).toBe('integration');

    const replay = await githubPost(body, { delivery });
    expect(replay.body.data).toEqual({ duplicate: true });
  });

  it('answers ping events and unknown organizations safely', async () => {
    expect((await githubPost({ zen: 'hi' }, { event: 'ping' })).body.data).toEqual({ pong: true });
    const raw = JSON.stringify({});
    const res = await api()
      .post('/api/v1/integrations/github/no-such-org')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'push')
      .set('X-GitHub-Delivery', 'x1')
      .set('X-Hub-Signature-256', `sha256=${hmacSha256(SECRET, raw)}`)
      .send(raw);
    expect(res.status).toBe(404);
  });
});

describe('analytics service calls', () => {
  let server: Server;
  let mode: 'ok' | 'flaky' | 'down' = 'ok';
  let calls = 0;
  let lastAuth = '';

  beforeAll(async () => {
    server = createServer((req, res) => {
      calls++;
      lastAuth = req.headers.authorization ?? '';
      req.resume();
      req.on('end', () => {
        if (mode === 'down' || (mode === 'flaky' && calls === 1)) return res.writeHead(503).end();
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: { members: [] } }));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.ANALYTICS_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('sends a short-lived service token scoped to the org', async () => {
    const { env } = await import('../../src/config/env.js');
    env.ANALYTICS_URL = process.env.ANALYTICS_URL!;
    const acme = await orgId('acme');
    mode = 'ok';
    const res = await api()
      .get(`/api/v1/orgs/${acme}/analytics/workload`)
      .set(await bearer(PM));
    expect(res.status).toBe(200);
    const { payload } = await jwtVerify(lastAuth.slice(7), new TextEncoder().encode(process.env.SERVICE_TOKEN_SECRET), {
      audience: 'worksphere-analytics',
    });
    expect(payload.sub).toBe(acme);
  });

  it('retries a transient failure', async () => {
    const acme = await orgId('acme');
    mode = 'flaky';
    calls = 0;
    const res = await api()
      .get(`/api/v1/orgs/${acme}/analytics/workload`)
      .set(await bearer(PM));
    expect(res.status).toBe(200);
    expect(calls).toBe(2);
  });

  it('returns a safe 503 when the service is down, and members cannot read analytics', async () => {
    const acme = await orgId('acme');
    mode = 'down';
    const res = await api()
      .get(`/api/v1/orgs/${acme}/analytics/workload`)
      .set(await bearer(PM));
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('ANALYTICS_UNAVAILABLE');
    expect(
      (
        await api()
          .get(`/api/v1/orgs/${acme}/analytics/workload`)
          .set(await bearer(MEMBER))
      ).status,
    ).toBe(403);
  });
});
