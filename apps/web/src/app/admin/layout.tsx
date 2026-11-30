import type { ReactNode } from 'react';
import { requireRole } from '@/lib/auth/server-session';
import { AppShell } from '@/components/layout/AppShell';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireRole('platform_admin');
  return <AppShell session={session}>{children}</AppShell>;
}
