'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { bff } from '@/lib/bff';
import { useLiveUpdates } from '@/hooks/useLiveUpdates';
import { useOrgId } from '@/components/providers/SessionContext';

/** Unread notifications and the live-connection indicator. */
export function HeaderStatus() {
  const orgId = useOrgId();
  const live = useLiveUpdates(orgId);
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count', orgId],
    queryFn: () => bff<{ data: { unread: number } }>(`orgs/${orgId}/notifications/unread-count`),
    refetchInterval: 60_000,
  });
  const unread = data?.data.unread ?? 0;
  return (
    <div className="flex items-center gap-3">
      <span className="flex items-center gap-1 text-xs text-slate-500" title={live ? 'Live updates on' : 'Reconnecting…'}>
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${live ? 'bg-green-500' : 'bg-slate-300'}`} />
        <span className="sr-only">{live ? 'Live updates on' : 'Live updates reconnecting'}</span>
      </span>
      <Link
        href="/notifications"
        className="relative rounded-md px-2 py-1 hover:bg-slate-100"
        aria-label={`Notifications, ${unread} unread`}
      >
        <span aria-hidden="true">🔔</span>
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </Link>
    </div>
  );
}
