import { AcceptInviteForm } from '@/components/auth/AcceptInviteForm';

export const metadata = { title: 'Join an organization · WorkSphere' };

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="mb-2 text-2xl font-semibold">Join WorkSphere</h1>
        {token ? (
          <>
            <p className="mb-6 text-sm text-slate-600">
              New here? Choose your name and a password. Already have an account? Enter its current password.
            </p>
            <AcceptInviteForm token={token} />
          </>
        ) : (
          <p role="alert" className="text-sm text-red-700">
            This invitation link is incomplete. Ask for a new one.
          </p>
        )}
      </div>
    </main>
  );
}
