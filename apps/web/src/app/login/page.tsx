import { LoginForm } from '@/components/auth/LoginForm';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@/lib/demo-accounts';
import { ROLE_LABELS } from '@/lib/auth/roles';

export const metadata = { title: 'Sign in · WorkSphere' };

export default function LoginPage() {
  const showDemo = process.env.SHOW_DEMO_ACCOUNTS !== 'false';
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="mb-6 text-2xl font-semibold">Sign in to WorkSphere</h1>
          <LoginForm />
        </div>
        {showDemo && (
          <section aria-labelledby="demo-heading" className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm">
            <h2 id="demo-heading" className="font-medium">
              Demo accounts (synthetic data)
            </h2>
            <p className="mt-1 text-slate-600">
              Shared password: <code>{DEMO_PASSWORD}</code>
            </p>
            <ul className="mt-2 space-y-1">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <code>{a.email}</code> | {ROLE_LABELS[a.role]}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
