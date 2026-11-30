import { Worker, type Job } from 'bullmq';
import { pool } from './db/pool.js';
import { dispatchPendingEvents } from './jobs/dispatcher.js';
import { recordFailedJob } from './jobs/failed-jobs.js';
import { processEvent, scanOverdueTasks } from './jobs/processors.js';
import { closeQueues, getQueue, QUEUES, type QueueName } from './jobs/queues.js';
import { logger } from './lib/logger.js';
import { jobsProcessed } from './lib/metrics.js';
import { closeRedis, newRedisConnection } from './lib/redis.js';
import { deliverWebhook, markDeliveryFailed } from './modules/webhooks/delivery.js';

const workers: { worker: Worker; connection: ReturnType<typeof newRedisConnection> }[] = [];

function start(name: QueueName, handler: (job: Job) => Promise<unknown>, concurrency = 5) {
  const connection = newRedisConnection();
  const worker = new Worker(name, handler, { connection, concurrency });
  worker.on('completed', (job) => {
    jobsProcessed.inc({ queue: name, outcome: 'completed' });
    logger.debug({ queue: name, jobId: job.id }, 'job completed');
  });
  worker.on('failed', async (job, err) => {
    jobsProcessed.inc({ queue: name, outcome: 'failed' });
    if (!job) return;
    const final = job.attemptsMade >= (job.opts.attempts ?? 1) || err.name === 'UnrecoverableError';
    logger.warn({ queue: name, jobId: job.id, attempt: job.attemptsMade, final, err: err.message }, 'job failed');
    if (final) {
      await recordFailedJob(name, job, err).catch((e) => logger.error({ err: e.message }, 'could not record failed job'));
      if (name === QUEUES.webhooks) await markDeliveryFailed(job.data.deliveryId).catch(() => undefined);
    }
  });
  workers.push({ worker, connection });
}

start(QUEUES.events, async (job) => {
  const result = await processEvent(job.data.eventId);
  if (result.enqueueWebhooks.length) {
    await getQueue(QUEUES.webhooks).addBulk(
      result.enqueueWebhooks.map((deliveryId) => ({ name: 'deliver', data: { deliveryId }, opts: { jobId: `delivery-${deliveryId}` } })),
    );
  }
  return result;
});
start(QUEUES.webhooks, (job) => deliverWebhook(job.data.deliveryId, job.attemptsMade + 1), 10);
start(QUEUES.maintenance, async (job) => (job.name === 'overdue-scan' ? { notified: await scanOverdueTasks() } : null), 1);

await getQueue(QUEUES.maintenance).upsertJobScheduler('overdue-scan', { every: 60 * 60 * 1000 }, { name: 'overdue-scan' });

// Outbox polling loop.
let stopping = false;
const loop = (async () => {
  while (!stopping) {
    try {
      const n = await dispatchPendingEvents();
      if (n === 0) await new Promise((r) => setTimeout(r, 500));
    } catch (err) {
      logger.error({ err: (err as Error).message }, 'dispatcher error');
      await new Promise((r) => setTimeout(r, 2_000));
    }
  }
})();

logger.info('worker started');

/** Graceful shutdown: stop taking work, let running jobs finish, then close connections. */
async function shutdown(signal: string) {
  logger.info({ signal }, 'worker shutting down');
  stopping = true;
  await loop;
  await Promise.all(
    workers.map(async ({ worker, connection }) => {
      await worker.close();
      await connection.quit().catch(() => undefined);
    }),
  );
  await closeQueues();
  await closeRedis();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
