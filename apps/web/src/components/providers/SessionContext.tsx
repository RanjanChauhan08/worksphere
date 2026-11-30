'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { Role } from '@/lib/auth/roles';

export interface ClientSession {
  userId: string;
  name: string;
  role: Role;
  orgId: string | null;
  orgName: string | null;
}

const Ctx = createContext<ClientSession | null>(null);

/** Non-secret session facts for client components (no tokens). */
export function SessionProvider({ value, children }: { value: ClientSession; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): ClientSession {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}

export function useOrgId(): string {
  const { orgId } = useSession();
  if (!orgId) throw new Error('This page needs an organization');
  return orgId;
}
