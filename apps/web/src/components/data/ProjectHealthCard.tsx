'use client';

import { useQuery } from '@tanstack/react-query';
import { bff, ApiError } from '@/lib/bff';
import { Badge } from '@/components/ui/Badge';

interface Health {
  status: 'on_track' | 'at_risk' | 'off_track';
  riskScore: number;
  completion: number;
  tasks: { total: number; done: number; open: number; overdue: number };
  reasons: string[];
}

const TONE = { on_track: 'green', at_risk: 'amber', off_track: 'red' } as const;
const LABEL = { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' };

/** Computed by the FastAPI analytics service via the API. Degrades gracefully when it is down. */
export function ProjectHealthCard({ orgId, projectId }: { orgId: string; projectId: string }) {
  const q = useQuery({
    queryKey: ['health', projectId],
    queryFn: () => bff<{ data: Health }>(`orgs/${orgId}/analytics/projects/${projectId}/health`).then((r) => r.data),
    retry: 1,
  });
  if (q.isLoading)
    return (
      <p role="status" className="text-sm text-slate-500">
        Calculating health…
      </p>
    );
  if (q.error) {
    const msg =
      q.error instanceof ApiError && q.error.status === 503 ? 'Analytics is temporarily unavailable.' : 'Health is not available.';
    return <p className="text-sm text-slate-500">{msg}</p>;
  }
  const h = q.data!;
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-2">
        <Badge tone={TONE[h.status]}>{LABEL[h.status]}</Badge>
        <span className="text-slate-600">{Math.round(h.completion * 100)}% complete</span>
      </div>
      <p className="text-slate-600">
        {h.tasks.open} open · {h.tasks.overdue} overdue · risk {h.riskScore}
      </p>
      {h.reasons.length > 0 && (
        <ul className="list-inside list-disc text-slate-600">
          {h.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
