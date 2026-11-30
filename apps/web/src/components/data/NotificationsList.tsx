'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bff, type Paged } from '@/lib/bff';
import { formatDateTime } from '@/lib/format';
import { useOrgId } from '@/components/providers/SessionContext';
import { QueryState } from '@/components/ui/QueryState';
import { EmptyState } from '@/components/ui/EmptyState';

interface Notification {
  id: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsList() {
  const orgId = useOrgId();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['notifications', orgId],
    queryFn: () => bff<Paged<Notification>>(`orgs/${orgId}/notifications?limit=50`),
  });
  const markAll = useMutation({
    mutationFn: () => bff(`orgs/${orgId}/notifications/read-all`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markOne = useMutation({
    mutationFn: (id: string) => bff(`orgs/${orgId}/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const items = q.data?.data ?? [];

  return (
    <QueryState isLoading={q.isLoading} error={q.error}>
      {items.length === 0 ? (
        <EmptyState title="No notifications" description="You will be told here when work is assigned to you or changes." />
      ) : (
        <>
          <button type="button" onClick={() => markAll.mutate()} className="mb-3 rounded-md border px-3 py-1.5 text-sm">
            Mark all as read
          </button>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {items.map((n) => (
              <li key={n.id} className={`flex items-start justify-between gap-3 p-3 text-sm ${n.readAt ? '' : 'bg-indigo-50/40'}`}>
                <div>
                  {n.entityType === 'task' && n.entityId ? (
                    <Link
                      href={`/tasks/${n.entityId}`}
                      onClick={() => !n.readAt && markOne.mutate(n.id)}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      {n.title}
                    </Link>
                  ) : (
                    <span className="font-medium">{n.title}</span>
                  )}
                  {!n.readAt && <span className="sr-only"> (unread)</span>}
                  {n.body && <p className="text-slate-600">{n.body}</p>}
                  <p className="text-xs text-slate-500">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt && (
                  <button type="button" onClick={() => markOne.mutate(n.id)} className="shrink-0 text-xs text-indigo-700 underline">
                    Mark read
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </QueryState>
  );
}
