import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from '@/components/auth/LoginForm';

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));

function mockFetch(impl: () => Promise<unknown>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function fillAndSubmit(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/email/i), email);
  await user.type(screen.getByLabelText(/password/i), password);
  await user.click(screen.getByRole('button', { name: /sign in/i }));
}

beforeEach(() => {
  replace.mockReset();
  vi.unstubAllGlobals();
});

describe('LoginForm', () => {
  it('shows field errors and does not call the API when empty', async () => {
    const fetchMock = mockFetch(async () => ({}));
    render(<LoginForm />);
    await userEvent.setup().click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('redirects to the role home on success', async () => {
    mockFetch(async () => ({ ok: true, status: 200, json: async () => ({ data: { redirectTo: '/manager' } }) }));
    render(<LoginForm />);
    await fillAndSubmit('pm@acme.test', 'Password123!');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/manager'));
  });

  it('shows the server message for wrong credentials', async () => {
    mockFetch(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } }),
    }));
    render(<LoginForm />);
    await fillAndSubmit('pm@acme.test', 'wrong-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows a safe message when the network fails', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    render(<LoginForm />);
    await fillAndSubmit('pm@acme.test', 'Password123!');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the server/i);
  });
});
