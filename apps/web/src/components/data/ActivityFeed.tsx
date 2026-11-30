'use client';

import { useQuery } from '@tanstack/react-query';
import { bff, type Paged } from '@/lib/bff';
import { describeActivity, formatDateTime } from '@/lib/format';
import type { ActivityItem } from '@/lib/types';
import { useOrgId } from '@/components/providers/SessionContext';
import { QueryState } from '@/components/ui/QueryState';

export function ActivityFeed({ filter }: { filter: { taskId?: string; projectId?: string } }) {
  const orgId = useOrgId();
  const params = new URLSearchParams({ limit: '20', ...filter });
  const query = useQuery({
    queryKey: ['activity', orgId, filter],
    queryFn: () => bff<Paged<ActivityItem>>(`orgs/${orgId}/activity?${params}`),
  });
  const items = query.data?.data ?? [];
  return (
    <QueryState isLoading={query.isLoading} error={query.error}>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">No activity yet.</p>
      ) : (
        <ol className="space-y-2 text-sm">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap gap-x-1">
              <span className="font-medium">{a.actorName ?? (a.actorKind === 'integration' ? 'GitHub' : 'Automation')}</span>
              <span>{describeActivity(a.type, a.payload)}</span>
              <time dateTime={a.createdAt} className="text-slate-500">
                · {formatDateTime(a.createdAt)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </QueryState>
  );
}
