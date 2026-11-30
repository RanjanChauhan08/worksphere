import type { ReactNode } from 'react';
import { requireRole } from '@/lib/auth/server-session';
import { AppShell } from '@/components/layout/AppShell';

export default async function MemberLayout({ children }: { children: ReactNode }) {
  const session = await requireRole('member');
  return <AppShell session={session}>{children}</AppShell>;
}
