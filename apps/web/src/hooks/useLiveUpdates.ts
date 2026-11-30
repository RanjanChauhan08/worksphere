'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/**
 * Subscribes to the organization's Server-Sent Events stream and refreshes affected queries. The
 * browser reconnects automatically and sends Last-Event-ID, so missed events are replayed.
 */
export function useLiveUpdates(orgId: string | null) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!orgId || typeof EventSource === 'undefined') return;
    const source = new EventSource(`/api/bff/orgs/${orgId}/events/stream`);
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.addEventListener('activity', (e) => {
      const event = JSON.parse((e as MessageEvent).data) as { type: string; taskId: string | null; projectId: string | null };
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['activity'] });
      if (event.taskId) qc.invalidateQueries({ queryKey: ['task', event.taskId] });
      if (event.type.startsWith('task.')) qc.invalidateQueries({ queryKey: ['tasks'] });
      if (event.type.startsWith('project.') || event.type.startsWith('task.')) qc.invalidateQueries({ queryKey: ['projects'] });
    });
    return () => source.close();
  }, [orgId, qc]);
  return connected;
}
