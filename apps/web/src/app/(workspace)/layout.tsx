import type { ReactNode } from 'react';
import { requireOrgSession } from '@/lib/auth/server-session';
import { AppShell } from '@/components/layout/AppShell';

/** Pages shared by all organization roles. Each action is still authorized by the API. */
export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const session = await requireOrgSession();
  return <AppShell session={session}>{children}</AppShell>;
}
