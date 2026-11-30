import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreateProjectForm } from '@/components/projects/CreateProjectForm';
import { ORG_ID, renderWithProviders } from '../utils';

beforeEach(() => vi.unstubAllGlobals());

describe('CreateProjectForm', () => {
  it('validates the name before calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderWithProviders(<CreateProjectForm />);
    await user.type(screen.getByLabelText(/project name/i), 'ab');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText('Name must be at least 3 characters.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts to the proxy with an idempotency key, then shows success and resets', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ data: { id: 'p1', name: 'Website relaunch' } }) }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    renderWithProviders(<CreateProjectForm />);
    await user.type(screen.getByLabelText(/project name/i), 'Website relaunch');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByRole('status')).toHaveTextContent('Website relaunch');
    expect(screen.getByLabelText(/project name/i)).toHaveValue('');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/bff/orgs/${ORG_ID}/projects`);
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();
  });

  it('shows server field errors next to the field', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        json: async () => ({
          error: {
            code: 'ALREADY_EXISTS',
            message: 'A record with these details already exists.',
            fields: { name: ['Name already taken.'] },
          },
        }),
      })),
    );
    const user = userEvent.setup();
    renderWithProviders(<CreateProjectForm />);
    await user.type(screen.getByLabelText(/project name/i), 'Website relaunch');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText('Name already taken.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i);
  });

  it('shows the permission error returned by the server', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({ error: { code: 'FORBIDDEN', message: 'You do not have permission to do this.' } }),
      })),
    );
    const user = userEvent.setup();
    renderWithProviders(<CreateProjectForm />);
    await user.type(screen.getByLabelText(/project name/i), 'Website relaunch');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/permission/i);
  });
});
