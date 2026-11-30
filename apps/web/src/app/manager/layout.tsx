import type { ReactNode } from 'react';
import { requireRole } from '@/lib/auth/server-session';
import { AppShell } from '@/components/layout/AppShell';

export default async function ManagerLayout({ children }: { children: ReactNode }) {
  const session = await requireRole('project_manager');
  return <AppShell session={session}>{children}</AppShell>;
}
