'use client';

import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { bff, type Paged } from '@/lib/bff';
import { formatDate, isOverdue, PRIORITY_LABELS, STATUS_LABELS } from '@/lib/format';
import type { Task } from '@/lib/types';
import { useOrgId } from '@/components/providers/SessionContext';
import { Badge, priorityTone, statusTone } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { QueryState } from '@/components/ui/QueryState';

/** Tasks matching a filter, e.g. { assigneeId: 'me' } or { projectId }. Top-level tasks only when parentless. */
export function TaskTable({ filter, emptyText }: { filter: Record<string, string>; emptyText: string }) {
  const orgId = useOrgId();
  const params = new URLSearchParams({ limit: '25', ...filter });
  const query = useInfiniteQuery({
    queryKey: ['tasks', orgId, filter],
    queryFn: ({ pageParam }) => bff<Paged<Task>>(`orgs/${orgId}/tasks?${params}${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.page.nextCursor ?? undefined,
  });
  const tasks = (query.data?.pages.flatMap((p) => p.data) ?? []).filter((t) => filter.parentTaskId || !t.parentTaskId);

  return (
    <QueryState isLoading={query.isLoading} error={query.error}>
      {tasks.length === 0 ? (
        <EmptyState title="No tasks" description={emptyText} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Tasks</caption>
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Task
                </th>
                <th scope="col" className="px-3 py-2">
                  Status
                </th>
                <th scope="col" className="px-3 py-2">
                  Priority
                </th>
                <th scope="col" className="px-3 py-2">
                  Assignee
                </th>
                <th scope="col" className="px-3 py-2">
                  Due
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2">
                    <Link href={`/tasks/${t.id}`} className="font-medium text-indigo-700 hover:underline">
                      <span className="text-slate-500">{t.key}</span> {t.title}
                    </Link>
                    <div className="text-xs text-slate-500">{t.projectName}</div>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={statusTone[t.status]}>{STATUS_LABELS[t.status]}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={priorityTone[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge>
                  </td>
                  <td className="px-3 py-2">{t.assigneeName ?? <span className="text-slate-400">Unassigned</span>}</td>
                  <td className={`px-3 py-2 ${isOverdue(t.dueDate, t.status) ? 'font-medium text-red-700' : ''}`}>
                    {formatDate(t.dueDate)}
                    {isOverdue(t.dueDate, t.status) && <span className="sr-only"> (overdue)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {query.hasNextPage && (
        <button type="button" onClick={() => query.fetchNextPage()} className="mt-3 rounded-md border px-3 py-1.5 text-sm">
          Load more
        </button>
      )}
    </QueryState>
  );
}
