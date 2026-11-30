import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, verifyAccessToken, type Session } from './session';
import type { Role } from './roles';

export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  return verifyAccessToken(cookieStore.get(ACCESS_COOKIE)?.value);
}

/** Server-side guard used by each role layout (defence in depth behind the middleware). */
export async function requireRole(role: Role): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== role) redirect('/forbidden');
  return session;
}

/** Guard for pages shared by all organization roles. */
export async function requireOrgSession(): Promise<Session & { orgId: string }> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (!session.orgId) redirect('/forbidden');
  return session as Session & { orgId: string };
}
