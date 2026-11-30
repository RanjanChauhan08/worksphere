import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from '../../src/db/pool.js';
import { dispatchPendingEvents, eventJobId } from '../../src/jobs/dispatcher.js';
import { recordFailedJob } from '../../src/jobs/failed-jobs.js';
import { processEvent, scanOverdueTasks } from '../../src/jobs/processors.js';
import { getQueue } from '../../src/jobs/queues.js';
import { hmacSha256 } from '../../src/lib/crypto.js';
import { deliverWebhook } from '../../src/modules/webhooks/delivery.js';
import { ADMIN, api, bearer, MEMBER, orgId, OWNER, PM, projectId, userId } from '../helpers.js';

let server: Server;
let url = '';
let nextStatus = 200;
const received: { headers: IncomingMessage['headers']; body: string }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.writeHead(nextStatus).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function createTaskFor(assignee: string) {
  const acme = await orgId('acme');
  const res = await api()
    .post(`/api/v1/orgs/${acme}/projects/${await projectId(acme)}/tasks`)
    .set(await bearer(PM))
    .send({ title: 'Job test task', assigneeId: await userId(assignee) });
  const { rows } = await pool.query<{ id: number }>(`SELECT id FROM activity_events WHERE task_id = $1 AND type = 'task.created'`, [
    res.body.data.id,
  ]);
  return { task: res.body.data, eventId: rows[0]!.id, acme };
}

describe('outbox dispatcher', () => {
  it('enqueues each undispatched event once and marks it dispatched', async () => {
    const { eventId } = await createTaskFor(MEMBER);
    expect(await dispatchPendingEvents()).toBeGreaterThan(0);
    const { rows } = await pool.query('SELECT dispatched_at, created_at FROM activity_events WHERE id = $1', [eventId]);
    expect(rows[0].dispatched_at).not.toBeNull();
    expect(await getQueue('events').getJob(eventJobId({ id: eventId, created_at: rows[0].created_at }))).toBeTruthy();
    expect(await dispatchPendingEvents()).toBe(0);
  });
});

describe('job ids after a database restore', () => {
  it('differ for a reused event id, so new events are never mistaken for old jobs', () => {
    const a = eventJobId({ id: 1, created_at: new Date('2026-01-01T00:00:00Z') });
    const b = eventJobId({ id: 1, created_at: new Date('2026-06-01T00:00:00Z') });
    expect(a).not.toBe(b);
  });
});

describe('notifications from events', () => {
  it('CAPSTONE: processing the same event twice (a job retry) does not duplicate notifications', async () => {
    const { eventId, task } = await createTaskFor(MEMBER);
    const first = await processEvent(eventId);
    const retry = await processEvent(eventId);
    expect(first.notified).toBe(1);
    expect(retry.notified).toBe(0);
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE entity_id = $1`, [task.id]);
    expect(rows[0].n).toBe(1);
  });

  it('notifies owners when someone joins', async () => {
    const acme = await orgId('acme');
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO activity_events (org_id, actor_id, type, payload) VALUES ($1, $2, 'member.joined', '{}') RETURNING id`,
      [acme, await userId(MEMBER)],
    );
    expect((await processEvent(rows[0]!.id)).notified).toBe(1);
  });
});

describe('workflow rules', () => {
  it('runs a matching rule exactly once per event and ignores its own changes', async () => {
    const acme = await orgId('acme');
    const rule = await api()
      .post(`/api/v1/orgs/${acme}/workflow-rules`)
      .set(await bearer(PM))
      .send({
        name: 'High priority goes to the PM',
        trigger: 'task.created',
        conditions: { priority: 'high' },
        actions: [
          { type: 'assign', userId: await userId(PM) },
          { type: 'add_comment', body: 'Auto-assigned to the PM.' },
        ],
      });
    expect(rule.status).toBe(201);
    const t = await api()
      .post(`/api/v1/orgs/${acme}/projects/${await projectId(acme)}/tasks`)
      .set(await bearer(OWNER))
      .send({ title: 'Urgent bug', priority: 'high' });
    const { rows } = await pool.query<{ id: number }>(`SELECT id FROM activity_events WHERE task_id = $1 AND type = 'task.created'`, [
      t.body.data.id,
    ]);
    const first = await processEvent(rows[0]!.id);
    const retry = await processEvent(rows[0]!.id);
    expect(first.rules.ran).toBe(1);
    expect(retry.rules.ran).toBe(0);
    const task = await api()
      .get(`/api/v1/orgs/${acme}/tasks/${t.body.data.id}`)
      .set(await bearer(PM));
    expect(task.body.data.assigneeId).toBe(await userId(PM));
    expect(task.body.data.commentCount).toBe(1);
    // The assignment made by the rule is a system event, so rules do not run on it (no loops).
    const { rows: sys } = await pool.query<{ id: number }>(`SELECT id FROM activity_events WHERE task_id = $1 AND actor_kind = 'system'`, [
      t.body.data.id,
    ]);
    expect((await processEvent(sys[0]!.id)).rules.ran).toBe(0);
    await api()
      .patch(`/api/v1/orgs/${acme}/workflow-rules/${rule.body.data.id}`)
      .set(await bearer(PM))
      .send({ enabled: false });
  });

  it('rejects rules that name users from other organizations', async () => {
    const acme = await orgId('acme');
    const res = await api()
      .post(`/api/v1/orgs/${acme}/workflow-rules`)
      .set(await bearer(PM))
      .send({
        name: 'Bad',
        trigger: 'task.created',
        actions: [{ type: 'assign', userId: await userId('owner@globex.test') }],
      });
    expect(res.status).toBe(422);
  });
});

describe('webhooks', () => {
  it('delivers a signed payload once, and the receiver can verify it', async () => {
    const acme = await orgId('acme');
    const hook = await api()
      .post(`/api/v1/orgs/${acme}/webhooks`)
      .set(await bearer(OWNER))
      .send({ url, events: ['task.created'] });
    expect(hook.status).toBe(201);
    const { eventId } = await createTaskFor(MEMBER);
    const result = await processEvent(eventId);
    const again = await processEvent(eventId);
    expect(again.enqueueWebhooks).toEqual(result.enqueueWebhooks); // same delivery row, not a new one

    nextStatus = 200;
    received.length = 0;
    await deliverWebhook(result.enqueueWebhooks[0]!, 1);
    const got = received[0]!;
    const ts = got.headers['x-worksphere-timestamp'] as string;
    expect(got.headers['x-worksphere-signature']).toBe(`sha256=${hmacSha256(hook.body.data.secret, `${ts}.${got.body}`)}`);
    expect(JSON.parse(got.body).type).toBe('task.created');
    // Already delivered: a duplicate job does nothing.
    expect(await deliverWebhook(result.enqueueWebhooks[0]!, 2)).toEqual({ skipped: true });
    await api()
      .delete(`/api/v1/orgs/${acme}/webhooks/${hook.body.data.id}`)
      .set(await bearer(OWNER));
  });

  it('retries server errors but gives up immediately on client errors', async () => {
    const acme = await orgId('acme');
    const hook = (
      await api()
        .post(`/api/v1/orgs/${acme}/webhooks`)
        .set(await bearer(OWNER))
        .send({ url, events: ['task.created'] })
    ).body.data;
    const { eventId } = await createTaskFor(MEMBER);
    const [deliveryId] = (await processEvent(eventId)).enqueueWebhooks;

    nextStatus = 503;
    await expect(deliverWebhook(deliveryId!, 1)).rejects.toMatchObject({ status: 503 });
    let { rows } = await pool.query('SELECT status, attempts, last_error FROM webhook_deliveries WHERE id = $1', [deliveryId]);
    expect(rows[0]).toMatchObject({ status: 'pending', attempts: 1 });

    nextStatus = 410;
    await expect(deliverWebhook(deliveryId!, 2)).rejects.toMatchObject({ name: 'UnrecoverableError' });
    ({ rows } = await pool.query('SELECT status FROM webhook_deliveries WHERE id = $1', [deliveryId]));
    expect(rows[0].status).toBe('failed');
    await api()
      .delete(`/api/v1/orgs/${acme}/webhooks/${hook.id}`)
      .set(await bearer(OWNER));
  });

  it('only owners manage webhooks and the URL is validated', async () => {
    const acme = await orgId('acme');
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/webhooks`)
          .set(await bearer(PM))
          .send({ url, events: ['task.created'] })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .post(`/api/v1/orgs/${acme}/webhooks`)
          .set(await bearer(OWNER))
          .send({ url: 'ftp://x', events: [] })
      ).status,
    ).toBe(400);
  });
});

describe('failed jobs and recovery', () => {
  it('records a job that used all retries and lets an admin retry it', async () => {
    const fakeJob = { id: `event-test-${Date.now()}`, name: 'task.created', data: { eventId: 1 }, attemptsMade: 5 };
    await recordFailedJob('events', fakeJob as never, new Error('database timeout'));
    const list = await api()
      .get('/api/v1/admin/failed-jobs')
      .set(await bearer(ADMIN));
    const row = list.body.data.find((j: { jobId: string }) => j.jobId === fakeJob.id);
    expect(row).toMatchObject({ queue: 'events', error: 'database timeout', retriedAt: null });
    const retried = await api()
      .post(`/api/v1/admin/failed-jobs/${row.id}/retry`)
      .set(await bearer(ADMIN));
    expect(retried.status).toBe(200);
    expect(retried.body.data.newJobId).toContain('-retry-');
    expect(
      (
        await api()
          .get('/api/v1/admin/failed-jobs')
          .set(await bearer(OWNER))
      ).status,
    ).toBe(403);
  });
});

describe('overdue scan', () => {
  it('notifies each overdue assignee once per due date', async () => {
    const first = await scanOverdueTasks();
    const second = await scanOverdueTasks();
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(0);
  });
});
