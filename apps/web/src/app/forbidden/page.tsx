import Link from 'next/link';

export const metadata = { title: 'Access denied · WorkSphere' };

export default function ForbiddenPage() {
  return (
    <main className="mx-auto max-w-lg p-8 text-center">
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="mt-2 text-slate-600">Your role does not have access to that area.</p>
      <Link href="/" className="mt-6 inline-block text-indigo-700 underline">
        Go to your home page
      </Link>
    </main>
  );
}
