'use client';

import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { bff, type Paged } from '@/lib/bff';
import { formatDate, PRIORITY_LABELS } from '@/lib/format';
import type { Project } from '@/lib/types';
import { useOrgId } from '@/components/providers/SessionContext';
import { Badge, priorityTone } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { QueryState } from '@/components/ui/QueryState';
import { inputClassName } from '@/components/forms/Field';

export function ProjectsList() {
  const orgId = useOrgId();
  const [status, setStatus] = useState('');
  const query = useInfiniteQuery({
    queryKey: ['projects', orgId, status],
    queryFn: ({ pageParam }) =>
      bff<Paged<Project>>(`orgs/${orgId}/projects?limit=20${status ? `&status=${status}` : ''}${pageParam ? `&cursor=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.page.nextCursor ?? undefined,
  });
  const projects = query.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <label htmlFor="project-status" className="text-sm font-medium">
          Status
        </label>
        <select id="project-status" value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClassName} w-auto`}>
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="on_hold">On hold</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      <QueryState isLoading={query.isLoading} error={query.error}>
        {projects.length === 0 ? (
          <EmptyState title="No projects yet" description="Projects your organization creates appear here." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((p) => {
              const pct = p.taskCount ? Math.round(((p.doneCount ?? 0) / p.taskCount) * 100) : 0;
              return (
                <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/projects/${p.id}`} className="font-medium text-indigo-700 hover:underline">
                      {p.name}
                    </Link>
                    <Badge tone={priorityTone[p.priority]}>{PRIORITY_LABELS[p.priority]}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{p.description || 'No description'}</p>
                  <div className="mt-3" aria-label={`${pct}% of tasks done`}>
                    <div className="h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {p.doneCount ?? 0}/{p.taskCount ?? 0} tasks done · due {formatDate(p.dueDate)} · {p.status.replace('_', ' ')}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
            className="rounded-md border px-3 py-1.5 text-sm"
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        )}
      </QueryState>
    </div>
  );
}
