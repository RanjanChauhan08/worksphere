import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SessionProvider, type ClientSession } from '@/components/providers/SessionContext';

export const ORG_ID = '11111111-1111-4111-8111-111111111111';

export function renderWithProviders(ui: ReactElement, session: Partial<ClientSession> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const value: ClientSession = {
    userId: 'user-1',
    name: 'Priya Manager',
    role: 'project_manager',
    orgId: ORG_ID,
    orgName: 'Acme',
    ...session,
  };
  return render(
    <QueryClientProvider client={qc}>
      <SessionProvider value={value}>{ui}</SessionProvider>
    </QueryClientProvider>,
  );
}

/** A fetch mock that answers by URL and method. */
export function routeFetch(routes: Record<string, (init?: RequestInit) => { status: number; body?: unknown }>) {
  return async (url: string | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url).split('?')[0]}`;
    const handler = routes[key];
    if (!handler) return { ok: false, status: 404, json: async () => ({ error: { code: 'NOT_FOUND', message: `no mock for ${key}` } }) };
    const { status, body } = handler(init);
    return { ok: status < 400, status, json: async () => body };
  };
}
