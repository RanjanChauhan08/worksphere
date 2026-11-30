import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { closeQueues } from './jobs/queues.js';
import { logger } from './lib/logger.js';
import { closeRedis } from './lib/redis.js';
import { closeEventStreams } from './modules/events/stream.js';

const server = createApp().listen(env.PORT, () => logger.info({ port: env.PORT }, 'api listening'));
server.keepAliveTimeout = 65_000; // longer than the proxy's idle timeout

/** Graceful shutdown: stop accepting connections, finish in-flight requests, then close pools. */
async function shutdown(signal: string) {
  logger.info({ signal }, 'api shutting down');
  const force = setTimeout(() => process.exit(1), 15_000);
  force.unref();
  await closeEventStreams();
  server.close(async () => {
    await closeQueues();
    await closeRedis();
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err: (err as Error)?.message }, 'unhandled rejection'));
