'use client';

import { useQuery } from '@tanstack/react-query';
import { ApiError, bff } from '@/lib/bff';
import { useOrgId } from '@/components/providers/SessionContext';

interface Workload {
  averageLoad: number;
  members: {
    assigneeId: string | null;
    name: string | null;
    open: number;
    inProgress: number;
    overdue: number;
    load: number;
    overloaded: boolean;
  }[];
}

export function WorkloadCard() {
  const orgId = useOrgId();
  const q = useQuery({
    queryKey: ['workload', orgId],
    queryFn: () => bff<{ data: Workload }>(`orgs/${orgId}/analytics/workload`).then((r) => r.data),
    retry: 1,
  });
  if (q.isLoading)
    return (
      <p role="status" className="text-sm text-slate-500">
        Loading workload…
      </p>
    );
  if (q.error)
    return (
      <p className="text-sm text-slate-500">
        {q.error instanceof ApiError && q.error.status === 503 ? 'Analytics is temporarily unavailable.' : 'Workload is not available.'}
      </p>
    );
  const max = Math.max(1, ...q.data!.members.map((m) => m.load));
  return (
    <ul className="space-y-3 text-sm">
      {q.data!.members.map((m) => (
        <li key={m.assigneeId ?? 'unassigned'}>
          <div className="flex justify-between">
            <span className="font-medium">
              {m.name ?? 'Unknown'}
              {m.overloaded && <span className="ml-2 text-xs text-red-700">overloaded</span>}
            </span>
            <span className="text-slate-500">
              {m.open} open · {m.overdue} overdue
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100" aria-hidden="true">
            <div
              className={`h-2 rounded-full ${m.overloaded ? 'bg-red-500' : 'bg-indigo-500'}`}
              style={{ width: `${(m.load / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
