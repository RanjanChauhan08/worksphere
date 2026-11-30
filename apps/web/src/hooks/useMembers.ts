'use client';

import { useQuery } from '@tanstack/react-query';
import { bff } from '@/lib/bff';
import type { Member } from '@/lib/types';

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: ['members', orgId],
    queryFn: () => bff<{ data: Member[] }>(`orgs/${orgId}/members`).then((r) => r.data),
    staleTime: 60_000,
  });
}
