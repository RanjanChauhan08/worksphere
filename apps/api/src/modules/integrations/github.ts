import express, { Router, type Request, type Response } from 'express';
import { env } from '../../config/env.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { hmacSha256, safeEqual } from '../../lib/crypto.js';
import { AppError, notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { logger } from '../../lib/logger.js';
import { tasksRepository } from '../tasks/repository.js';
import { applyTaskUpdate } from '../tasks/service.js';

/** Verifies GitHub's X-Hub-Signature-256 over the exact raw request body. */
export function verifyGithubSignature(secret: string, rawBody: Buffer, header: string | undefined): boolean {
  if (!header?.startsWith('sha256=')) return false;
  return safeEqual(header, `sha256=${hmacSha256(secret, rawBody)}`);
}

/** Finds task references such as "Fixes ACME-12" in a commit message. */
export function findTaskReferences(message: string, taskKey: string) {
  const re = new RegExp(`\\b(close[sd]?|fix(?:e[sd])?|resolve[sd]?)?\\s*\\b${taskKey}-(\\d+)\\b`, 'gi');
  const refs = new Map<number, boolean>();
  for (const m of message.matchAll(re)) {
    const n = Number(m[2]);
    refs.set(n, Boolean(refs.get(n)) || Boolean(m[1]));
  }
  return [...refs].map(([number, closes]) => ({ number, closes }));
}

interface PushPayload {
  repository?: { full_name?: string };
  commits?: { id: string; message: string; url?: string; author?: { name?: string } }[];
}

export const githubWebhookRoutes = Router();

/**
 * Inbound GitHub webhook: POST /api/v1/integrations/github/:orgSlug. Pushes whose commit messages
 * reference a task are linked on its timeline, and "Fixes KEY-n" closes it. The delivery id is stored
 * in the same transaction, so a redelivery is ignored but a failed one can be retried by GitHub.
 */
githubWebhookRoutes.post('/:orgSlug', express.raw({ type: 'application/json', limit: '1mb' }), async (req: Request, res: Response) => {
  const raw = req.body as Buffer;
  if (!Buffer.isBuffer(raw) || !verifyGithubSignature(env.GITHUB_WEBHOOK_SECRET, raw, req.header('x-hub-signature-256'))) {
    throw new AppError(401, 'INVALID_SIGNATURE', 'Webhook signature is missing or invalid.');
  }
  const deliveryId = req.header('x-github-delivery');
  const event = req.header('x-github-event');
  if (!deliveryId || !event) throw new AppError(400, 'VALIDATION_ERROR', 'Missing GitHub delivery headers.');

  let payload: PushPayload;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new AppError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const result = await withTransaction(async (db) => {
    const { rows: orgs } = await db.query<{ id: string; task_key: string }>('SELECT id, task_key FROM organizations WHERE slug = $1', [
      req.params.orgSlug,
    ]);
    const org = orgs[0];
    if (!org) throw notFound('Organization');
    const fresh = await db.query('INSERT INTO inbound_events (provider, delivery_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      'github',
      deliveryId,
    ]);
    if (fresh.rowCount === 0) return { duplicate: true };
    if (event === 'ping') return { pong: true };
    if (event !== 'push') return { ignored: event };

    const linked: string[] = [];
    const closed: string[] = [];
    for (const commit of (payload.commits ?? []).slice(0, 100)) {
      for (const ref of findTaskReferences(String(commit.message ?? ''), org.task_key)) {
        const taskId = await tasksRepository.findByNumber(db, org.id, ref.number);
        if (!taskId) continue;
        const key = `${org.task_key}-${ref.number}`;
        await recordActivity(db, {
          orgId: org.id,
          taskId,
          actorId: null,
          actorKind: 'integration',
          type: 'integration.github.commit_linked',
          payload: {
            key,
            commit: commit.id.slice(0, 12),
            message: String(commit.message).slice(0, 200),
            repository: payload.repository?.full_name ?? null,
            url: commit.url ?? null,
          },
        });
        linked.push(key);
        if (ref.closes) {
          await db.query('SAVEPOINT close_task');
          try {
            await applyTaskUpdate(db, org.id, taskId, null, { status: 'done' }, { id: null, kind: 'integration' });
            await db.query('RELEASE SAVEPOINT close_task');
            closed.push(key);
          } catch (err) {
            if (!(err instanceof AppError)) throw err;
            await db.query('ROLLBACK TO SAVEPOINT close_task'); // already done, for example
          }
        }
      }
    }
    return { linked, closed };
  });
  logger.info({ provider: 'github', deliveryId, event, ...result }, 'github webhook processed');
  sendData(res, result);
});
