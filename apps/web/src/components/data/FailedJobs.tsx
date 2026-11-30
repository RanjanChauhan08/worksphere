'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bff } from '@/lib/bff';
import { formatDateTime } from '@/lib/format';
import { QueryState } from '@/components/ui/QueryState';
import { EmptyState } from '@/components/ui/EmptyState';

interface FailedJob {
  id: string;
  queue: string;
  jobName: string;
  error: string;
  attempts: number;
  failedAt: string;
  retriedAt: string | null;
}

/** The controlled recovery path for background jobs that used all their retries. */
export function FailedJobs() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['admin', 'failed-jobs'],
    queryFn: () => bff<{ data: FailedJob[] }>('admin/failed-jobs').then((r) => r.data),
  });
  const retry = useMutation({
    mutationFn: (id: string) => bff(`admin/failed-jobs/${id}/retry`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'failed-jobs'] }),
  });
  return (
    <QueryState isLoading={q.isLoading} error={q.error}>
      {!q.data?.length ? (
        <EmptyState title="No failed jobs" description="Background jobs that fail every retry are listed here." />
      ) : (
        <ul className="space-y-2">
          {q.data.map((j) => (
            <li
              key={j.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {j.queue} · {j.jobName}
                </p>
                <p className="text-red-700">{j.error}</p>
                <p className="text-xs text-slate-500">
                  {j.attempts} attempts · failed {formatDateTime(j.failedAt)}
                  {j.retriedAt && ` · retried ${formatDateTime(j.retriedAt)}`}
                </p>
              </div>
              <button type="button" disabled={retry.isPending} onClick={() => retry.mutate(j.id)} className="rounded-md border px-3 py-1.5">
                Retry
              </button>
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}
