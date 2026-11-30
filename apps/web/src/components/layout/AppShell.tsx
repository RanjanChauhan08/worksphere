import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Session } from '@/lib/auth/session';
import { ROLE_LABELS } from '@/lib/auth/roles';
import { NAV_ITEMS } from '@/lib/navigation';
import { SideNav } from './SideNav';
import { LogoutButton } from '@/components/auth/LogoutButton';
import { SessionProvider } from '@/components/providers/SessionContext';
import { HeaderStatus } from './HeaderStatus';

/** Server component: the session is read on the server; only safe, non-secret fields reach the browser. */
export function AppShell({ session, children }: { session: Session; children: ReactNode }) {
  return (
    <SessionProvider
      value={{ userId: session.userId, name: session.name, role: session.role, orgId: session.orgId, orgName: session.orgName }}
    >
      <div className="min-h-screen">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
        >
          Skip to main content
        </a>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-lg font-semibold">
              WorkSphere
            </Link>
            {session.orgName && <span className="hidden text-sm text-slate-500 sm:inline">{session.orgName}</span>}
          </div>
          <div className="flex items-center gap-3 text-sm">
            {session.orgId && <HeaderStatus />}
            <span>
              {session.name} <span className="text-slate-500">· {ROLE_LABELS[session.role]}</span>
            </span>
            <LogoutButton />
          </div>
        </header>
        <div className="md:flex">
          <aside className="border-b border-slate-200 bg-white md:min-h-[calc(100vh-57px)] md:w-60 md:border-b-0 md:border-r">
            <SideNav items={NAV_ITEMS[session.role]} />
          </aside>
          <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-4 md:p-8">
            {children}
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}
