import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { UnrecoverableError } from 'bullmq';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { hmacSha256 } from '../../lib/crypto.js';
import { HttpError } from '../../lib/http-client.js';

export const WEBHOOK_EVENTS = [
  'project.created',
  'project.updated',
  'milestone.created',
  'task.created',
  'task.updated',
  'task.status_changed',
  'task.assigned',
  'task.deleted',
  'comment.created',
  'attachment.added',
] as const;

/** Blocks webhooks to internal networks in production (SSRF protection). */
export function isPrivateAddress(ip: string): boolean {
  if (ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')) return true;
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v4) !== 4) return false;
  const [a, b] = v4.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

async function assertPublicHost(url: string) {
  if (env.NODE_ENV !== 'production') return;
  const { hostname, protocol } = new URL(url);
  if (protocol !== 'https:') throw new UnrecoverableError('Webhook URLs must use HTTPS');
  const { address } = await lookup(hostname);
  if (isPrivateAddress(address)) throw new UnrecoverableError('Webhook URL resolves to a private address');
}

/** Signature the receiver recomputes: HMAC-SHA256 of "<timestamp>.<body>" with the endpoint's secret. */
export function signPayload(secret: string, timestamp: string, body: string) {
  return `sha256=${hmacSha256(secret, `${timestamp}.${body}`)}`;
}

/**
 * Delivers one webhook. 2xx marks it delivered. 4xx (except 408/429) will never succeed, so it fails
 * without retrying. Network errors, timeouts and 5xx throw, and the queue retries with backoff.
 */
export async function deliverWebhook(deliveryId: string, attempt: number) {
  const { rows } = await pool.query<{
    status: string;
    url: string;
    secret: string;
    enabled: boolean;
    event_id: number;
    event_type: string;
    org_id: string;
  }>(
    `SELECT d.status, e.url, e.secret, e.enabled, d.event_id, d.event_type, d.org_id
     FROM webhook_deliveries d JOIN webhook_endpoints e ON e.id = d.endpoint_id WHERE d.id = $1`,
    [deliveryId],
  );
  const d = rows[0];
  if (!d || d.status === 'delivered' || !d.enabled) return { skipped: true };

  const { rows: events } = await pool.query(
    'SELECT id, type, project_id, task_id, payload, created_at FROM activity_events WHERE id = $1',
    [d.event_id],
  );
  const ev = events[0]!;
  const body = JSON.stringify({
    id: `evt_${ev.id}`,
    type: ev.type,
    organizationId: d.org_id,
    occurredAt: ev.created_at,
    data: { projectId: ev.project_id, taskId: ev.task_id, ...ev.payload },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));

  await pool.query('UPDATE webhook_deliveries SET attempts = $2 WHERE id = $1', [deliveryId, attempt]);
  try {
    await assertPublicHost(d.url);
    const res = await fetch(d.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'WorkSphere-Webhooks/1.0',
        'X-WorkSphere-Event': d.event_type,
        'X-WorkSphere-Delivery': deliveryId, // receivers use this to ignore duplicates
        'X-WorkSphere-Timestamp': timestamp,
        'X-WorkSphere-Signature': signPayload(d.secret, timestamp, body),
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new HttpError(res.status, `Receiver answered HTTP ${res.status}`);
    await pool.query(
      `UPDATE webhook_deliveries SET status = 'delivered', response_code = $2, delivered_at = now(), last_error = NULL WHERE id = $1`,
      [deliveryId, res.status],
    );
    return { delivered: true, status: res.status };
  } catch (err) {
    const status = err instanceof HttpError ? err.status : null;
    const message = (err as Error).name === 'TimeoutError' ? 'Timed out after 5 s' : (err as Error).message;
    await pool.query('UPDATE webhook_deliveries SET response_code = $2, last_error = $3 WHERE id = $1', [
      deliveryId,
      status,
      message.slice(0, 500),
    ]);
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
      await pool.query(`UPDATE webhook_deliveries SET status = 'failed' WHERE id = $1`, [deliveryId]);
      throw new UnrecoverableError(message);
    }
    throw err;
  }
}

export async function markDeliveryFailed(deliveryId: string) {
  await pool.query(`UPDATE webhook_deliveries SET status = 'failed' WHERE id = $1 AND status = 'pending'`, [deliveryId]);
}
