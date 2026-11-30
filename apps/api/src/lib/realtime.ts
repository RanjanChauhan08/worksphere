import { getRedis } from './redis.js';
import { logger } from './logger.js';

export const orgChannel = (orgId: string) => `org:${orgId}:events`;

export interface LiveEvent {
  id: number;
  type: string;
  projectId: string | null;
  taskId: string | null;
  actorId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

/** Publishes to every API instance through Redis pub/sub; each instance forwards it to its SSE clients. */
export async function publishLive(orgId: string, event: LiveEvent) {
  try {
    await getRedis().publish(orgChannel(orgId), JSON.stringify(event));
  } catch (err) {
    // Live updates are best effort: the timeline in Postgres is the source of truth.
    logger.warn({ err: (err as Error).message, orgId }, 'live publish failed');
  }
}
