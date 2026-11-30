'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { bff, type Paged } from '@/lib/bff';
import { formatDateTime } from '@/lib/format';
import { useOrgId } from '@/components/providers/SessionContext';
import { QueryState } from '@/components/ui/QueryState';
import { EmptyState } from '@/components/ui/EmptyState';
import { inputClassName } from '@/components/forms/Field';

interface AuditEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  before: unknown;
  after: unknown;
  requestId: string | null;
  createdAt: string;
}

const ENTITY_TYPES = [
  '',
  'task',
  'project',
  'membership',
  'invitation',
  'team',
  'comment',
  'attachment',
  'workflow_rule',
  'webhook_endpoint',
];

export function AuditLog() {
  const orgId = useOrgId();
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const q = useInfiniteQuery({
    queryKey: ['audit', orgId, entityType, action],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: '50' });
      if (entityType) p.set('entityType', entityType);
      if (action) p.set('action', action);
      if (pageParam) p.set('before', pageParam);
      return bff<Paged<AuditEntry>>(`orgs/${orgId}/audit?${p}`);
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.page.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <div>
          <label htmlFor="audit-entity" className="block text-sm font-medium">
            Record type
          </label>
          <select id="audit-entity" value={entityType} onChange={(e) => setEntityType(e.target.value)} className={inputClassName}>
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t ? t.replace('_', ' ') : 'All'}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="audit-action" className="block text-sm font-medium">
            Action starts with
          </label>
          <input
            id="audit-action"
            value={action}
            onChange={(e) => setAction(e.target.value.trim())}
            placeholder="e.g. task.updated"
            className={inputClassName}
          />
        </div>
      </div>
      <QueryState isLoading={q.isLoading} error={q.error}>
        {rows.length === 0 ? (
          <EmptyState title="No audit events" description="Nothing matches these filters." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Audit log, newest first</caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Who
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Action
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap px-3 py-2">{formatDateTime(r.createdAt)}</td>
                    <td className="px-3 py-2">
                      {r.actorName ?? 'System'}
                      <div className="text-xs text-slate-500">{r.actorEmail}</div>
                    </td>
                    <td className="px-3 py-2">
                      <code>{r.action}</code>
                      <div className="text-xs text-slate-500">{r.entityType}</div>
                    </td>
                    <td className="max-w-md px-3 py-2 text-xs">
                      {r.before != null && (
                        <div>
                          <span className="text-slate-500">before </span>
                          <code className="break-all">{JSON.stringify(r.before)}</code>
                        </div>
                      )}
                      {r.after != null && (
                        <div>
                          <span className="text-slate-500">after </span>
                          <code className="break-all">{JSON.stringify(r.after)}</code>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {q.hasNextPage && (
          <button type="button" onClick={() => q.fetchNextPage()} className="mt-3 rounded-md border px-3 py-1.5 text-sm">
            Load older
          </button>
        )}
      </QueryState>
    </div>
  );
}
