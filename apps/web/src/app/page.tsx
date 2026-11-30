import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/server-session';
import { ROLE_HOME } from '@/lib/auth/roles';

export default async function HomePage() {
  const session = await getSession();
  redirect(session ? ROLE_HOME[session.role] : '/login');
}
